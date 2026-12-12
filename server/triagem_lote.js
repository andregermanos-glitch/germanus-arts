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
//   Também usa a proposta do agente de fichas (dados rebuscados na fonte) e,
//   quando a obra tem QID no Wikidata, o autor e a data registrados na própria obra.
//   3. Aplica a régua do site (Lei 9.610/98, art. 41): domínio público quando a
//      morte foi há MAIS de 70 anos (em 2026: morte até 1955).
//      Sem data de morte, vale a régua antiga: obra anterior a 1875 → 🟢.
//   4. Sugestão: 🟢 (publicar) · 🔴 (risco, NÃO publica) · 🟡 (sem resposta).
//   Grava o motivo em triagem_motivo (ex.: "morte 1895 · datas do museu").
//   Não altera título, artista nem data das obras.
//
// Duas etapas:
//   ANALISAR — classifica cada 🟡 e grava só a SUGESTÃO (triagem_lote) e o motivo.
//              Não muda nada no site. Continua de onde parou se o servidor reiniciar.
//   APLICAR  — instantâneo: 🟢 sugeridas → publicadas · 🔴 sugeridas → risco.
//
// Rotas (todas pedem senha: FICHAS_SENHA, NOTICIAS_SENHA ou CONSULTA_SENHA,
// no cabeçalho x-senha):
//   POST /api/triagem/lote/analisar   { refazer: true } para recomeçar do zero
//   POST /api/triagem/lote/parar
//   POST /api/triagem/lote/aplicar
//   GET  /api/triagem/lote/status      → progresso + contagens do banco
//   GET  /api/triagem/lote/sugestoes?faixa=verde|vermelho|amarelo&offset=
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

// Escopo: as 🟡 e as obras que nunca passaram pela triagem (vazio). As 🔴 não são tocadas.
// Arquivadas nunca entram: arquivou, sai das listas, das contagens e das análises de vez.
const PILHA = `COALESCE(triagem,'') IN ('','amarelo') AND COALESCE(status,'publicada') <> 'arquivada'`;

