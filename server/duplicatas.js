// server/duplicatas.js — DUPLICATAS: uma pintura, uma ficha no site
// ─────────────────────────────────────────────────────────────────────────────
// Acha a mesma pintura gravada mais de uma vez (mesma chave do /censo) e deixa
// só UMA. As outras vão para "arquivada" — nada é apagado, e cada lote pode ser
// desfeito.
//
// QUAL CÓPIA FICA (nesta ordem — regra do André, 11/12/2026):
//   1. a que está numa exposição (nunca se mexe em obra de exposição);
//   2. a que tem imagem funcionando;
//   3. a de MUSEU OFICIAL: Met, AIC, Cleveland, Europeana (dado da instituição),
//      fotos oficiais da Curadoria 2 e reproduções do Google Art Project;
//   4. a de MELHOR IMAGEM: maior lado menor medido (img_w × img_h);
//   5. desempate: a que já está no site, a que você curou, a mais antiga.
// Você pode trocar a escolha tocando em outra cópia do grupo.
//
// O QUE A CÓPIA QUE FICA HERDA
//   • se ela não estava no site e uma cópia arquivada estava → é publicada na
//     ala daquela cópia (a sua curadoria vence);
//   • se uma cópia arquivada foi curada por você numa ala diferente → a ala vai junto;
//   • textos da Wikipédia (wiki_*) que faltarem nela.
//
// FORTES   = mesmo artista + mesmo título + mesmo ano → dá para resolver em lote.
// PROVÁVEIS = mesmo artista + mesmo título, anos diferentes ou sem ano → só você
//             decide, grupo a grupo ("mesma obra" ou "obras diferentes").
//
// Rotas (todas atrás da Administração):
//   GET  /duplicatas                     página
//   GET  /api/duplicatas/grupos          ?tipo=fortes|provaveis&offset=
//   POST /api/duplicatas/medir           mede as imagens ainda sem medida
//   POST /api/duplicatas/resolver        { tipo, chaves?:[], todas?:bool, manter?:{chave:id} }
//   POST /api/duplicatas/ignorar         { chave }   (prováveis: "obras diferentes")
//   GET  /api/duplicatas/lotes
//   POST /api/duplicatas/desfazer        { lote }
// ─────────────────────────────────────────────────────────────────────────────

const ST = `COALESCE(a.status,'publicada')`;
const VISIVEL = `(${ST}='publicada' AND a.image_url IS NOT NULL AND a.image_url<>''
                  AND a.ala_id IS NOT NULL AND a.ala_id<>'entrada')`;
const NORM = (expr) => `trim(regexp_replace(lower(translate(${expr},
  'áàâãäåéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
  'aaaaaaeeeeiiiiooooouuuucnaaaaaaeeeeiiiiooooouuuucn')), '[^a-z0-9]+', ' ', 'g'))`;
const KA = NORM(`split_part(split_part(split_part(COALESCE(a.artist,''), E'\\n', 1), '(', 1), ',', 1)`);
const KT = NORM(`COALESCE(a.title,'')`);
const ANO = `substring(COALESCE(a.date,'') from '\\d{4}')`;
const ANONIMO = `'^(unknown|anonymous|anonimo|anonyme|desconhecido|anoniem|unbekannt|$)'`;
const SEM_TITULO = `'^(untitled|sem titulo|sans titre|senza titolo|ohne titel|zonder titel)$'`;

const FONTES_OFICIAIS = new Set(["met", "aic", "cleveland", "europeana", "shanghai_museum"]);
const NOME_FONTE = { met: "Met", aic: "Art Institute of Chicago", cleveland: "Cleveland", europeana: "Europeana",
  wikimedia_commons: "Wikimedia Commons", semeador: "Commons (semeador)", wikidata: "Wikidata",
  curadoria: "Curadoria", curadoria_manual: "Curadoria manual", shanghai_museum: "Museu de Xangai" };
const WIKIS = ["wiki_en", "wiki_fr", "wiki_es", "wiki_it", "wiki_pt", "wiki_de"];
const POR_PAGINA = 30;

