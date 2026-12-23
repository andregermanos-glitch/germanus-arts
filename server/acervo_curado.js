// server/acervo_curado.js — Acervo curado: momentos, núcleos, salas fixas e a aplicação dos pacotes de curadoria
// ─────────────────────────────────────────────────────────────────────────────
// MODELO (criado aqui, sem apagar nada do que existe)
//   momentos      — o momento histórico (ex.: "Início da república americana"): ponto fixo
//                   que liga obras dentro de uma ala e, depois, entre alas. Texto vazio por ora.
//   nucleos       — família, ateliê, movimento, instituição… Um núcleo pode pertencer a várias
//                   alas. Nasce sem texto e com estado de revisão ("rascunho").
//   nucleo_obras  — quais obras formam cada núcleo.
//   ala_salas     — a sequência curada de uma ala, sala por sala (número, zona, obras em ordem).
//                   Só a última sala fica "aberta": obras novas da ala entram nela, e ao chegar
//                   a 18 abre-se a seguinte.
//   ala_config    — a regra de apresentação da ala. Hoje só "fixa" (as salas em ordem). O campo
//                   existe para receber, no futuro, um sorteio de salas sem mexer nas salas.
//   artworks      — colunas novas: momento_id, estado_hist, governante, cred, cred_motivo,
//                   nota_procedencia (por idioma), instituicao, inst_acc, tipo_obra, so_busca,
//                   imagem_nova (troca de imagem pendente), curadoria_versao, curadoria_anterior.
//
// APLICAR UM PACOTE (server/dados/<ala>.json, gerado fora do site)
//   /aplicar-curadoria            — página com os botões (atrás da senha do /admin)
//   GET  /api/admin/curadoria/:pacote/simular   — mostra o que mudaria, sem gravar nada
//   POST /api/admin/curadoria/:pacote/aplicar   — grava; guarda os valores antigos de cada obra
//   POST /api/admin/curadoria/:pacote/desfazer  — desfaz a versão em vigor na ala e volta à anterior
//                                                 (v2 → v1 → como era antes de qualquer curadoria)
//   POST /api/admin/curadoria/imagens/iniciar   — sobe as imagens novas para o R2, em segundo plano
//   GET  /api/admin/curadoria/imagens/estado    — progresso das imagens
//   GET  /api/admin/curadoria/:pacote/novas     — baixa as obras da ala que o pacote não conhece
//                                                 (entraram depois): o arquivo volta para curadoria
//   POST /api/admin/curadoria/:pacote/novas/visiveis?valor=0|1 — esconde (0) ou mostra (1) essas
//                                                 obras nas salas; na busca elas aparecem sempre
//
// Regras de segurança da aplicação:
//   • só mexe em obras que estão hoje na ala do pacote (ou que o próprio pacote já moveu);
//     obras que outra ferramenta mudou de lugar desde então são listadas e ficam como estão;
//   • nenhuma obra é apagada: o que sai da ala vai para outra ala ou fica "arquivada" com motivo;
//   • os valores de antes da primeira curadoria ficam em curadoria_anterior; cada versão nova
//     guarda o estado da versão anterior em curadoria_pilha (e as salas em curadoria_aplicacoes.antes),
//     então "Desfazer" volta um passo de cada vez.
//
// COMO LIGAR (1 linha no server.js, ANTES do app.get("*")):
//     require("./acervo_curado").montarAcervoCurado(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const fs   = require("fs");
const crypto = require("crypto");
const path = require("path");
const { enviarParaR2, enviarBufferParaR2, r2Ativo } = require("./r2");

const DADOS = path.join(__dirname, "dados");
const TAM_SALA = 18;

