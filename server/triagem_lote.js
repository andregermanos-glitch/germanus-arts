// server/triagem_lote.js — Re-verificação em lote das obras 🟡 (verificar)
// ─────────────────────────────────────────────────────────────────────────────
// Por que existe: muitas obras ficaram 🟡 só porque a primeira triagem não achou
// a data de morte do artista (ex.: Berthe Morisot). Os motivos mais comuns:
//   • o nome veio com nacionalidade e datas grudadas
//     ("Berthe Morisot French, 1841–1895", "Berthe Morisot (French, 1841–1895)");
//   • o nome veio invertido ("Morisot, Berthe");
//   • o Wikidata não respondeu naquela hora (tempo esgotado conta como "não achei").
//
// O que faz, para cada obra 🟡 (as 🔴 não são tocadas):
//   1. Lê as datas de vida que o PRÓPRIO MUSEU gravou junto do nome do artista
//      ("1841–1895"). Se houver, a morte vem daí.
//   2. Senão, procura o artista no Wikidata com o nome limpo (e invertido, se
//      vier "Sobrenome, Nome"), por rótulo exato e, na falta, pela busca do
//      Wikidata — aceitando só uma pessoa cujo nome confira e que seja pintora/
//      artista ou cuja vida seja compatível com o ano da obra.
//   3. Aplica a régua do site (Lei 9.610/98, art. 41): domínio público quando a
//      morte foi há MAIS de 70 anos (em 2026: morte até 1955).
//      Sem data de morte, vale a régua antiga: obra anterior a 1875 → 🟢.
//   4. 🟢 → publica (se pedido) · 🔴 → marca risco, NÃO publica ·
//      continua sem resposta → fica 🟡, com o motivo anotado.
//   Grava o motivo em triagem_motivo (ex.: "morte 1895 · datas do museu").
//   Não altera título, artista nem data das obras.
//
// Rotas (todas pedem senha: FICHAS_SENHA, NOTICIAS_SENHA ou CONSULTA_SENHA,
// no cabeçalho x-senha):
//   POST /api/triagem/lote/iniciar  { simular: true|false }
//   GET  /api/triagem/lote/status   → progresso, contagens e resultados
//
// COMO LIGAR — no server.js, junto dos outros require:
//     require("./triagem_lote").montarTriagemLote(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const UA = "GermanusArt/1.0 (https://germanus.art; contato@germanus.art)";
const ANO_ATUAL = new Date().getFullYear();
const REGUA_PD = 70;          // morte há MAIS de 70 anos → domínio público (igual ao enriquecedor)
const ANTIGA_SEGURA = 1875;   // sem data de morte: obra anterior a isso → 🟢
const PROFISSOES_ARTE = new Set([
  "Q1028181", // pintor(a)
  "Q483501",  // artista
  "Q1281618", // escultor(a)
  "Q42973",   // arquiteto(a)
  "Q329439",  // gravador(a)
  "Q15296811",// desenhista
  "Q10862983",// gravurista
  "Q33231",   // fotógrafo(a)
  "Q3391743", // artista visual
  "Q644687",  // ilustrador(a)
]);

let est = { rodando: false, simular: true, alvo: 0, feitas: 0,
            verde: 0, vermelho: 0, amarelo: 0, publicadas: 0,
            inicio: null, fim: null, erro: null, resultados: [] };

// ─── Nome e datas ────────────────────────────────────────────────────────────
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const norm = (s) => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Datas de vida gravadas pelo museu junto do nome: "1841–1895", "(1841 - 1895)".
// Aceita só pares plausíveis (vida de 15 a 110 anos). Devolve o ano de morte.
function morteNoNome(artistaBruto) {
  const s = String(artistaBruto || "").replace(/<[^>]+>/g, " ");
  const re = /\b(1[2-9]\d{2}|20[0-2]\d)\s*[-–—]\s*(1[2-9]\d{2}|20[0-2]\d)\b/g;
  let m, melhor = null;
  while ((m = re.exec(s))) {
    const n = parseInt(m[1], 10), d = parseInt(m[2], 10);
    if (d - n >= 15 && d - n <= 110) { melhor = d; break; }
  }
  if (melhor) return melhor;
  const d = s.match(/\b(?:died|d\.|morto em|morreu em|†)\s*(1[2-9]\d{2}|20[0-2]\d)\b/i);
  return d ? parseInt(d[1], 10) : null;
}