const agora = () => Math.floor(Date.now() / 1000);
let cols = null;
async function colunas(pool) {
  if (cols) return cols;
  const r = await pool.query(`SELECT table_name, column_name FROM information_schema.columns
                               WHERE table_name IN ('artworks','curadoria2','colecao_obras')`);
  cols = { artworks: new Set(), curadoria2: new Set(), colecao_obras: new Set() };
  for (const x of r.rows) cols[x.table_name].add(x.column_name);
  return cols;
}

// ─── Grupos ──────────────────────────────────────────────────────────────────
let cache = { em: 0, tipo: null, grupos: null };

async function grupos(pool, tipo) {
  if (cache.grupos && cache.tipo === tipo && Date.now() - cache.em < 120000) return cache.grupos;
  const c = await colunas(pool);
  const A = (nome, alt = "NULL") => c.artworks.has(nome) ? `a.${nome}` : alt;
  const comAno = tipo === "fortes";
  const expo = c.colecao_obras.has("obra_id")
    ? `EXISTS (SELECT 1 FROM colecao_obras co WHERE co.obra_id=a.id)` : `FALSE`;
  const c2 = c.curadoria2.has("foto_oficial")
    ? `EXISTS (SELECT 1 FROM curadoria2 c2 WHERE c2.id=a.id AND c2.foto_oficial)` : `FALSE`;
  const r = await pool.query(`
    WITH k AS (
      SELECT a.id, a.source, a.title, a.artist, a.date, a.museum, a.image_url, a.hd_url, a.ala_id,
             ${ST} AS st, ${VISIVEL} AS visivel,
             ${A("img_w")} AS w, ${A("img_h")} AS h, ${A("medida_em")} AS medida_em,
             COALESCE(${A("curado", "FALSE")}, FALSE) AS curado,
             COALESCE(${A("falhas_imagem", "0")}, 0) AS falhas,
             ${A("img_retirada_em")} AS retirada,
             ${A("indexed_at", "0")} AS indexed_at,
             ${expo} AS em_expo, ${c2} AS c2_oficial,
             ${KA} AS ka, ${KT} AS kt, ${ANO} AS ano
        FROM artworks a
       WHERE ${ST} <> 'arquivada')
    SELECT ka || '|' || kt ${comAno ? "|| '|' || ano" : ""} AS chave,
           COUNT(*)::int AS n, COUNT(*) FILTER (WHERE visivel)::int AS visiveis,
           json_agg(json_build_object('id',id,'fonte',source,'titulo',title,'artista',artist,'data',date,
             'museu',museum,'img',image_url,'hd',hd_url,'ala',ala_id,'status',st,'visivel',visivel,
             'w',w,'h',h,'medida',medida_em,'curado',curado,'falhas',falhas,'retirada',retirada,
             'indexado',indexed_at,'em_expo',em_expo,'c2_oficial',c2_oficial)) AS obras
      FROM k
     WHERE ka !~ ${ANONIMO} AND length(kt) >= 6 AND kt !~ ${SEM_TITULO}
       ${comAno ? "AND ano IS NOT NULL" : ""}
       AND NOT EXISTS (SELECT 1 FROM dup_ignorados i
                        WHERE i.chave = ka || '|' || kt ${comAno ? "|| '|' || ano" : ""})
     GROUP BY ka, kt${comAno ? ", ano" : ""}
    HAVING COUNT(*) > 1 ${comAno ? "" : "AND COUNT(DISTINCT ano) + COUNT(*) FILTER (WHERE ano IS NULL) > 1"}
     ORDER BY COUNT(*) FILTER (WHERE visivel) DESC, COUNT(*) DESC`);
  const lista = r.rows.map(g => ({ ...g, obras: g.obras.map(enriquecer), sugerida: null }));
  for (const g of lista) {
    const fica = escolher(g.obras);
    g.sugerida = fica.id;
    g.alerta = alertaDo(g.obras, fica);
  }
  cache = { em: Date.now(), tipo, grupos: lista };
  return lista;
}

function enriquecer(o) {
  const id = String(o.id || "");
  o.oficial = FONTES_OFICIAIS.has(o.fonte) || !!o.c2_oficial || id.startsWith("gap_");
  o.imagem_ok = !!o.img && !o.retirada && !(o.falhas > 0);
  o.lado = o.w > 0 && o.h > 0 ? Math.min(o.w, o.h) : null;
  o.fonte_nome = NOME_FONTE[o.fonte] || o.fonte || "?";
  if (id.startsWith("gap_")) o.fonte_nome = "Google Art Project";
  return o;
}