// ─── Migração ────────────────────────────────────────────────────────────────
let migrado = null;
function migrar(pool) {
  if (!migrado) migrado = (async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS momentos (
        id TEXT PRIMARY KEY, nome TEXT NOT NULL, estado TEXT, ano_ini INT, ano_fim INT,
        texto JSONB NOT NULL DEFAULT '{}'::jsonb, status TEXT NOT NULL DEFAULT 'rascunho',
        atualizado_em BIGINT DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
      );
      CREATE TABLE IF NOT EXISTS nucleos (
        id TEXT PRIMARY KEY, tipo TEXT NOT NULL, nome TEXT NOT NULL,
        alas TEXT[] NOT NULL DEFAULT '{}', momentos TEXT[] NOT NULL DEFAULT '{}',
        dados JSONB NOT NULL DEFAULT '{}'::jsonb, texto JSONB NOT NULL DEFAULT '{}'::jsonb,
        status TEXT NOT NULL DEFAULT 'rascunho',
        atualizado_em BIGINT DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
      );
      CREATE TABLE IF NOT EXISTS nucleo_obras (
        nucleo_id TEXT NOT NULL REFERENCES nucleos(id) ON DELETE CASCADE,
        artwork_id TEXT NOT NULL, papel TEXT, ordem INT,
        PRIMARY KEY (nucleo_id, artwork_id)
      );
      CREATE INDEX IF NOT EXISTS idx_nucleo_obras_obra ON nucleo_obras(artwork_id);
      CREATE TABLE IF NOT EXISTS ala_salas (
        ala_id TEXT NOT NULL, n INT NOT NULL, zona TEXT, obras TEXT[] NOT NULL DEFAULT '{}',
        aberta BOOLEAN NOT NULL DEFAULT FALSE, versao TEXT,
        PRIMARY KEY (ala_id, n)
      );
      CREATE TABLE IF NOT EXISTS ala_config (
        ala_id TEXT PRIMARY KEY, politica TEXT NOT NULL DEFAULT 'fixa', versao TEXT,
        atualizado_em BIGINT DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
      );
      ALTER TABLE ala_config ADD COLUMN IF NOT EXISTS novas_visiveis BOOLEAN NOT NULL DEFAULT TRUE;
      CREATE TABLE IF NOT EXISTS curadoria_aplicacoes (
        id SERIAL PRIMARY KEY, pacote TEXT, versao TEXT, acao TEXT, resumo JSONB,
        em BIGINT DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
      );
      ALTER TABLE curadoria_aplicacoes ADD COLUMN IF NOT EXISTS antes JSONB;
    `);
    for (const c of ["momento_id TEXT", "estado_hist TEXT", "governante TEXT", "cred TEXT", "cred_motivo TEXT",
                     "nota_procedencia JSONB", "instituicao TEXT", "inst_acc TEXT", "tipo_obra TEXT",
                     "so_busca BOOLEAN DEFAULT FALSE", "imagem_nova JSONB", "curadoria_versao TEXT",
                     "curadoria_anterior JSONB", "curadoria_pilha JSONB", "status TEXT DEFAULT 'publicada'", "hd_url TEXT",
                     "arquivo_motivo TEXT", "status_antes_arquivo TEXT", "medida_em BIGINT DEFAULT 0"])
      await pool.query(`ALTER TABLE artworks ADD COLUMN IF NOT EXISTS ${c}`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_art_momento ON artworks(momento_id)`);
    console.log("🏛  Acervo curado — tabelas prontas");
  })().catch(e => { migrado = null; throw e; });
  return migrado;
}

// ─── Pacote ──────────────────────────────────────────────────────────────────
function lerPacote(nome) {
  if (!/^[a-z0-9_-]+$/i.test(nome)) throw new Error("nome de pacote inválido");
  const f = path.join(DADOS, `${nome}.json`);
  if (!fs.existsSync(f)) throw new Error(`pacote ${nome}.json não encontrado em server/dados`);
  return JSON.parse(fs.readFileSync(f, "utf-8"));
}

const CAMPOS_FICHA = ["title", "artist", "date", "museum", "medium", "dimensions"];
const CAMPOS_EXTRA = ["momento_id", "estado_hist", "governante", "cred", "cred_motivo", "nota_procedencia",
                      "instituicao", "inst_acc", "tipo_obra"];
const CAMPOS_GUARDADOS = ["ala_id", "status", "arquivo_motivo", "status_antes_arquivo", "so_busca",
                          ...CAMPOS_FICHA, ...CAMPOS_EXTRA, "image_url", "hd_url"];

// A troca já feita só vale se for a mesma foto do pacote: uma obra pode receber outra depois.
function mesmaImagem(feita, nova) {
  if (!feita || feita.estado !== "ok") return false;
  return ["arquivo", "exibir", "dim"].every(k => (feita[k] ?? null) === (nova[k] ?? null));
}