let est = { rodando: false, modo: null, alvo: 0, feitas: 0,
            verde: 0, vermelho: 0, amarelo: 0,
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

// Candidatos do Wikidata por NOME (cache por nome: o mesmo artista com obras de
// anos diferentes só é consultado uma vez). A escolha por ano é feita depois.
const cacheNome = new Map();
async function candidatosNoWikidata(nome) {
  const chave = norm(nome);
  if (cacheNome.has(chave)) return cacheNome.get(chave);
  const api = "https://www.wikidata.org/w/api.php";
  const busca = await pegarJson(`${api}?action=wbsearchentities&format=json&language=en&uselang=en&type=item&limit=7&search=${encodeURIComponent(nome)}`);
  const ids = (busca?.search || [])
    .filter((x) => norm(x.label) === chave || (x.aliases || []).some((a) => norm(a) === chave) ||
                   norm(x.match?.text) === chave)
    .map((x) => x.id);
  const lista = [];
  if (ids.length) {
    const ent = await pegarJson(`${api}?action=wbgetentities&format=json&props=claims&ids=${ids.join("|")}`);
    for (const id of ids) {
      const c = ent?.entities?.[id]?.claims || {};
      if (!(c.P31 || []).some((x) => x.mainsnak?.datavalue?.value?.id === "Q5")) continue;
      lista.push({ qid: id, morte: anoDe((c.P570 || [])[0]), nasc: anoDe((c.P569 || [])[0]),
                   arte: (c.P106 || []).some((x) => PROFISSOES_ARTE.has(x.mainsnak?.datavalue?.value?.id)) });
    }
  }
  if (cacheNome.size > 20000) cacheNome.clear();
  cacheNome.set(chave, lista);
  await esperar(400); // ritmo educado com o Wikidata
  return lista;
}

// Escolhe a pessoa entre os candidatos; devolve { morte, nasc, qid } ou null.
async function pessoaNoWikidata(nome, anoObra) {
  const candidatos = (await candidatosNoWikidata(nome)).map((x) => ({
    ...x, compativel: anoObra && x.nasc ? (anoObra >= x.nasc + 8 && (!x.morte || anoObra <= x.morte + 1)) : false,
  })).filter((x) => x.arte || x.compativel);
  // Ambiguidade (duas pessoas artistas com o mesmo nome e mortes diferentes): não decide.
  const comMorte = candidatos.filter((x) => x.morte);
  const mortes = new Set(comMorte.map((x) => x.morte));
  if (candidatos.length === 1) return candidatos[0];
  if (candidatos.length > 1) {
    const compat = candidatos.filter((x) => x.compativel);
    if (compat.length === 1) return compat[0];
    if (mortes.size === 1 && comMorte.length) return comMorte[0];
  }
  return null;
}

// A PRÓPRIA OBRA no Wikidata (quando o agente de fichas achou o QID dela pelo nº
// de inventário): autor(es) (P170) e data de criação (P571). É a via mais segura,
// porque não depende de casar o nome do artista.
const cacheObra = new Map();
async function obraNoWikidata(qid) {
  if (!/^Q\d+$/.test(qid || "")) return null;
  if (cacheObra.has(qid)) return cacheObra.get(qid);
  const api = "https://www.wikidata.org/w/api.php";
  const ent = await pegarJson(`${api}?action=wbgetentities&format=json&props=claims&ids=${qid}`);
  const c = ent?.entities?.[qid]?.claims || {};
  const autores = (c.P170 || []).map((x) => x.mainsnak?.datavalue?.value?.id).filter(Boolean);
  const anonimo = autores.some((a) => ["Q4233718", "Q3570070"].includes(a));
  let morte = null, autorQid = null;
  if (autores.length === 1 && !anonimo) {
    const ea = await pegarJson(`${api}?action=wbgetentities&format=json&props=claims&ids=${autores[0]}`);
    morte = anoDe((ea?.entities?.[autores[0]]?.claims?.P570 || [])[0]);
    autorQid = autores[0];
  }
  const r = { morte, autorQid, criacao: anoDe((c.P571 || [])[0]), anonimo, autores: autores.length };
  cacheObra.set(qid, r);
  await esperar(300);
  return r;
}

function regua(morte, fonte) {
  const verde = (ANO_ATUAL - morte) > REGUA_PD;
  return { faixa: verde ? "verde" : "vermelho", morte,
           motivo: `morte ${morte} · ${fonte}${verde ? "" : ` · domínio público só em ${morte + REGUA_PD + 1}`}` };
}

// ─── A ficha do PRÓPRIO MUSEU (Met e Cleveland gravam a morte do artista) ────
// Só autoria direta: "atribuído a", "oficina de", "seguidor de" não usam a morte do mestre.
// Coautoria: vale a morte do último coautor (Lei 9.610/98, art. 42); se faltar uma, não decide.
const ATRIBUIDA = /attributed|workshop|studio|circle|follower|school|manner|after|copy|atribu|oficina|seguidor|escola/i;
const anoNum = (v) => { const m = String(v || "").match(/\b(1[2-9]\d{2}|20[0-2]\d)\b/); return m ? parseInt(m[1], 10) : null; };
async function morteNaFonte(o) {
  const id = String(o.id || "");
  if (o.source === "met" && /^met_\d+$/.test(id)) {
    const j = await pegarJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id.slice(4)}`);
    if (!j || ATRIBUIDA.test(j.artistPrefix || "") || ATRIBUIDA.test(j.artistRole || "")) return null;
    const fins = String(j.artistEndDate || "").split("|").map((x) => x.trim()).filter(Boolean);
    if (!fins.length) return null;
    const anos = fins.map(anoNum);
    if (anos.some((a) => !a)) return null;
    return { morte: Math.max(...anos), fonte: "ficha do Met" };
  }
  if (o.source === "cleveland" && /^cleveland_\d+$/.test(id)) {
    const j = await pegarJson(`https://openaccess-api.clevelandart.org/api/artworks/${id.slice(10)}`);
    const cr = (j?.data?.creators || []).filter((c) => !c.role || /artist|painter/i.test(c.role));
    if (!cr.length || cr.some((c) => ATRIBUIDA.test(`${c.qualifier || ""} ${c.description || ""}`))) return null;
    const anos = cr.map((c) => anoNum(c.death_year));
    if (anos.some((a) => !a)) return null;
    return { morte: Math.max(...anos), fonte: "ficha do Cleveland" };
  }
  return null;
}