// avisos para você olhar antes de resolver
function alertaDo(obras, fica) {
  const melhorFora = escolher(obras.map(o => ({ ...o, em_expo: false })));
  if (fica.em_expo && melhorFora.id !== fica.id)
    return "A exposição usa uma cópia pior (" + (fica.lado ? fica.lado + " px" : "sem medida") + ") que a de " +
           melhorFora.fonte_nome + (melhorFora.lado ? " (" + melhorFora.lado + " px)" : "") +
           ". Troque a obra na exposição; este grupo fica de fora do lote.";
  const maior = Math.max(0, ...obras.filter(o => o.imagem_ok).map(o => o.lado || 0));
  if (fica.lado && maior >= 2 * fica.lado)
    return "A cópia oficial tem imagem " + (maior / fica.lado).toFixed(1).replace(".", ",") +
           "× menor que a melhor do grupo. Se preferir a imagem, toque nela.";
  return null;
}

// a regra de escolha, em ordem
function escolher(obras) {
  const b = x => (x ? 1 : 0);
  return obras.slice().sort((x, y) =>
    b(y.em_expo) - b(x.em_expo) ||
    b(y.imagem_ok) - b(x.imagem_ok) ||
    b(y.oficial) - b(x.oficial) ||
    (y.lado ?? -1) - (x.lado ?? -1) ||
    b(y.visivel) - b(x.visivel) ||
    b(y.curado) - b(x.curado) ||
    (Number(x.indexado) || 0) - (Number(y.indexado) || 0)
  )[0];
}

// ─── Resolver um grupo ───────────────────────────────────────────────────────
async function resolverGrupo(pool, g, manterId, lote) {
  const obras = g.obras;
  const exposicoes = obras.filter(o => o.em_expo);
  if (exposicoes.length > 1) return { pulado: "mais de uma cópia em exposição" };
  let fica = obras.find(o => o.id === manterId) || obras.find(o => o.id === g.sugerida);
  if (exposicoes.length === 1) {
    // obra de exposição nunca vai para o arquivo; se ela não é a melhor cópia, você decide na exposição
    const melhorFora = escolher(obras.map(o => ({ ...o, em_expo: false })));
    if (melhorFora.id !== exposicoes[0].id || fica.id !== exposicoes[0].id)
      return { pulado: "exposição usa outra cópia" };
    fica = exposicoes[0];
  }
  const saem = obras.filter(o => o.id !== fica.id);
  if (!saem.length) return { pulado: "nada a arquivar" };

  const c = await colunas(pool);
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    // a cópia que fica: herda a presença no site e a sua curadoria
    const visivelSai = saem.find(o => o.visivel && o.curado) || saem.find(o => o.visivel);
    const curadaSai = saem.find(o => o.visivel && o.curado && o.ala && o.ala !== fica.ala);
    let novoStatus = fica.status, novaAla = fica.ala, novoCurado = fica.curado;
    if (!fica.visivel && visivelSai && fica.imagem_ok) {
      novoStatus = "publicada"; novaAla = visivelSai.ala; novoCurado = fica.curado || visivelSai.curado;
    } else if (curadaSai && !fica.curado) {
      novaAla = curadaSai.ala; novoCurado = true;
    }
    await cli.query(
      `INSERT INTO dup_log (lote, chave, obra_id, manter_id, papel, status_antes, ala_antes, curado_antes, em)
       VALUES ($1,$2,$3,$3,'mantida',$4,$5,$6,$7)`,
      [lote, g.chave, fica.id, fica.status, fica.ala, !!fica.curado, agora()]);
    if (novoStatus !== fica.status || novaAla !== fica.ala || novoCurado !== fica.curado) {
      await cli.query(`UPDATE artworks SET status=$2, ala_id=$3${c.artworks.has("curado") ? ", curado=$4" : ""} WHERE id=$1`,
        c.artworks.has("curado") ? [fica.id, novoStatus, novaAla, novoCurado] : [fica.id, novoStatus, novaAla]);
    }
    // textos da Wikipédia que faltam na cópia que fica
    const wikis = WIKIS.filter(w => c.artworks.has(w));
    if (wikis.length) {
      await cli.query(
        `UPDATE artworks k SET ${wikis.map(w => `${w}=COALESCE(NULLIF(k.${w},''),
            (SELECT s.${w} FROM artworks s WHERE s.id = ANY($2::text[]) AND COALESCE(s.${w},'')<>'' LIMIT 1))`).join(", ")}
          WHERE k.id=$1`, [fica.id, saem.map(o => o.id)]);
    }
    // as outras vão para o arquivo
    for (const o of saem) {
      await cli.query(
        `INSERT INTO dup_log (lote, chave, obra_id, manter_id, papel, status_antes, ala_antes, curado_antes, em)
         VALUES ($1,$2,$3,$4,'arquivada',$5,$6,$7,$8)`,
        [lote, g.chave, o.id, fica.id, o.status, o.ala, !!o.curado, agora()]);
      await cli.query(`UPDATE artworks SET status='arquivada', dup_de=$2 WHERE id=$1`, [o.id, fica.id]);
    }
    await cli.query("COMMIT");
    return { arquivadas: saem.length, saiu_do_site: saem.filter(o => o.visivel).length,
             publicada: novoStatus !== fica.status };
  } catch (e) {
    await cli.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { cli.release(); }
}