// Nome limpo para busca: 1ª linha, sem parênteses, sem nacionalidade/datas no fim.
function nomesParaBusca(artistaBruto) {
  let s = String(artistaBruto || "").replace(/<[^>]+>/g, " ").split(/\r?\n/)[0];
  s = s.replace(/\([^)]*\)/g, " ");                         // (French, 1841–1895)
  s = s.replace(/\b(1[2-9]\d{2}|20[0-2]\d)\b.*$/, " ");      // tudo a partir de um ano
  s = s.replace(/\s{2,}/g, " ").trim().replace(/[,;:\-–—\s]+$/, "").trim();
  if (!s || /^(desconhecido|unknown|anonymous|anônimo|anonimo)\b/i.test(s)) return [];
  // atribuições: não usamos a morte do mestre para obra de oficina/seguidor
  if (/\b(attributed to|circle of|workshop of|studio of|follower of|followers of|manner of|school of|after|copy after|atribuído a|oficina de|seguidor de|escola de|à maneira de)\b/i.test(s)) return [];
  const nomes = [];
  // "Berthe Morisot French" → tira gentílico solto no fim ("French", "Dutch, Flemish"…)
  const semGentilico = s.replace(/[, ]+(american|french|dutch|flemish|german|italian|spanish|british|english|scottish|irish|belgian|swiss|austrian|russian|swedish|norwegian|danish|finnish|polish|czech|hungarian|portuguese|brazilian|mexican|canadian|japanese|chinese|greek|netherlandish|bohemian)(\s*,\s*(born|active|died)\b.*)?$/i, "").trim();
  const base = semGentilico.replace(/[,;]+$/, "").trim();
  if (/^(american|french|dutch|flemish|german|italian|spanish|british|english|netherlandish|chinese|japanese)$/i.test(base)) return [];
  const partes = base.split(",").map((x) => x.trim()).filter(Boolean);
  if (partes.length === 2 && !/\d/.test(base) && partes[1].split(/\s+/).length <= 3) {
    nomes.push(`${partes[1]} ${partes[0]}`);                 // "Morisot, Berthe" → "Berthe Morisot"
    nomes.push(base.replace(/,/g, ""));
  } else {
    nomes.push(partes[0] || base);
  }
  const GENT = /^(american|french|dutch|flemish|german|italian|spanish|british|english|netherlandish|chinese|japanese)$/i;
  return [...new Set(nomes.filter((n) => n && n.length >= 3 && !GENT.test(n)))];
}

const anoDaObra = (date) => {
  const m = String(date || "").match(/\b(1[0-9]{3}|20[0-2][0-9])\b/);
  return m ? parseInt(m[1], 10) : null;
};

// ─── Wikidata ────────────────────────────────────────────────────────────────
async function pegarJson(url) {
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
      if (r.status === 429 || r.status >= 500) { await esperar(3000 * (t + 1)); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await esperar(2000 * (t + 1)); }
  }
  throw new Error("Wikidata sem resposta");
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const anoDe = (claim) => {
  const v = claim?.mainsnak?.datavalue?.value?.time;
  const m = v && v.match(/^[+-](\d{4})/);
  return m ? parseInt(m[1], 10) : null;
};

const cacheArtista = new Map();
// Procura uma pessoa pelo nome; devolve { morte, nascimento, qid } ou null.
async function pessoaNoWikidata(nome, anoObra) {
  const chave = norm(nome) + "|" + (anoObra || "");
  if (cacheArtista.has(chave)) return cacheArtista.get(chave);
  const api = "https://www.wikidata.org/w/api.php";
  const busca = await pegarJson(`${api}?action=wbsearchentities&format=json&language=en&uselang=en&type=item&limit=7&search=${encodeURIComponent(nome)}`);
  const ids = (busca?.search || [])
    .filter((x) => norm(x.label) === norm(nome) || (x.aliases || []).some((a) => norm(a) === norm(nome)) ||
                   norm(x.match?.text) === norm(nome))
    .map((x) => x.id);
  let achou = null;
  if (ids.length) {
    const ent = await pegarJson(`${api}?action=wbgetentities&format=json&props=claims&ids=${ids.join("|")}`);
    const candidatos = [];
    for (const id of ids) {
      const c = ent?.entities?.[id]?.claims || {};
      const humano = (c.P31 || []).some((x) => x.mainsnak?.datavalue?.value?.id === "Q5");
      if (!humano) continue;
      const morte = anoDe((c.P570 || [])[0]);
      const nasc = anoDe((c.P569 || [])[0]);
      const arte = (c.P106 || []).some((x) => PROFISSOES_ARTE.has(x.mainsnak?.datavalue?.value?.id));
      const compativel = anoObra && nasc ? (anoObra >= nasc + 8 && (!morte || anoObra <= morte + 1)) : false;
      if (arte || compativel) candidatos.push({ qid: id, morte, nasc, arte, compativel });
    }
    // Ambiguidade (duas pessoas artistas com o mesmo nome e mortes diferentes): não decide.
    const comMorte = candidatos.filter((x) => x.morte);
    const mortes = new Set(comMorte.map((x) => x.morte));
    if (candidatos.length === 1) achou = candidatos[0];
    else if (candidatos.length > 1) {
      const compat = candidatos.filter((x) => x.compativel);
      if (compat.length === 1) achou = compat[0];
      else if (mortes.size === 1 && comMorte.length) achou = comMorte[0];
    }
  }
  cacheArtista.set(chave, achou);
  await esperar(400); // ritmo educado com o Wikidata
  return achou;
}