// ─── Classificação de UMA obra ───────────────────────────────────────────────
// Usa a ficha ATUAL (título/artista/data já corrigidos) e, quando existir, a
// proposta do agente de fichas (dados rebuscados na fonte, ainda não aceitos).
// Data da obra DEPOIS da morte do artista. Dois casos bem diferentes:
//  • DATA DE INCLUSÃO: em envios em massa (Commons, Europeana) o campo de data
//    costuma trazer o ano do envio ou da foto (ex.: pintura de 1900 "datada" de
//    2017). Se a data é recente (1990+), muito depois da morte, e o título não
//    tem sinais de obra derivada, a obra é liberada pela morte do artista, com
//    o aviso de que a data da ficha deve ser corrigida.
//  • OBRA DERIVADA ou data errada: cópia, paródia, cartão-postal, selo, foto,
//    homenagem, ou data intermediária sem explicação → fica 🟡 para conferir.
const DERIVADA = /\b(parod|where'?s waldo|homage|hommage|homenagem|tribute|copy|copie|kopie|c[oó]pia|after|d'apr[eè]s|naar|nach|reproduc|replica|r[eé]plica|pastiche|postcard|post ?card|postkarte|carte postale|cart[aã]o[- ]postal|ansichtskarte|stamp|briefmarke|selo|timbre|poster|plakat|cartaz|remake|fan ?art|meme|mural|graffit|tattoo|tatuagem|cosplay|photo of|photograph of|fotografia de|screenshot|sticker|t-shirt|camiseta|mug|caneca|digital art|ai[- ]generated)/i;
function conferirData(r, anoObra, titulo) {
  if (!(r.morte && anoObra && anoObra > r.morte + 2 && r.faixa === "verde")) return r;
  if (DERIVADA.test(String(titulo || "")))
    return { faixa: "amarelo",
             motivo: `obra datada de ${anoObra}, depois da morte do artista (${r.morte}), e o título indica obra derivada (cópia, paródia, postal…) — conferir` };
  if (anoObra >= 1990 && anoObra > r.morte + 30)
    return { ...r, motivo: `${r.motivo} · a data da ficha (${anoObra}) parece ser a da inclusão no acervo — corrigir a data` };
  return { faixa: "amarelo",
           motivo: `obra datada de ${anoObra}, depois da morte do artista (${r.morte}): pode ser cópia, obra póstuma ou data errada — conferir` };
}

async function classificar(o) {
  const r = await classificarBase(o);
  const prop = (o.ficha_proposta && typeof o.ficha_proposta === "object") ? o.ficha_proposta : {};
  // a data da fonte (proposta de ficha) tem prioridade quando a da ficha parece ser de inclusão
  const anoFicha = anoDaObra(o.date), anoProp = anoDaObra(prop.date);
  const ano = anoProp && anoFicha && anoFicha >= 1990 && anoProp < anoFicha ? anoProp : (anoFicha || anoProp);
  return conferirData(r, ano, o.title);
}