// ─── Trabalho em segundo plano (medir e resolver) ────────────────────────────
let job = { rodando: false, tipo: null, etapa: "", alvo: 0, feitas: 0, arquivadas: 0, saiu_do_site: 0,
            publicadas: 0, pulados: 0, erros: 0, ultimo_erro: null, lote: null, inicio: null, fim: null };

async function medirPendentes(pool) {
  const { medirLista } = require("./medidor");
  job = { ...job, rodando: true, etapa: "medindo imagens", alvo: 0, feitas: 0, erros: 0, ultimo_erro: null,
          inicio: agora(), fim: null };
  try {
    const ids = new Map();
    for (const tipo of ["fortes", "provaveis"]) {
      for (const g of await grupos(pool, tipo))
        for (const o of g.obras) if (!o.medida && o.img) ids.set(o.id, o.hd || o.img);
    }
    const lista = [...ids].map(([id, url]) => ({ id, url_medir: url }));
    job.alvo = lista.length;
    for (let i = 0; i < lista.length; i += 30) {
      await medirLista(pool, lista.slice(i, i + 30));
      job.feitas = Math.min(lista.length, i + 30);
    }
    cache = { em: 0, tipo: null, grupos: null };
    job.etapa = "medição concluída";
  } catch (e) { job.ultimo_erro = e.message; job.etapa = "falhou"; }
  job.rodando = false; job.fim = agora();
}

async function resolverLote(pool, tipo, escolhidos, manter) {
  const lote = Date.now();
  job = { rodando: true, tipo, etapa: "resolvendo", alvo: escolhidos.length, feitas: 0, arquivadas: 0,
          saiu_do_site: 0, publicadas: 0, pulados: 0, erros: 0, ultimo_erro: null, lote,
          inicio: agora(), fim: null };
  for (const g of escolhidos) {
    try {
      const r = await resolverGrupo(pool, g, manter[g.chave], lote);
      if (r.pulado) job.pulados++;
      else { job.arquivadas += r.arquivadas; job.saiu_do_site += r.saiu_do_site; if (r.publicada) job.publicadas++; }
    } catch (e) { job.erros++; job.ultimo_erro = `${g.chave}: ${e.message}`; }
    job.feitas++;
  }
  cache = { em: 0, tipo: null, grupos: null };
  job.rodando = false; job.fim = agora(); job.etapa = "concluído";
  console.log(`🧹 Duplicatas (${tipo}): ${job.arquivadas} arquivadas em ${job.feitas} grupos, lote ${lote}`);
}