// O que acontece com cada obra (mesma lógica para simular e aplicar)
function planejar(pac, atuais) {
  const plano = [], fora = [], ausentes = [];
  for (const o of pac.obras) {
    const a = atuais.get(o.id);
    if (!a) { ausentes.push(o.id); continue; }
    const jaAplicada = a.curadoria_versao === pac.versao;
    const naAla = a.ala_id === pac.ala || (a.curadoria_versao && a.curadoria_anterior && a.curadoria_anterior.ala_id === pac.ala);
    // "de": alas de onde o pacote pode buscar esta obra de propósito (ela já tinha saído da ala por outra versão)
    const deOutraAla = Array.isArray(o.de) && o.de.includes(a.ala_id);
    if (!naAla && !jaAplicada && !deOutraAla) { fora.push({ id: o.id, ala_hoje: a.ala_id, titulo: a.title }); continue; }
    const set = {};
    if (o.ala && o.ala !== a.ala_id) set.ala_id = o.ala;
    if (o.arquivar) {
      if ((a.status || "publicada") !== "arquivada") { set.status = "arquivada"; set.status_antes_arquivo = a.status || "publicada"; }
      set.arquivo_motivo = `curadoria ${pac.ala}: ${o.arquivar}`;
    }
    if (Boolean(o.so_busca) !== Boolean(a.so_busca)) set.so_busca = Boolean(o.so_busca);
    for (const [k, v] of Object.entries(o.ficha || {})) if ((a[k] || "") !== v) set[k] = v;
    for (const [k, v] of Object.entries(o.extra || {})) {
      const atual = a[k];
      if (JSON.stringify(atual ?? null) !== JSON.stringify(v)) set[k] = v;
    }
    if (o.imagem && !mesmaImagem(a.imagem_nova, o.imagem))
      set.imagem_nova = { ...o.imagem, estado: "pendente" };
    plano.push({ id: o.id, set, atual: a });
  }
  return { plano, fora, ausentes };
}

async function carregarAtuais(pool, ids) {
  const r = await pool.query(`SELECT * FROM artworks WHERE id = ANY($1::text[])`, [ids]);
  return new Map(r.rows.map(x => [x.id, x]));
}

function resumir(pac, { plano, fora, ausentes }) {
  const cont = {};
  const soma = k => { cont[k] = (cont[k] || 0) + 1; };
  for (const p of plano) {
    if (p.set.ala_id) soma(`muda de ala → ${p.set.ala_id}`);
    if (p.set.status === "arquivada") soma("arquivada (sai do site, não é apagada)");
    if (p.set.so_busca === true) soma("só na busca (fora das salas)");
    if (CAMPOS_FICHA.some(k => k in p.set)) soma("ficha corrigida (título, autor, data, museu, técnica ou dimensões)");
    if ("momento_id" in p.set) soma("recebe momento histórico");
    if ("nota_procedencia" in p.set) soma("recebe nota de procedência");
    if (p.set.imagem_nova) soma("troca de imagem (fica pendente até subir ao R2)");
    if (!Object.keys(p.set).length) soma("já está como o pacote");
  }
  return {
    pacote: pac.versao, ala: pac.ala, obras_no_pacote: pac.obras.length,
    mudancas: cont, salas: pac.salas.length,
    obras_nas_salas: pac.salas.reduce((s, x) => s + x.obras.length, 0),
    fora_da_ala: { n: fora.length, exemplos: fora.slice(0, 30) },
    nao_encontradas: { n: ausentes.length, exemplos: ausentes.slice(0, 30) },
    momentos: pac.momentos.length,
  };
}