async function classificarBase(o) {
  const prop = (o.ficha_proposta && typeof o.ficha_proposta === "object") ? o.ficha_proposta : {};
  const artistas = [o.artist, prop.artist].filter((a) => a && String(a).trim());

  // 1. Datas de vida gravadas pelo museu junto do nome do artista
  for (const a of artistas) {
    const m = morteNoNome(a);
    if (m) return regua(m, a === o.artist ? "datas do museu" : "datas da fonte (proposta de ficha)");
  }
  // 2. Obra antiga (régua do site): data da ficha ou, na falta, a da fonte
  const anoFicha = anoDaObra(o.date), anoProp = anoDaObra(prop.date);
  const anoObra = anoFicha || anoProp;
  if (anoObra && anoObra < ANTIGA_SEGURA)
    return { faixa: "verde", motivo: `obra de ${anoObra} (anterior a ${ANTIGA_SEGURA})${anoFicha ? "" : " · data da fonte"}` };
  // 2b. A ficha do próprio museu (Met, Cleveland)
  try {
    const f = await morteNaFonte(o);
    if (f?.morte) return regua(f.morte, f.fonte);
  } catch { /* museu fora do ar: segue para o Wikidata */ }
  // 3. A própria obra no Wikidata
  const qidObra = o.wikidata_id || prop.wikidata;
  if (qidObra) {
    const w = await obraNoWikidata(qidObra);
    if (w?.morte) return regua(w.morte, `autor no Wikidata (obra ${qidObra})`);
    if (w?.criacao && w.criacao < ANTIGA_SEGURA)
      return { faixa: "verde", motivo: `obra de ${w.criacao} no Wikidata (${qidObra})` };
  }
  // 4. O artista pelo nome (ficha atual e, depois, o da fonte)
  const nomes = [...new Set(artistas.flatMap((a) => nomesParaBusca(a)))];
  for (const nome of nomes) {
    const p = await pessoaNoWikidata(nome, anoObra);
    if (p?.morte) return regua(p.morte, "Wikidata " + p.qid);
    if (p && !p.morte) return { faixa: "amarelo", motivo: `artista achado (Wikidata ${p.qid}) sem data de morte` };
  }
  if (!nomes.length) return { faixa: "amarelo", motivo: "autoria anônima, atribuída ou de oficina" };
  return { faixa: "amarelo", motivo: "data de morte não encontrada" };
}