async function desfazer(pool, lote) {
  const c = await colunas(pool);
  const r = await pool.query(`SELECT * FROM dup_log WHERE lote=$1 AND desfeito_em IS NULL`, [lote]);
  let n = 0;
  for (const x of r.rows) {
    if (x.papel === "arquivada") {
      await pool.query(`UPDATE artworks SET status=$2, dup_de=NULL WHERE id=$1 AND status='arquivada'`, [x.obra_id, x.status_antes]);
    } else {
      await pool.query(`UPDATE artworks SET status=$2, ala_id=$3${c.artworks.has("curado") ? ", curado=$4" : ""} WHERE id=$1`,
        c.artworks.has("curado") ? [x.obra_id, x.status_antes, x.ala_antes, x.curado_antes]
                                 : [x.obra_id, x.status_antes, x.ala_antes]);
    }
    n++;
  }
  await pool.query(`UPDATE dup_log SET desfeito_em=$2 WHERE lote=$1`, [lote, agora()]);
  cache = { em: 0, tipo: null, grupos: null };
  return n;
}

// ─── Montagem ────────────────────────────────────────────────────────────────
function montarDuplicatas(app, pool) {
  pool.query(`
    CREATE TABLE IF NOT EXISTS dup_log (
      lote BIGINT, chave TEXT, obra_id TEXT, manter_id TEXT, papel TEXT,
      status_antes TEXT, ala_antes TEXT, curado_antes BOOLEAN, em BIGINT, desfeito_em BIGINT);
    CREATE INDEX IF NOT EXISTS idx_dup_log_lote ON dup_log(lote);
    CREATE TABLE IF NOT EXISTS dup_ignorados (chave TEXT PRIMARY KEY, em BIGINT);
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS dup_de TEXT;
  `).then(() => console.log("🧹 Duplicatas — tabelas prontas"))
    .catch(e => console.log("🧹 Duplicatas — migração:", e.message));

  app.get("/api/duplicatas/grupos", async (req, res) => {
    const tipo = req.query.tipo === "provaveis" ? "provaveis" : "fortes";
    const offset = Math.max(0, parseInt(req.query.offset || "0", 10) || 0);
    try {
      const gs = await grupos(pool, tipo);
      const resumo = {
        grupos: gs.length,
        copias_extras: gs.reduce((s, g) => s + g.n - 1, 0),
        repetidas_no_site: gs.reduce((s, g) => s + Math.max(0, g.visiveis - 1), 0),
        sem_medida: gs.reduce((s, g) => s + g.obras.filter(o => !o.medida && o.img).length, 0),
      };
      res.json({ tipo, resumo, job, por_pagina: POR_PAGINA, grupos: gs.slice(offset, offset + POR_PAGINA) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/duplicatas/status", (req, res) => res.json({ job }));

  app.post("/api/duplicatas/medir", (req, res) => {
    if (job.rodando) return res.json({ ok: false, msg: "já há um trabalho em andamento", job });
    medirPendentes(pool);
    res.json({ ok: true, msg: "medição iniciada" });
  });

  app.post("/api/duplicatas/resolver", async (req, res) => {
    if (job.rodando) return res.json({ ok: false, msg: "já há um trabalho em andamento", job });
    const tipo = req.body?.tipo === "provaveis" ? "provaveis" : "fortes";
    const manter = (req.body?.manter && typeof req.body.manter === "object") ? req.body.manter : {};
    try {
      const gs = await grupos(pool, tipo);
      let escolhidos;
      if (req.body?.todas) {
        if (tipo !== "fortes") return res.status(400).json({ error: "prováveis só se resolvem grupo a grupo" });
        escolhidos = gs;
      } else {
        const chaves = new Set(Array.isArray(req.body?.chaves) ? req.body.chaves : []);
        escolhidos = gs.filter(g => chaves.has(g.chave));
      }
      if (!escolhidos.length) return res.status(400).json({ error: "nenhum grupo escolhido" });
      resolverLote(pool, tipo, escolhidos, manter); // segundo plano
      res.json({ ok: true, msg: `resolvendo ${escolhidos.length} grupo(s)` });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/duplicatas/ignorar", async (req, res) => {
    const chave = String(req.body?.chave || "");
    if (!chave) return res.status(400).json({ error: "chave obrigatória" });
    try {
      await pool.query(`INSERT INTO dup_ignorados (chave, em) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [chave, agora()]);
      cache = { em: 0, tipo: null, grupos: null };
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/duplicatas/lotes", async (req, res) => {
    try {
      const r = await pool.query(`
        SELECT lote, MIN(em) AS em, COUNT(DISTINCT chave)::int AS grupos,
               COUNT(*) FILTER (WHERE papel='arquivada')::int AS arquivadas,
               MAX(desfeito_em) AS desfeito_em
          FROM dup_log GROUP BY lote ORDER BY lote DESC LIMIT 20`);
      res.json({ lotes: r.rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/duplicatas/desfazer", async (req, res) => {
    const lote = parseInt(req.body?.lote, 10);
    if (!lote) return res.status(400).json({ error: "lote obrigatório" });
    if (job.rodando) return res.json({ ok: false, msg: "espere o trabalho em andamento terminar" });
    try { res.json({ ok: true, restauradas: await desfazer(pool, lote) }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/duplicatas", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.send(PAGINA());
  });
  console.log("🧹 Duplicatas montado — /duplicatas");
}

// ─── Página ──────────────────────────────────────────────────────────────────
// (JavaScript só com concatenação de strings, sem template literals)
function PAGINA() {
  return `<!DOCTYPE html>
<html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Duplicatas — Germanus.Art</title>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;600&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
body{margin:0;background:#0b0b0b;color:#e6e1d6;font-family:-apple-system,"Segoe UI",sans-serif;font-size:14px}
header{padding:16px 14px 10px;border-bottom:1px solid #222}
h1{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:26px;margin:0 0 4px}
.sub{color:#8a8478;font-size:12px;line-height:1.45}
.barra{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
button{background:#161616;color:#e6e1d6;border:1px solid #333;border-radius:6px;padding:8px 11px;font-size:13px;cursor:pointer;font-family:inherit}
button.ativo{border-color:#c9a96e;color:#c9a96e}
button.ouro{background:#c9a96e;color:#111;border-color:#c9a96e;font-weight:600}
button:disabled{opacity:.4;cursor:default}
#prog{color:#c9a96e;font-size:12px;margin-top:8px;min-height:16px}
main{padding:12px 14px 60px}
.grupo{background:#111;border:1px solid #222;border-radius:8px;padding:10px;margin-bottom:12px}
.gtop{display:flex;justify-content:space-between;gap:8px;align-items:flex-start;flex-wrap:wrap;margin-bottom:8px}
.gtit{font-family:"Cormorant Garamond",serif;font-size:18px;line-height:1.2}
.copias{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.cp{border:2px solid #222;border-radius:6px;overflow:hidden;cursor:pointer;background:#0d0d0d;opacity:.55}
.cp.fica{border-color:#c9a96e;opacity:1}
.cp .im{aspect-ratio:1/1;background:#000;display:flex;align-items:center;justify-content:center}
.cp img{max-width:100%;max-height:100%;object-fit:contain}
.cp .tx{padding:6px 7px;font-size:11.5px;line-height:1.4;color:#b9b2a3}
.cp .pp{font-weight:600;font-size:11px;letter-spacing:.5px;text-transform:uppercase}
.cp.fica .pp{color:#c9a96e}
.selo{display:inline-block;font-size:10px;padding:1px 5px;border-radius:8px;border:1px solid #333;margin:2px 2px 0 0}
.of{border-color:#2f6b3a;color:#7fd08f}.si{border-color:#3d5b78;color:#9cc3e6}.ex{border-color:#7a6620;color:#e3c55a}.ma{border-color:#7a2a2a;color:#f08a8a}
.pag{display:flex;gap:8px;justify-content:center;align-items:center;color:#888;margin-top:14px}
table{border-collapse:collapse;width:100%}td,th{padding:7px 8px;border-bottom:1px solid #222;text-align:left;font-size:13px}
</style></head><body>
<header>
  <h1>Duplicatas</h1>
  <div class="sub">Fica uma cópia por pintura: a de exposição; depois a de museu oficial; depois a de melhor imagem.
  Toque noutra cópia para trocar a escolha. As outras vão para o arquivo (nada é apagado; cada lote se desfaz).</div>
  <div class="barra">
    <button data-tipo="fortes" class="ativo">Fortes</button>
    <button data-tipo="provaveis">Prováveis</button>
    <button data-tipo="lotes">Lotes</button>
  </div>
  <div class="barra" id="acoes">
    <button id="btMedir">Medir imagens sem medida <b id="nSem">0</b></button>
    <button class="ouro" id="btTodas">Resolver todas as fortes <b id="nGr">0</b></button>
  </div>
  <div id="resumo" class="sub" style="margin-top:8px"></div>
  <div id="prog"></div>
</header>
<main id="main"></main>
<script>
var est={tipo:'fortes',offset:0,manter:{},grupos:{}};
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
function fmt(n){ return Number(n||0).toLocaleString('pt-BR'); }
function api(u,b){ var o=b?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}:{};
  return fetch(u,o).then(function(r){ return r.json().then(function(j){ if(!r.ok) throw new Error(j.error||('HTTP '+r.status)); return j; }); }); }
function mostrarJob(j){
  if(!j||!j.inicio){ $('prog').textContent=''; return; }
  var t=(j.rodando?'⏳ ':'')+j.etapa+' · '+fmt(j.feitas)+' de '+fmt(j.alvo);
  if(j.lote&&j.etapa!=='medindo imagens'&&j.etapa!=='medição concluída') t+=' · '+fmt(j.arquivadas)+' arquivadas ('+fmt(j.saiu_do_site)+' saíram do site, '+fmt(j.publicadas)+' cópias melhores publicadas)'+(j.pulados?' · '+j.pulados+' grupos pulados':'');
  if(j.erros) t+=' · '+j.erros+' erros: '+esc(j.ultimo_erro);
  $('prog').innerHTML=t; $('btMedir').disabled=$('btTodas').disabled=j.rodando;
}
function acompanhar(){ api('/api/duplicatas/status').then(function(d){ mostrarJob(d.job); if(d.job.rodando) setTimeout(acompanhar,2500); else carregar(); }); }
function copia(g,o){
  var fica=(est.manter[g.chave]||g.sugerida)===o.id;
  var s='';
  if(o.oficial) s+='<span class="selo of">museu oficial</span>';
  if(o.visivel) s+='<span class="selo si">no site</span>';
  if(o.em_expo) s+='<span class="selo ex">exposição</span>';
  if(!o.imagem_ok) s+='<span class="selo ma">imagem com falha</span>';
  var res=o.lado?(o.w+' × '+o.h+' px'):(o.medida?'medida falhou':'não medida');
  return '<div class="cp'+(fica?' fica':'')+'" data-g="'+esc(g.chave)+'" data-o="'+esc(o.id)+'">'
    +'<div class="im">'+(o.img?'<img loading="lazy" src="'+esc(o.img)+'" alt="">':'')+'</div>'
    +'<div class="tx"><div class="pp">'+(fica?'fica':'arquivar')+'</div>'+esc(o.fonte_nome)+'<br>'+esc(res)+(o.ala?'<br>ala: '+esc(o.ala):'')+'<br>'+s+'</div></div>';
}
function desenhar(d){
  var r=d.resumo; $('nSem').textContent=fmt(r.sem_medida); $('nGr').textContent=fmt(r.grupos);
  $('btTodas').style.display=est.tipo==='fortes'?'':'none';
  $('resumo').textContent=fmt(r.grupos)+' grupos · '+fmt(r.copias_extras)+' cópias extras · '+fmt(r.repetidas_no_site)+' repetidas no site'
    +(est.tipo==='provaveis'?' · mesmo artista e título, anos diferentes: decida grupo a grupo':'');
  mostrarJob(d.job);
  if(!d.grupos.length){ $('main').innerHTML='<div class="sub" style="padding:30px 0;text-align:center">Nenhuma duplicata aqui.</div>'; return; }
  var h='';
  d.grupos.forEach(function(g){
    est.grupos[g.chave]=g; var o0=g.obras[0];
    h+='<div class="grupo"><div class="gtop"><div><div class="gtit">'+esc(o0.titulo)+'</div><div class="sub">'+esc(o0.artista)+' · '+g.n+' cópias'+(g.visiveis>1?' · '+g.visiveis+' no site':'')+'</div></div><div>'
      +(est.tipo==='provaveis'?'<button data-ign="'+esc(g.chave)+'">Obras diferentes</button> <button class="ouro" data-res="'+esc(g.chave)+'">Mesma obra: resolver</button>':'<button data-res="'+esc(g.chave)+'">Resolver este</button>')
      +'</div></div>'+(g.alerta?'<div class="sub" style="color:#e3c55a;margin:-2px 0 8px">⚠ '+esc(g.alerta)+'</div>':'')+'<div class="copias">'+g.obras.map(function(o){ return copia(g,o); }).join('')+'</div></div>';
  });
  var pg=Math.floor(est.offset/d.por_pagina)+1, tot=Math.max(1,Math.ceil(r.grupos/d.por_pagina));
  h+='<div class="pag"><button id="ant"'+(est.offset?'':' disabled')+'>← Anterior</button><span>'+pg+' / '+tot+'</span><button id="prox"'+(pg<tot?'':' disabled')+'>Próxima →</button></div>';
  $('main').innerHTML=h;
  $('ant').onclick=function(){ est.offset=Math.max(0,est.offset-d.por_pagina); carregar(); scrollTo(0,0); };
  $('prox').onclick=function(){ est.offset+=d.por_pagina; carregar(); scrollTo(0,0); };
}
function lotes(){
  $('acoes').style.display='none'; $('resumo').textContent='';
  api('/api/duplicatas/lotes').then(function(d){
    if(!d.lotes.length){ $('main').innerHTML='<div class="sub">Nenhum lote ainda.</div>'; return; }
    $('main').innerHTML='<table><tr><th>Quando</th><th>Grupos</th><th>Arquivadas</th><th></th></tr>'+d.lotes.map(function(l){
      return '<tr><td>'+new Date(Number(l.lote)).toLocaleString('pt-BR')+'</td><td>'+fmt(l.grupos)+'</td><td>'+fmt(l.arquivadas)+'</td><td>'
        +(l.desfeito_em?'<span class="sub">desfeito</span>':'<button data-desf="'+l.lote+'">Desfazer</button>')+'</td></tr>'; }).join('')+'</table>';
  }).catch(function(e){ $('main').innerHTML='<div class="sub">'+esc(e.message)+'</div>'; });
}
function carregar(){
  if(est.tipo==='lotes') return lotes();
  $('acoes').style.display='flex';
  api('/api/duplicatas/grupos?tipo='+est.tipo+'&offset='+est.offset).then(desenhar).catch(function(e){ $('main').innerHTML='<div class="sub">'+esc(e.message)+'</div>'; });
}
function resolver(corpo){ corpo.tipo=est.tipo; corpo.manter=est.manter;
  api('/api/duplicatas/resolver',corpo).then(function(r){ $('prog').textContent=r.msg; setTimeout(acompanhar,800); }).catch(function(e){ alert(e.message); }); }
document.addEventListener('click',function(e){
  var t=e.target, d=t.dataset||{};
  if(d.tipo){ document.querySelectorAll('[data-tipo]').forEach(function(b){ b.classList.remove('ativo'); }); t.classList.add('ativo'); est.tipo=d.tipo; est.offset=0; carregar(); return; }
  if(d.res){ resolver({chaves:[d.res]}); return; }
  if(d.ign){ api('/api/duplicatas/ignorar',{chave:d.ign}).then(carregar).catch(function(x){ alert(x.message); }); return; }
  if(d.desf){ if(!confirm('Desfazer este lote? As cópias arquivadas voltam ao estado anterior.')) return;
    api('/api/duplicatas/desfazer',{lote:Number(d.desf)}).then(function(r){ alert(fmt(r.restauradas)+' obra(s) restaurada(s).'); lotes(); }).catch(function(x){ alert(x.message); }); return; }
  var cp=t.closest&&t.closest('.cp'); if(cp){ est.manter[cp.dataset.g]=cp.dataset.o;
    var g=est.grupos[cp.dataset.g]; cp.parentNode.innerHTML=g.obras.map(function(o){ return copia(g,o); }).join(''); }
});
$('btMedir').onclick=function(){ api('/api/duplicatas/medir',{}).then(function(r){ $('prog').textContent=r.msg; setTimeout(acompanhar,800); }).catch(function(e){ alert(e.message); }); };
$('btTodas').onclick=function(){
  if(!confirm('Resolver TODOS os '+$('nGr').textContent+' grupos de duplicatas fortes?\\n\\nFica uma cópia por pintura (exposição → museu oficial → melhor imagem, ou a que você escolheu). As outras vão para o arquivo. Dá para desfazer em Lotes.')) return;
  resolver({todas:true}); };
acompanhar();
</script></body></html>`;
}

module.exports = { montarDuplicatas, escolher, enriquecer };