async function aplicar(pool, pac) {
  await migrar(pool);
  const atuais = await carregarAtuais(pool, pac.obras.map(o => o.id));
  const pl = planejar(pac, atuais);
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    for (const m of pac.momentos)
      await cliente.query(
        `INSERT INTO momentos (id, nome, estado, ano_ini, ano_fim) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO UPDATE SET nome=EXCLUDED.nome, estado=EXCLUDED.estado,
           ano_ini=EXCLUDED.ano_ini, ano_fim=EXCLUDED.ano_fim, atualizado_em=EXTRACT(EPOCH FROM NOW())::BIGINT`,
        [m.id, m.nome, m.estado || null, m.ano_ini || null, m.ano_fim || null]);
    for (const p of pl.plano) {
      const cols = Object.keys(p.set);
      const anterior = {};
      for (const k of CAMPOS_GUARDADOS) anterior[k] = p.atual[k] ?? null;
      const valores = cols.map(k => (k === "nota_procedencia" || k === "imagem_nova") ? JSON.stringify(p.set[k]) : p.set[k]);
      const sets = cols.map((k, i) => `${k} = $${i + 2}`);
      const params = [p.id, ...valores, pac.versao, JSON.stringify(anterior)];
      sets.push(`curadoria_versao = $${cols.length + 2}`);
      sets.push(`curadoria_anterior = COALESCE(curadoria_anterior, $${cols.length + 3}::jsonb)`);
      const versaoAntes = p.atual.curadoria_versao;
      if (versaoAntes && versaoAntes !== pac.versao) {
        // obra já curada por outra versão: guarda como ela estava, para o Desfazer voltar a essa versão
        params.push(JSON.stringify([{ versao: versaoAntes, campos: { ...anterior, imagem_nova: p.atual.imagem_nova ?? null } }]));
        sets.push(`curadoria_pilha = COALESCE(curadoria_pilha, '[]'::jsonb) || $${params.length}::jsonb`);
      }
      await cliente.query(`UPDATE artworks SET ${sets.join(", ")} WHERE id = $1`, params);
    }
    // salas: a sequência curada inteira é regravada; só as obras que existem no banco entram.
    // Se a ala estava em outra versão, as salas e a configuração dela ficam guardadas no registro.
    const existe = new Set([...atuais.keys()]);
    const cfgAntes = (await cliente.query(`SELECT politica, versao, novas_visiveis FROM ala_config WHERE ala_id = $1`, [pac.ala])).rows[0];
    let antes = null;
    if (cfgAntes && cfgAntes.versao && cfgAntes.versao !== pac.versao) {
      const sl = await cliente.query(`SELECT n, zona, obras, aberta, versao FROM ala_salas WHERE ala_id = $1 ORDER BY n`, [pac.ala]);
      antes = { config: cfgAntes, salas: sl.rows };
    }
    await cliente.query(`DELETE FROM ala_salas WHERE ala_id = $1`, [pac.ala]);
    for (const s of pac.salas)
      await cliente.query(`INSERT INTO ala_salas (ala_id, n, zona, obras, aberta, versao) VALUES ($1,$2,$3,$4,$5,$6)`,
        [pac.ala, s.n, s.zona || null, s.obras.filter(id => existe.has(id)), !!s.aberta, pac.versao]);
    await cliente.query(
      `INSERT INTO ala_config (ala_id, politica, versao) VALUES ($1,$2,$3)
       ON CONFLICT (ala_id) DO UPDATE SET politica=EXCLUDED.politica, versao=EXCLUDED.versao,
         atualizado_em=EXTRACT(EPOCH FROM NOW())::BIGINT`,
      [pac.ala, pac.politica || "fixa", pac.versao]);
    const resumo = resumir(pac, pl);
    await cliente.query(`INSERT INTO curadoria_aplicacoes (pacote, versao, acao, resumo, antes) VALUES ($1,$2,'aplicar',$3,$4)`,
      [pac.ala, pac.versao, JSON.stringify(resumo), antes ? JSON.stringify(antes) : null]);
    await cliente.query("COMMIT");
    return resumo;
  } catch (e) {
    await cliente.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
}