// ─── Análise (em segundo plano) ──────────────────────────────────────────────
// A análise só GRAVA A SUGESTÃO (triagem_lote + triagem_motivo): não muda a faixa
// nem o status, então nada muda no site. Se o servidor reiniciar, basta mandar
// analisar de novo: ela continua de onde parou (só pega 🟡 ainda sem sugestão).
async function analisar(pool, refazer) {
  est = { rodando: true, modo: "análise", alvo: 0, feitas: 0, verde: 0, vermelho: 0, amarelo: 0,
          inicio: new Date().toISOString(), fim: null, erro: null, resultados: [] };
  try {
    if (refazer) await pool.query(`UPDATE artworks SET triagem_lote=NULL WHERE ${PILHA}`);
    const cols = new Set((await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name='artworks'`)).rows.map((x) => x.column_name));
    const extra = ["wikidata_id", "ficha_proposta"].filter((c) => cols.has(c)).join(", ");
    // primeiro as que estão esperando na Entrada (já aceitas numa ala), depois as demais
    const lista = (await pool.query(
      `SELECT id, source, title, artist, date${extra ? ", " + extra : ""} FROM artworks
        WHERE ${PILHA} AND triagem_lote IS NULL
        ORDER BY (COALESCE(status,'publicada')='rascunho' AND ala_id IS NOT NULL AND ala_id<>'entrada') DESC,
                 artist, id`)).rows;
    est.alvo = lista.length;
    for (const o of lista) {
      if (!est.rodando) break;
      let r;
      try { r = await classificar(o); }
      catch (e) { r = { faixa: "amarelo", motivo: "Wikidata sem resposta — analisar de novo depois", falhou: true }; }
      est[r.faixa]++;
      // falha de rede não vira sugestão: a obra volta na próxima análise
      if (!r.falhou) await pool.query(
        `UPDATE artworks SET triagem_lote=$2, triagem_motivo=$3 WHERE id=$1 AND ${PILHA}`,
        [o.id, r.faixa, r.motivo]);
      est.resultados.push({ id: o.id, titulo: o.title, artista: String(o.artist || "").split("\n")[0].slice(0, 80),
                            data: o.date, faixa: r.faixa, motivo: r.motivo });
      if (est.resultados.length > 300) est.resultados.shift();
      est.feitas++;
    }
  } catch (e) { est.erro = e.message; }
  est.rodando = false; est.fim = new Date().toISOString();
  console.log(`⚖️  Análise 🟡 — ${est.feitas} obras: 🟢${est.verde} 🔴${est.vermelho} 🟡${est.amarelo}`);
}

// ─── Aplicação (instantânea) ─────────────────────────────────────────────────
// Aplica as sugestões já analisadas: 🟢 publica, 🔴 vira risco (não publica).
// Só vai ao site quem está pronto para ser visto: ala de verdade (aceita), imagem
// funcionando e o agente sem dizer que não é pintura. As demais 🟢 ficam verdes na
// Entrada e são publicadas quando você aceitar a ala no /agente.
async function aplicar(pool) {
  const alas = Object.keys(require("./agente_alas").ALAS);
  const cols = new Set((await pool.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name='artworks'`)).rows.map((x) => x.column_name));
  const pronta = [
    `ala_id = ANY($1::text[])`, `image_url IS NOT NULL`, `image_url <> ''`,
    cols.has("img_retirada_em") ? `img_retirada_em IS NULL` : null,
    cols.has("falhas_imagem") ? `COALESCE(falhas_imagem,0) = 0` : null,
    cols.has("ala_tipo") ? `COALESCE(ala_tipo,'pintura') = 'pintura'` : null,
  ].filter(Boolean).join(" AND ");
  // e só o que é PINTURA: nada que pareça manuscrito, documento, mapa, foto ou gravura,
  // e com confirmação (a IA viu, a técnica diz pintura, ou a fonte só traz pintura)
  const np = await require("./nao_pintura").fragmentos(pool, 2);
  const pub = await pool.query(
    `UPDATE artworks SET triagem='verde', status='publicada'
      WHERE ${PILHA} AND triagem_lote='verde' AND COALESCE(status,'publicada')='rascunho' AND ${pronta}
        AND NOT ${np.suspeita} AND ${np.confirmada}`, [alas, ...np.params]);
  const ver = await pool.query(
    `UPDATE artworks SET triagem='verde' WHERE ${PILHA} AND triagem_lote='verde'`);
  const r = await pool.query(
    `UPDATE artworks SET triagem='vermelho' WHERE ${PILHA} AND triagem_lote='vermelho'`);
  // "publicadas" que ninguém vê (sem ala): voltam para a Entrada, onde o agente as classifica.
  // Obras de exposição não são tocadas.
  let devolvidas = 0;
  try {
    devolvidas = (await pool.query(
      `UPDATE artworks a SET status='rascunho'
        WHERE COALESCE(a.status,'publicada')='publicada' AND a.image_url IS NOT NULL AND a.image_url<>''
          AND (a.ala_id IS NULL OR NOT (a.ala_id = ANY($1::text[])))
          AND NOT EXISTS (SELECT 1 FROM colecao_obras co WHERE co.obra_id=a.id)`, [alas])).rowCount;
  } catch { /* sem tabela de exposições: não devolve nada */ }
  const out = { publicadas: pub.rowCount, verdes_na_entrada: ver.rowCount, vermelhas: r.rowCount, devolvidas };
  console.log(`⚖️  Aplicação 🟡 — ${JSON.stringify(out)}`);
  return out;
}

async function contagem(pool) {
  return (await pool.query(
    `SELECT count(*)::int amarelas,
            count(*) FILTER (WHERE triagem_lote IS NOT NULL)::int analisadas,
            count(*) FILTER (WHERE triagem_lote='verde')::int sugere_verde,
            count(*) FILTER (WHERE triagem_lote='vermelho')::int sugere_vermelho,
            count(*) FILTER (WHERE triagem_lote='amarelo')::int sugere_amarelo
       FROM artworks WHERE ${PILHA}`)).rows[0];
}

function senhaOk(req, res) {
  const s = (process.env.FICHAS_SENHA || process.env.NOTICIAS_SENHA || process.env.CONSULTA_SENHA || "").trim();
  if (!s) { res.status(503).json({ error: "Crie FICHAS_SENHA (ou CONSULTA_SENHA) no Railway para usar o lote." }); return false; }
  if (String(req.get("x-senha") || "").trim() !== s) { res.status(401).json({ error: "senha inválida" }); return false; }
  return true;
}