// ─── Classificação de UMA obra ───────────────────────────────────────────────
async function classificar(o) {
  const anoObra = anoDaObra(o.date);
  let morte = morteNoNome(o.artist), fonte = morte ? "datas do museu" : null, qid = null;
  if (!morte) {
    for (const nome of nomesParaBusca(o.artist)) {
      const p = await pessoaNoWikidata(nome, anoObra);
      if (p?.morte) { morte = p.morte; fonte = "Wikidata " + p.qid; qid = p.qid; break; }
      if (p && !p.morte) { // pessoa achada, sem data de morte (provavelmente viva ou sem registro)
        return { faixa: "amarelo", motivo: `artista achado (Wikidata ${p.qid}) sem data de morte` };
      }
    }
  }
  if (morte) {
    const verde = (ANO_ATUAL - morte) > REGUA_PD;
    return { faixa: verde ? "verde" : "vermelho", morte, qid,
             motivo: `morte ${morte} · ${fonte}${verde ? "" : ` · domínio público só em ${morte + REGUA_PD + 1}`}` };
  }
  if (anoObra && anoObra < ANTIGA_SEGURA) return { faixa: "verde", motivo: `obra de ${anoObra} (anterior a ${ANTIGA_SEGURA})` };
  if (!nomesParaBusca(o.artist).length) return { faixa: "amarelo", motivo: "autoria anônima, atribuída ou de oficina" };
  return { faixa: "amarelo", motivo: "data de morte não encontrada" };
}

// ─── Loop em segundo plano ───────────────────────────────────────────────────
async function rodar(pool, simular) {
  est = { rodando: true, simular, alvo: 0, feitas: 0, verde: 0, vermelho: 0, amarelo: 0, publicadas: 0,
          inicio: new Date().toISOString(), fim: null, erro: null, resultados: [] };
  try {
    const lista = (await pool.query(
      `SELECT id, title, artist, date, museum, COALESCE(status,'publicada') AS status
         FROM artworks WHERE triagem = 'amarelo' ORDER BY artist, id`)).rows;
    est.alvo = lista.length;
    for (const o of lista) {
      if (!est.rodando) break;
      let r;
      try { r = await classificar(o); }
      catch (e) { r = { faixa: "amarelo", motivo: "Wikidata sem resposta — tentar de novo depois" }; }
      est[r.faixa]++;
      let publicou = false;
      if (!simular) {
        if (r.faixa === "verde") {
          const u = await pool.query(
            `UPDATE artworks SET triagem='verde', triagem_motivo=$2,
                    status = CASE WHEN COALESCE(status,'publicada')='rascunho' THEN 'publicada' ELSE status END
              WHERE id=$1 AND triagem='amarelo' RETURNING status`, [o.id, r.motivo]);
          publicou = u.rows[0]?.status === "publicada" && o.status !== "publicada";
        } else {
          await pool.query(`UPDATE artworks SET triagem=$2, triagem_motivo=$3 WHERE id=$1 AND triagem='amarelo'`,
                           [o.id, r.faixa, r.motivo]);
        }
        if (publicou) est.publicadas++;
      }
      est.resultados.push({ id: o.id, titulo: o.title, artista: String(o.artist || "").split("\n")[0].slice(0, 80),
                            data: o.date, faixa: r.faixa, motivo: r.motivo, publicou });
      est.feitas++;
    }
  } catch (e) { est.erro = e.message; }
  est.rodando = false; est.fim = new Date().toISOString();
  console.log(`⚖️  Re-verificação 🟡 ${est.simular ? "(simulação) " : ""}— ${est.feitas} obras: 🟢${est.verde} 🔴${est.vermelho} 🟡${est.amarelo} · publicadas ${est.publicadas}`);
}

function senhaOk(req, res) {
  const s = (process.env.FICHAS_SENHA || process.env.NOTICIAS_SENHA || process.env.CONSULTA_SENHA || "").trim();
  if (!s) { res.status(503).json({ error: "Crie FICHAS_SENHA (ou CONSULTA_SENHA) no Railway para usar o lote." }); return false; }
  if (String(req.get("x-senha") || "").trim() !== s) { res.status(401).json({ error: "senha inválida" }); return false; }
  return true;
}

function montarTriagemLote(app, pool) {
  pool.query(`ALTER TABLE artworks ADD COLUMN IF NOT EXISTS triagem_motivo TEXT`).catch(() => {});

  app.post("/api/triagem/lote/iniciar", (req, res) => {
    if (!senhaOk(req, res)) return;
    if (est.rodando) return res.json({ ok: false, mensagem: "Já está rodando", est: { ...est, resultados: undefined } });
    const simular = req.body?.simular !== false;
    rodar(pool, simular).catch((e) => { est.rodando = false; est.erro = e.message; });
    res.json({ ok: true, simular });
  });

  app.post("/api/triagem/lote/parar", (req, res) => {
    if (!senhaOk(req, res)) return;
    est.rodando = false; res.json({ ok: true });
  });

  app.get("/api/triagem/lote/status", (req, res) => {
    if (!senhaOk(req, res)) return;
    const resultados = req.query.todos === "1" ? est.resultados : est.resultados.slice(-300);
    res.json({ ...est, resultados });
  });

  console.log("⚖️  Re-verificação em lote 🟡 — /api/triagem/lote");
}

module.exports = { montarTriagemLote, classificar, morteNoNome, nomesParaBusca };