// Desfaz a versão em vigor na ala (não a do arquivo): volta à versão anterior, se houver,
// ou a como as obras eram antes de qualquer curadoria.
async function desfazer(pool, pac) {
  await migrar(pool);
  const cfg = (await pool.query(`SELECT versao FROM ala_config WHERE ala_id = $1`, [pac.ala])).rows[0];
  const versao = (cfg && cfg.versao) || pac.versao;
  const r = await pool.query(
    `SELECT id, curadoria_anterior, curadoria_pilha FROM artworks
      WHERE curadoria_versao = $1 AND curadoria_anterior IS NOT NULL`, [versao]);
  const log = (await pool.query(
    `SELECT antes FROM curadoria_aplicacoes WHERE pacote = $1 AND versao = $2 AND acao = 'aplicar' AND antes IS NOT NULL
      ORDER BY id DESC LIMIT 1`, [pac.ala, versao])).rows[0];
  const antes = log && log.antes;
  const cliente = await pool.connect();
  let voltaramVersao = 0, voltaramOriginal = 0;
  try {
    await cliente.query("BEGIN");
    for (const { id, curadoria_anterior: orig, curadoria_pilha: pilha } of r.rows) {
      const topo = Array.isArray(pilha) && pilha.length ? pilha[pilha.length - 1] : null;
      const jsonb = k => k === "nota_procedencia" || k === "imagem_nova";
      if (topo && topo.versao !== versao) {
        const a = topo.campos || {};
        const cols = [...CAMPOS_GUARDADOS, "imagem_nova"].filter(k => k in a);
        const valores = cols.map(k => (jsonb(k) && a[k] !== null) ? JSON.stringify(a[k]) : a[k]);
        await cliente.query(
          `UPDATE artworks SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(", ")},
             curadoria_versao = $${cols.length + 2}, curadoria_pilha = $${cols.length + 3}::jsonb WHERE id = $1`,
          [id, ...valores, topo.versao, JSON.stringify(pilha.slice(0, -1))]);
        voltaramVersao++;
      } else {
        const cols = CAMPOS_GUARDADOS.filter(k => k in orig);
        const valores = cols.map(k => (jsonb(k) && orig[k] !== null) ? JSON.stringify(orig[k]) : orig[k]);
        await cliente.query(
          `UPDATE artworks SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(", ")},
             imagem_nova = NULL, curadoria_versao = NULL, curadoria_anterior = NULL, curadoria_pilha = NULL WHERE id = $1`,
          [id, ...valores]);
        voltaramOriginal++;
      }
    }
    await cliente.query(`DELETE FROM ala_salas WHERE ala_id = $1`, [pac.ala]);
    if (antes && antes.config) {
      for (const s of antes.salas || [])
        await cliente.query(`INSERT INTO ala_salas (ala_id, n, zona, obras, aberta, versao) VALUES ($1,$2,$3,$4,$5,$6)`,
          [pac.ala, s.n, s.zona, s.obras, s.aberta, s.versao]);
      await cliente.query(
        `UPDATE ala_config SET politica = $2, versao = $3, novas_visiveis = $4,
           atualizado_em = EXTRACT(EPOCH FROM NOW())::BIGINT WHERE ala_id = $1`,
        [pac.ala, antes.config.politica, antes.config.versao, antes.config.novas_visiveis !== false]);
    } else {
      await cliente.query(`DELETE FROM ala_config WHERE ala_id = $1`, [pac.ala]);
    }
    const resumo = { versao_desfeita: versao, volta_para: antes && antes.config ? antes.config.versao : "antes da curadoria",
                     obras_na_versao_anterior: voltaramVersao, obras_restauradas_ao_original: voltaramOriginal };
    await cliente.query(`INSERT INTO curadoria_aplicacoes (pacote, versao, acao, resumo) VALUES ($1,$2,'desfazer',$3)`,
      [pac.ala, versao, JSON.stringify(resumo)]);
    await cliente.query("COMMIT");
    return resumo;
  } catch (e) {
    await cliente.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
}

// ─── Imagens novas → R2 (uma por vez, em segundo plano) ───────────────────────
const fila = { rodando: false, feitas: 0, erros: 0, ultima: null, inicio: 0, parar: false };

// O nome no R2 leva a marca do conteúdo. Com nome fixo, a segunda troca da mesma obra
// cairia sobre a primeira, que o navegador guarda por um ano.
const marca = x => "_" + crypto.createHash("sha1").update(x).digest("hex").slice(0, 8);

async function subirUmaImagem(pool, row) {
  const im = row.imagem_nova || {};
  let urlExibir, urlHd;
  if (im.arquivo) {
    const f = path.join(DADOS, "imagens", path.basename(im.arquivo));
    const buf = fs.readFileSync(f);
    urlExibir = await enviarBufferParaR2(`obras/${row.id.replace(/[^a-zA-Z0-9_-]/g, "_")}${marca(buf)}.jpg`, buf, "image/jpeg");
    urlHd = urlExibir;
  } else {
    urlExibir = await enviarParaR2(row.id, im.exibir, { sufixo: marca(im.exibir), timeout: 90000 });
    urlHd = im.hd || im.exibir;
  }
  if (!urlExibir) throw new Error("R2 inativo ou sem resposta");
  await pool.query(
    `UPDATE artworks SET image_url = $2, hd_url = $3, medida_em = 0,
       imagem_nova = imagem_nova || jsonb_build_object('estado','ok','r2',$2::text,'em',EXTRACT(EPOCH FROM NOW())::BIGINT)
     WHERE id = $1`, [row.id, urlExibir, urlHd]);
}

async function rodarFila(pool) {
  if (fila.rodando) return;
  Object.assign(fila, { rodando: true, feitas: 0, erros: 0, inicio: Date.now(), parar: false, ultima: null });
  try {
    for (;;) {
      if (fila.parar) break;
      const r = await pool.query(
        `SELECT id, imagem_nova FROM artworks WHERE imagem_nova->>'estado' = 'pendente' ORDER BY id LIMIT 1`);
      if (!r.rows.length) break;
      const row = r.rows[0];
      try {
        await subirUmaImagem(pool, row);
        fila.feitas++; fila.ultima = { id: row.id, ok: true };
        await new Promise(s => setTimeout(s, 1200));
      } catch (e) {
        if (e.code === 429) { fila.ultima = { id: row.id, ok: false, erro: "429 — esperando 60 s" }; await new Promise(s => setTimeout(s, 60000)); continue; }
        fila.erros++; fila.ultima = { id: row.id, ok: false, erro: e.message };
        await pool.query(`UPDATE artworks SET imagem_nova = imagem_nova || jsonb_build_object('estado','erro','erro',$2::text) WHERE id = $1`,
          [row.id, e.message]);
      }
    }
  } finally { fila.rodando = false; }
}

async function estadoImagens(pool) {
  await migrar(pool);
  const r = await pool.query(
    `SELECT imagem_nova->>'estado' AS e, COUNT(*)::int AS n FROM artworks WHERE imagem_nova IS NOT NULL GROUP BY 1`);
  const por = Object.fromEntries(r.rows.map(x => [x.e, x.n]));
  const erros = await pool.query(
    `SELECT id, title, imagem_nova->>'erro' AS erro, imagem_nova->>'exibir' AS url FROM artworks
      WHERE imagem_nova->>'estado' = 'erro' ORDER BY id LIMIT 50`);
  return { r2_ativo: r2Ativo(), rodando: fila.rodando, nesta_rodada: { feitas: fila.feitas, erros: fila.erros },
           ultima: fila.ultima, total: por, erros: erros.rows };
}

// ─── Rotas ───────────────────────────────────────────────────────────────────
function montarAcervoCurado(app, pool) {
  migrar(pool).catch(e => console.log("🏛  Acervo curado — migração:", e.message));
  const galeria = () => { try { require("./galeria").limparCache(); } catch {} };

  app.get("/api/admin/curadoria/:pacote/simular", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await migrar(pool);
      const pac = lerPacote(req.params.pacote);
      const atuais = await carregarAtuais(pool, pac.obras.map(o => o.id));
      res.json({ simulacao: true, ...resumir(pac, planejar(pac, atuais)), obras_na_ala_fora_do_pacote: (await novasDaAla(pac)).length });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/admin/curadoria/:pacote/aplicar", async (req, res) => {
    try { const r = await aplicar(pool, lerPacote(req.params.pacote)); galeria(); res.json({ ok: true, ...r }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/admin/curadoria/:pacote/desfazer", async (req, res) => {
    try { const r = await desfazer(pool, lerPacote(req.params.pacote)); galeria(); res.json({ ok: true, ...r }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Obras da ala que não estão no pacote (entraram depois da curadoria)
  const novasDaAla = async pac => {
    const conhecidas = pac.obras.map(o => o.id);
    const r = await pool.query(
      `SELECT * FROM artworks WHERE ala_id = $1 AND NOT (id = ANY($2::text[]))
         AND image_url IS NOT NULL AND image_url <> '' AND COALESCE(status,'publicada') = 'publicada'
       ORDER BY id`, [pac.ala, conhecidas]);
    return r.rows;
  };

  app.get("/api/admin/curadoria/:pacote/novas", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await migrar(pool);
      const pac = lerPacote(req.params.pacote);
      const rows = await novasDaAla(pac);
      const { mapRow } = require("./galeria");
      const lista = rows.map(r => ({ ...mapRow(r), wikidataId: r.wikidata_id || null, imgW: r.img_w || null, imgH: r.img_h || null,
                                     soBusca: !!r.so_busca, indexadaEm: r.indexed_at || null }));
      if (req.query.contar === "1") return res.json({ ala: pac.ala, novas: lista.length });
      res.set("Content-Disposition", `attachment; filename="${pac.ala}_novas_${new Date().toISOString().slice(0, 10)}.json"`);
      res.type("application/json").send(JSON.stringify({ ala: pac.ala, pacote: pac.versao, gerado_em: new Date().toISOString(),
                                                         total: lista.length, obras: lista }, null, 1));
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/admin/curadoria/:pacote/novas/visiveis", async (req, res) => {
    try {
      await migrar(pool);
      const pac = lerPacote(req.params.pacote);
      const valor = req.query.valor !== "0";
      const r = await pool.query(`UPDATE ala_config SET novas_visiveis = $2 WHERE ala_id = $1 RETURNING novas_visiveis`, [pac.ala, valor]);
      if (!r.rows.length) return res.status(400).json({ error: "aplique o pacote antes" });
      galeria();
      res.json({ ok: true, ala: pac.ala, novas_visiveis: r.rows[0].novas_visiveis });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/curadoria/:pacote/novas/visiveis", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await migrar(pool);
      const pac = lerPacote(req.params.pacote);
      const r = await pool.query(`SELECT novas_visiveis FROM ala_config WHERE ala_id = $1`, [pac.ala]);
      res.json({ ala: pac.ala, aplicado: !!r.rows.length, novas_visiveis: r.rows.length ? r.rows[0].novas_visiveis : null,
                 novas: (await novasDaAla(pac)).length });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/admin/curadoria/imagens/iniciar", async (req, res) => {
    try {
      await migrar(pool);
      if (!r2Ativo()) return res.status(400).json({ error: "R2 não configurado (variáveis R2_* no Railway)" });
      if (req.query.repetir_erros === "1")
        await pool.query(`UPDATE artworks SET imagem_nova = imagem_nova || '{"estado":"pendente"}'::jsonb WHERE imagem_nova->>'estado' = 'erro'`);
      rodarFila(pool).then(galeria).catch(e => console.log("🏛  Imagens:", e.message));
      res.json({ ok: true, iniciada: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/admin/curadoria/imagens/parar", (req, res) => { fila.parar = true; res.json({ ok: true }); });

  app.get("/api/admin/curadoria/imagens/estado", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try { res.json(await estadoImagens(pool)); } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/curadoria/historico", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await migrar(pool);
      const r = await pool.query(`SELECT * FROM curadoria_aplicacoes ORDER BY id DESC LIMIT 20`);
      res.json({ historico: r.rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/aplicar-curadoria", (req, res) => {
    res.set("Cache-Control", "no-store");
    const pacotes = fs.existsSync(DADOS) ? fs.readdirSync(DADOS).filter(f => f.endsWith(".json")).map(f => f.replace(/\.json$/, "")) : [];
    res.send(paginaAplicar(pacotes));
  });

  console.log("🏛  Acervo curado montado — /aplicar-curadoria");
}

function paginaAplicar(pacotes) {
  const opcoes = pacotes.map(p => `<option>${p}</option>`).join("");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Aplicar curadoria — Germanus.Art</title>
<style>
body{font:15px/1.5 Verdana,Geneva,sans-serif;margin:0;background:#faf8f4;color:#111}
main{max-width:760px;margin:0 auto;padding:24px 16px 60px}
h1{font:600 28px Georgia,serif;margin:0 0 6px}h2{font:600 20px Georgia,serif;margin:28px 0 8px}
p{color:#555;margin:0 0 12px}select,button{font:inherit;min-height:44px;padding:8px 14px;border-radius:4px;border:1px solid #bbb;background:#fff}
button{cursor:pointer;margin:4px 6px 4px 0}button.forte{background:#7A5C4A;color:#fff;border-color:#7A5C4A}
pre{background:#fff;border:1px solid #e3ddd3;border-radius:6px;padding:12px;white-space:pre-wrap;word-break:break-word;font-size:13px;min-height:40px}
</style></head><body><main>
<h1>Aplicar curadoria</h1>
<p>1. Simule e confira. 2. Aplique. 3. Suba as imagens novas. Nada é apagado: cada obra guarda o que era antes, e "Desfazer" volta à versão anterior (um passo por clique).</p>
<h2>Pacote</h2><select id="p">${opcoes}</select>
<div><button id="sim">1 · Simular</button><button id="apl" class="forte">2 · Aplicar</button><button id="des">Desfazer</button></div>
<pre id="out">Escolha o pacote e simule.</pre>
<h2>Obras que entraram depois</h2>
<p>Obras que estão na ala mas não passaram por esta curadoria. Baixe o arquivo e mande para a curadoria; enquanto isso, você pode tirá-las das salas (elas continuam na busca).</p>
<div><a id="baixar" href="#"><button>Baixar obras não curadas</button></a><button id="esc">Esconder das salas</button><button id="mos">Mostrar nas salas</button></div>
<pre id="nov">—</pre>
<h2>Imagens novas</h2>
<p>Sobem uma por vez para o R2. Pode fechar a página: continua no servidor.</p>
<div><button id="ini" class="forte">3 · Subir imagens</button><button id="rep">Repetir as que deram erro</button><button id="par">Parar</button></div>
<pre id="img">—</pre>
<script>
function $(i){return document.getElementById(i)}
function mostrar(el,d){el.textContent=JSON.stringify(d,null,2)}
async function chamar(m,u){var r=await fetch(u,{method:m});var d=await r.json().catch(function(){return{error:'resposta inválida'}});return d}
$('sim').onclick=async function(){$('out').textContent='Simulando…';mostrar($('out'),await chamar('GET','/api/admin/curadoria/'+$('p').value+'/simular'))};
$('apl').onclick=async function(){if(!confirm('Aplicar o pacote '+$('p').value+'?'))return;$('out').textContent='Aplicando…';mostrar($('out'),await chamar('POST','/api/admin/curadoria/'+$('p').value+'/aplicar'))};
$('des').onclick=async function(){if(!confirm('Desfazer a versão em vigor? A ala volta à versão anterior da curadoria.'))return;$('out').textContent='Desfazendo…';mostrar($('out'),await chamar('POST','/api/admin/curadoria/'+$('p').value+'/desfazer'))};
$('ini').onclick=async function(){mostrar($('img'),await chamar('POST','/api/admin/curadoria/imagens/iniciar'))};
$('rep').onclick=async function(){mostrar($('img'),await chamar('POST','/api/admin/curadoria/imagens/iniciar?repetir_erros=1'))};
$('par').onclick=async function(){mostrar($('img'),await chamar('POST','/api/admin/curadoria/imagens/parar'))};
function novas(){var p=$('p').value;$('baixar').href='/api/admin/curadoria/'+p+'/novas';chamar('GET','/api/admin/curadoria/'+p+'/novas/visiveis').then(function(d){
  $('nov').textContent=d.error?d.error:(d.novas+' obras não curadas · '+(d.aplicado?(d.novas_visiveis?'aparecem nas salas':'escondidas das salas (só na busca)'):'pacote ainda não aplicado'))})}
$('esc').onclick=async function(){await chamar('POST','/api/admin/curadoria/'+$('p').value+'/novas/visiveis?valor=0');novas()};
$('mos').onclick=async function(){await chamar('POST','/api/admin/curadoria/'+$('p').value+'/novas/visiveis?valor=1');novas()};
$('p').onchange=novas;novas();
async function estado(){try{mostrar($('img'),await chamar('GET','/api/admin/curadoria/imagens/estado'))}catch(e){}}
estado();setInterval(estado,5000);
</script></main></body></html>`;
}

module.exports = { montarAcervoCurado, migrar, planejar, TAM_SALA, _teste: { rodarFila, estadoImagens } };