function montarTriagemLote(app, pool) {
  pool.query(`ALTER TABLE artworks ADD COLUMN IF NOT EXISTS triagem_motivo TEXT`)
    .then(() => pool.query(`ALTER TABLE artworks ADD COLUMN IF NOT EXISTS triagem_lote TEXT`)).catch(() => {});

  // analisar (não muda nada no site) — { refazer: true } recomeça do zero
  app.post("/api/triagem/lote/analisar", (req, res) => {
    if (!senhaOk(req, res)) return;
    if (est.rodando) return res.json({ ok: false, mensagem: "A análise já está rodando" });
    analisar(pool, req.body?.refazer === true).catch((e) => { est.rodando = false; est.erro = e.message; });
    res.json({ ok: true });
  });

  app.post("/api/triagem/lote/parar", (req, res) => {
    if (!senhaOk(req, res)) return;
    est.rodando = false; res.json({ ok: true });
  });

  // aplicar as sugestões: 🟢 publica, 🔴 marca risco
  app.post("/api/triagem/lote/aplicar", async (req, res) => {
    if (!senhaOk(req, res)) return;
    if (est.rodando) return res.json({ ok: false, mensagem: "Espere a análise terminar (ou pare) antes de aplicar" });
    try { res.json({ ok: true, ...(await aplicar(pool)), ...(await contagem(pool)) }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/triagem/lote/status", async (req, res) => {
    if (!senhaOk(req, res)) return;
    try { res.json({ ...est, banco: await contagem(pool) }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  // obras JÁ PUBLICADAS pelo lote cuja data é posterior à morte do artista (conferir)
  app.get("/api/triagem/lote/conferir", async (req, res) => {
    if (!senhaOk(req, res)) return;
    try {
      const offset = Math.max(parseInt(req.query.offset || "0", 10) || 0, 0);
      const r = await pool.query(
        `SELECT id, title AS titulo, split_part(COALESCE(artist,''), E'\\n', 1) AS artista, date AS data,
                image_url, COALESCE(status,'publicada') AS status,
                CASE WHEN title ~* $2 THEN '⚠️ título indica obra derivada · '
                     WHEN substring(date from '[0-9]{4}')::int >= 1990 THEN 'provável data de inclusão · '
                     ELSE 'data posterior à morte · ' END || triagem_motivo AS motivo
           FROM artworks
          WHERE triagem='verde' AND triagem_lote IS NOT NULL AND COALESCE(status,'publicada') <> 'arquivada'
            AND triagem_motivo ~ '^morte [0-9]{4}'
            AND substring(date from '[0-9]{4}') IS NOT NULL
            AND substring(date from '[0-9]{4}')::int > substring(triagem_motivo from '^morte ([0-9]{4})')::int + 2
          ORDER BY (title ~* $2) DESC, (substring(date from '[0-9]{4}')::int >= 1990), artist, id
          LIMIT 100 OFFSET $1`, [offset, DERIVADA.source.replace(/\\b/g, "\\m")]);
      res.json({ offset, obras: r.rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // lista as sugestões gravadas, para conferir antes de aplicar
  app.get("/api/triagem/lote/sugestoes", async (req, res) => {
    if (!senhaOk(req, res)) return;
    try {
      const faixa = ["verde", "vermelho", "amarelo"].includes(req.query.faixa) ? req.query.faixa : "verde";
      const offset = Math.max(parseInt(req.query.offset || "0", 10) || 0, 0);
      const r = await pool.query(
        `SELECT id, title AS titulo, split_part(COALESCE(artist,''), E'\n', 1) AS artista, date AS data,
                image_url, triagem_motivo AS motivo
           FROM artworks WHERE ${PILHA} AND triagem_lote=$1
          ORDER BY artist, id LIMIT 100 OFFSET $2`, [faixa, offset]);
      res.json({ faixa, offset, obras: r.rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  console.log("⚖️  Re-verificação em lote 🟡 — /api/triagem/lote");
}

module.exports = { montarTriagemLote, classificar, morteNoNome, nomesParaBusca };
