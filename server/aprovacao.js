// server/aprovacao.js — APROVAÇÃO: as obras 🟢 da Entrada, separadas e em tamanho grande
// ─────────────────────────────────────────────────────────────────────────────
// Pedido do André (12/12/2026): aprovar com fluidez a pintura OCIDENTAL (o recorte
// maior e mais seguro do site), deixando à parte o que não vai ao site ou pede outro
// olhar: texto/manuscrito, desenho/gravura, foto, objeto e arte não ocidental
// (budista, hindu, chinesa, japonesa, islâmica…).
//
// Quem entra: obras na Entrada (rascunho), com direitos 🟢. Arquivadas nunca voltam.
//
// Como separa (cada obra cai numa aba só):
//   1. A ANÁLISE COM IA (botão na página): o Gemini olha a imagem e diz, numa
//      chamada só, a ala (mesmos critérios do agente) + o que a imagem É
//      (pintura, texto, desenho/gravura, foto, objeto) + a tradição (ocidental,
//      não ocidental, incerta). Custo: ~US$ 1–3 por mil obras.
//   2. Sem IA, de graça, pela ficha:
//      • escrita não latina no título (devanágari, tibetano, árabe, chinês, japonês, coreano…);
//      • termos de arte asiática/budista/hindu no título (Buda, bodisatva, thangka, sutra…),
//        no artista ("Japanese", "Qing dynasty", Hokusai…) ou na técnica ("ink on silk",
//        "hanging scroll"…);
//      • os mesmos sinais de texto/desenho/foto do filtro de não-pintura;
//      • técnica de pintura (óleo, tela, painel…) sem nenhum sinal acima → pintura ocidental.
//   Os sinais da ficha valem também por cima da IA quando apontam arte não ocidental.
//
// PUBLICAR vai direto para a ala INDICADA: a que a obra já tem; se está na Entrada,
// a sugerida pelo agente/IA. Você pode escolher outra ala na barra para todas as marcadas.
// ARQUIVAR é definitivo para as listas (desfaz o último lote).
//
// Rotas (atrás da Administração): GET /aprovacao · /api/aprovacao/{contagem,lista}
//   POST /api/aprovacao/{analisar,parar,publicar,arquivar,desfazer}
// ─────────────────────────────────────────────────────────────────────────────

const { TITULO_NAO, TECNICA_NAO, TECNICA_PINTURA } = require("./nao_pintura");

// escritas não latinas (árabe, indianas, tailandesa, tibetana, birmanesa, etíope, khmer,
// japonesa, chinesa, coreana) — letras reais, não escapes, para o Postgres comparar
const ESCRITAS = "[" +
  "؀-ۿݐ-ݿ" +              // árabe, persa
  "ऀ-෿" +                           // devanágari, bengali, … cingalês
  "฀-࿿" +                           // tailandês, laosiano, tibetano
  "က-႟ሀ-፿ក-៿" + // birmanês, etíope, khmer
  "぀-ヿ㐀-䶿一-鿿" + // japonês, chinês
  "가-힯" +                           // coreano
  "]";
// no TÍTULO: temas que só existem na arte asiática/budista/hindu (nada de "Japanese",
// "Indian" etc., que aparecem em títulos de pintura ocidental: "A ponte japonesa")
const TITULO_ORIENTE = "(buddh|\\mbuda\\M|bodhisat|bodisatva|avalokite|amitabha|shakyamuni|sakyamuni|maitreya|" +
  "thangka|thanka|tangka|mandala|\\msutra|s[uū]tra\\M|jataka|\\mshiva\\M|\\mvishnu|krishna|ganesh|hanuman|" +
  "\\mdurga\\M|tirthankara|ragamala|\\marhat|lohan|guanyin|kannon|ukiyo|hanging scroll|handscroll|album leaf|" +
  "sanskrit|s[aâ]nscrito|devanagari)";
// no ARTISTA: rótulos de cultura/período e nomes de mestres asiáticos
const ARTISTA_ORIENTE = "(japanese|japon[eê]s|japonais|chinese|chin[eê]s|chinois|korean|coreano|indian\\M|indiano|" +
  "tibetan|tibetano|nepal|mughal|mogol|rajput|pahari|kangra|deccan|persian\\M|safavid|qajar|timurid|" +
  "dynasty|dinastia|edo period|meiji|muromachi|joseon|goryeo|hiroshige|hokusai|utamaro|kuniyoshi|kunisada|" +
  "harunobu|sesshu|jakuchu|\\mkano\\M|shen zhou|wen zhengming|dong qichang|qi baishi|zhang daqian|xu beihong)";
// na TÉCNICA: suportes e formatos típicos da pintura asiática
const TECNICA_ORIENTE = "(on silk|sobre seda|op zijde|auf seide|sur soie|hanging scroll|handscroll|album leaf|" +
  "ink and colou?r|tinta e cor|woodblock)";

const ABAS = [
  ["ocidental", "Pintura ocidental"],
  ["duvida", "Pintura, tradição incerta"],
  ["nao_ocidental", "Não ocidental"],
  ["texto", "Texto, manuscrito, mapa"],
  ["desenho", "Desenho e gravura"],
  ["foto", "Fotografia"],
  ["objeto", "Objeto e outros"],
  ["sem_analise", "Sem análise"],
];
const ABA_IDS = ABAS.map(a => a[0]);

const POOL = `COALESCE(status,'publicada')='rascunho' AND triagem='verde'`;
const agora = () => Math.floor(Date.now() / 1000);

// parâmetros na ordem dos $n do CASE abaixo
const PARAMS = [TITULO_NAO, TECNICA_NAO, TECNICA_PINTURA, ESCRITAS, TITULO_ORIENTE, ARTISTA_ORIENTE, TECNICA_ORIENTE];
function abaSQL(p) {
  const $ = (k) => `$${p + k}`;
  const T = `COALESCE(title,'')`, A = `COALESCE(artist,'')`, M = `COALESCE(medium,'')`, TIPO = `COALESCE(ala_tipo,'')`;
  const oriente = `((${T} || ' ' || ${A}) ~ ${$(3)} OR ${T} ~* ${$(4)} OR ${A} ~* ${$(5)} OR ${M} ~* ${$(6)}
                    OR source = 'shanghai_museum')`;
  return `(CASE
    WHEN an_categoria = 'texto' THEN 'texto'
    WHEN an_categoria = 'desenho_gravura' THEN 'desenho'
    WHEN an_categoria = 'fotografia' THEN 'foto'
    WHEN an_categoria IN ('objeto','outro') THEN 'objeto'
    WHEN an_tradicao = 'nao_ocidental' OR ${oriente} THEN 'nao_ocidental'
    WHEN an_categoria IS NULL AND ${T} ~* ${$(0)} THEN 'texto'
    WHEN an_categoria IS NULL AND ${TIPO} = 'fotografia' THEN 'foto'
    WHEN an_categoria IS NULL AND (${TIPO} IN ('desenho','gravura') OR (${M} ~* ${$(1)} AND NOT ${M} ~* ${$(2)})) THEN 'desenho'
    WHEN an_categoria = 'pintura' AND an_tradicao = 'ocidental' THEN 'ocidental'
    WHEN an_categoria = 'pintura' THEN 'duvida'
    WHEN an_categoria IS NULL AND (${M} ~* ${$(2)} OR source IN ('aic','cleveland')) THEN 'ocidental'
    ELSE 'sem_analise' END)`;
}
// ala indicada: a da obra (se é ala de verdade) ou a sugerida
const ALA_INDICADA = (pAlas) => `(CASE WHEN ala_id = ANY(${pAlas}::text[]) THEN ala_id
                                       WHEN ala_sugerida = ANY(${pAlas}::text[]) THEN ala_sugerida END)`;

// ─── Análise com IA (segundo plano) ──────────────────────────────────────────
let job = { rodando: false, alvo: 0, feitas: 0, erros: 0, cota: false, ultimo_erro: null,
            inicio: null, fim: null, parar: false, porAba: {} };

async function analisar(pool, alvo) {
  if (job.rodando) return;
  const agente = require("./agente_alas");
  job = { rodando: true, alvo, feitas: 0, erros: 0, cota: false, ultimo_erro: null,
          inicio: agora(), fim: null, parar: false, porAba: {} };
  try {
    if (!process.env.GEMINI_API_KEY) throw new Error("Falta GEMINI_API_KEY no Railway");
    const system = await agente.sistemaAlas(pool);
    // só o que a ficha não resolveu: texto/desenho/foto/objeto/não ocidental pela ficha não gasta IA
    const r = await pool.query(
      `SELECT id, source, title, artist, date, medium, museum, image_url, ala_sugerida
         FROM artworks
        WHERE ${POOL} AND an_em IS NULL AND image_url IS NOT NULL AND image_url<>''
          AND ${abaSQL(2)} IN ('ocidental','duvida','sem_analise')
        ORDER BY (${abaSQL(2)} = 'sem_analise') DESC, id
        LIMIT $1`, [alvo, ...PARAMS]);
    job.alvo = r.rows.length;
    for (const o of r.rows) {
      if (job.parar) break;
      try {
        const a = await agente.analisarObra(o, system);
        await pool.query(
          `UPDATE artworks SET an_categoria=$2, an_tradicao=$3, an_conf=$4, an_motivo=$5, an_modelo=$6, an_em=$7,
                  ala_sugerida  = COALESCE(ala_sugerida, $8),
                  ala_sugerida2 = CASE WHEN ala_sugerida IS NULL THEN $9 ELSE ala_sugerida2 END,
                  ala_confianca = CASE WHEN ala_sugerida IS NULL THEN $4 ELSE ala_confianca END,
                  ala_motivo    = CASE WHEN ala_sugerida IS NULL THEN $5 ELSE ala_motivo END,
                  ala_tipo      = COALESCE(ala_tipo, $10),
                  ala_classificada_em = COALESCE(ala_classificada_em, $7)
            WHERE id=$1`,
          [o.id, a.categoria, a.tradicao, a.confianca, a.motivo, a.modelo, agora(), a.ala, a.ala2, a.tipo]);
        job.feitas++;
        const chave = a.categoria === "pintura" ? a.tradicao : a.categoria;
        job.porAba[chave] = (job.porAba[chave] || 0) + 1;
      } catch (e) {
        job.erros++; job.ultimo_erro = `${o.id}: ${e.message}`;
        if (e.cota) { job.cota = true; job.ultimo_erro = "Cota do Gemini esgotada — parei. " + e.message; break; }
      }
      await new Promise(res => setTimeout(res, 1200));
    }
  } catch (e) { job.ultimo_erro = e.message; }
  job.rodando = false; job.fim = agora();
  console.log(`🔎 Aprovação — IA: ${job.feitas} analisadas, ${job.erros} erros`);
}

// ─── Montagem ────────────────────────────────────────────────────────────────
function montarAprovacao(app, pool) {
  const agente = require("./agente_alas");
  const ALAS = agente.ALAS, IDS = Object.keys(ALAS);

  pool.query(`
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS an_categoria TEXT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS an_tradicao TEXT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS an_conf REAL;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS an_motivo TEXT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS an_modelo TEXT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS an_em BIGINT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS arquivo_motivo TEXT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS arquivo_lote BIGINT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS status_antes_arquivo TEXT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS medium TEXT;
  `).then(() => console.log("🔎 Aprovação — colunas prontas"))
    .catch(e => console.log("🔎 Aprovação — migração:", e.message));

  const thumb = (o) => {
    try { return o.source === "europeana" ? agente.thumbEuropeana(o.image_url) : agente.miniatura(o.image_url); }
    catch { return o.image_url; }
  };

  app.get("/api/aprovacao/contagem", async (req, res) => {
    try {
      const r = await pool.query(
        `SELECT ${abaSQL(1)} AS aba, COUNT(*)::int AS n,
                COUNT(*) FILTER (WHERE an_em IS NULL)::int AS sem_ia
           FROM artworks WHERE ${POOL} GROUP BY 1`, PARAMS);
      const abas = {}; let semIA = 0;
      for (const x of r.rows) { abas[x.aba] = x.n; if (["ocidental","duvida","sem_analise"].includes(x.aba)) semIA += x.sem_ia; }
      let ultimo = null;
      try {
        ultimo = (await pool.query(`SELECT arquivo_lote AS lote, COUNT(*)::int AS n FROM artworks
                                     WHERE arquivo_motivo='aprovação' AND status='arquivada'
                                     GROUP BY arquivo_lote ORDER BY arquivo_lote DESC LIMIT 1`)).rows[0] || null;
      } catch {}
      res.json({ abas, sem_ia: semIA, job, ia_ok: !!process.env.GEMINI_API_KEY, ultimo_lote: ultimo });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/aprovacao/lista", async (req, res) => {
    const aba = ABA_IDS.includes(req.query.aba) ? req.query.aba : "ocidental";
    const offset = Math.max(0, parseInt(req.query.offset || "0", 10) || 0);
    try {
      const r = await pool.query(
        `SELECT id, source, title, split_part(COALESCE(artist,''), E'\\n', 1) AS artist, date, image_url, hd_url,
                ${ALA_INDICADA("$3")} AS ala, ala_sugerida2 AS ala2, ala_confianca AS conf,
                an_categoria, an_tradicao, an_motivo, ala_motivo, medium, triagem_motivo, museum
           FROM artworks
          WHERE ${POOL} AND ${abaSQL(4)} = $1
          ORDER BY (${ALA_INDICADA("$3")} IS NULL), ala_confianca DESC NULLS LAST, artist, id
          LIMIT 100 OFFSET $2`, [aba, offset, IDS, ...PARAMS]);
      res.json({ aba, offset, obras: r.rows.map(o => ({ ...o, thumb: thumb(o), ala_nome: o.ala ? ALAS[o.ala] : null,
                                                         ala2_nome: o.ala2 ? ALAS[o.ala2] : null })) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/aprovacao/analisar", (req, res) => {
    if (!process.env.GEMINI_API_KEY) return res.status(400).json({ error: "Falta GEMINI_API_KEY no Railway" });
    if (job.rodando) return res.json({ ok: false, msg: "a análise já está rodando" });
    const alvo = Math.min(Math.max(1, parseInt(req.body?.quantidade || "500", 10) || 500), 5000);
    analisar(pool, alvo);
    res.json({ ok: true, msg: "análise iniciada" });
  });
  app.post("/api/aprovacao/parar", (req, res) => { job.parar = true; res.json({ ok: true }); });

  // publica na ala indicada (ou na escolhida na barra, para todas)
  app.post("/api/aprovacao/publicar", async (req, res) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).slice(0, 500);
    const forcar = IDS.includes(req.body?.ala) ? req.body.ala : null;
    if (!ids.length) return res.status(400).json({ error: "nenhuma obra" });
    try {
      const r = await pool.query(
        `UPDATE artworks SET status='publicada', curado=TRUE,
                ala_id = COALESCE($3, ${ALA_INDICADA("$2")}),
                ala_decisao = CASE WHEN $3::text IS NOT NULL THEN 'outra' ELSE COALESCE(ala_decisao,'1') END
          WHERE id = ANY($1::text[]) AND COALESCE(status,'publicada') <> 'arquivada'
            AND COALESCE($3, ${ALA_INDICADA("$2")}) IS NOT NULL
            AND image_url IS NOT NULL AND image_url<>''
        RETURNING id`, [ids, IDS, forcar]);
      res.json({ ok: true, publicadas: r.rowCount, sem_ala: ids.length - r.rowCount, ids: r.rows.map(x => x.id) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/aprovacao/arquivar", async (req, res) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).slice(0, 500);
    if (!ids.length) return res.status(400).json({ error: "nenhuma obra" });
    const lote = Date.now();
    try {
      let r;
      const sql = (expo) => `UPDATE artworks SET status_antes_arquivo=COALESCE(status,'publicada'), status='arquivada',
                                    arquivo_motivo='aprovação', arquivo_lote=$2
                              WHERE id = ANY($1::text[]) AND COALESCE(status,'publicada') <> 'arquivada'
                                ${expo ? "AND NOT EXISTS (SELECT 1 FROM colecao_obras co WHERE co.obra_id=artworks.id)" : ""}
                              RETURNING id`;
      try { r = await pool.query(sql(true), [ids, lote]); }
      catch { r = await pool.query(sql(false), [ids, lote]); }
      res.json({ ok: true, arquivadas: r.rowCount, lote, ids: r.rows.map(x => x.id) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/aprovacao/desfazer", async (req, res) => {
    const lote = parseInt(req.body?.lote, 10);
    if (!lote) return res.status(400).json({ error: "lote obrigatório" });
    try {
      const r = await pool.query(
        `UPDATE artworks SET status=COALESCE(status_antes_arquivo,'rascunho'), arquivo_motivo=NULL, arquivo_lote=NULL
          WHERE arquivo_lote=$1 AND arquivo_motivo='aprovação' AND status='arquivada'`, [lote]);
      res.json({ ok: true, restauradas: r.rowCount });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/aprovacao", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.send(PAGINA(ALAS));
  });
  console.log("🔎 Aprovação montada — /aprovacao");
}

// ─── Página ──────────────────────────────────────────────────────────────────
// (JavaScript só com concatenação de strings, sem template literals nem barras invertidas)
function PAGINA(ALAS) {
  const opcoes = Object.entries(ALAS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  return `<!DOCTYPE html>
<html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Aprovação — Germanus.Art</title>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;600&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
body{margin:0;background:#0b0b0b;color:#e6e1d6;font-family:-apple-system,"Segoe UI",sans-serif;font-size:14px}
header{padding:14px 14px 8px;border-bottom:1px solid #222;position:sticky;top:0;background:#0b0b0bf2;z-index:20}
h1{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:26px;margin:0}
.sub{color:#8a8478;font-size:12px;line-height:1.45}
.abas{display:flex;gap:6px;overflow-x:auto;padding:10px 0 4px;scrollbar-width:none}
.abas button{white-space:nowrap}
button,select{background:#161616;color:#e6e1d6;border:1px solid #333;border-radius:6px;padding:8px 11px;font-size:13px;font-family:inherit;cursor:pointer}
button.ativa{border-color:#c9a96e;color:#c9a96e}
button.ouro{background:#c9a96e;color:#111;border-color:#c9a96e;font-weight:600}
button:disabled{opacity:.45}
.ia{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px}
#prog{color:#c9a96e;font-size:12px;margin-top:6px;min-height:15px}
main{padding:12px 12px 40px}
.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.card{background:#111;border:1px solid #222;border-radius:8px;overflow:hidden}
.card .im{height:280px;background:#000;display:flex;align-items:center;justify-content:center;cursor:pointer}
.card img{max-width:100%;max-height:100%;object-fit:contain}
.card .falha{color:#f08a8a;font-size:12px;padding:20px;text-align:center}
.card .tx{padding:9px 10px 11px}
.tit{font-family:"Cormorant Garamond",serif;font-size:17px;line-height:1.2}
.meta{color:#9a9384;font-size:12px;margin-top:3px;line-height:1.4}
.ala{display:inline-block;margin-top:6px;font-size:12px;padding:2px 8px;border-radius:10px;border:1px solid #c9a96e88;color:#c9a96e}
.ala.sem{border-color:#7a2a2a;color:#f08a8a}
.mot{color:#6f6a60;font-size:11.5px;margin-top:5px;font-style:italic}
.pag{display:flex;gap:8px;justify-content:center;align-items:center;margin:16px 0;color:#888}
</style></head><body>
<header>
  <h1>Aprovação</h1>
  <div class="sub">Obras 🟢 da Entrada. Toque na imagem para marcar. <b>Publicar</b> vai direto para a ala indicada; na barra dá para escolher outra ala para todas as marcadas.</div>
  <div class="abas" id="abas"></div>
  <div class="ia">
    <select id="qtd"><option value="200">200 obras</option><option value="500" selected>500 obras</option><option value="1000">1.000 obras</option><option value="5000">todas (até 5.000)</option></select>
    <button class="ouro" id="btIA">🔎 Analisar com IA <b id="nSemIA">0</b></button>
    <button id="btParar" style="display:none">Parar</button>
    <button id="btDesf" style="display:none">Desfazer último arquivamento</button>
  </div>
  <div id="prog"></div>
</header>
<main><div class="grade" id="grade"></div><div class="pag" id="pag"></div></main>
<script src="/admin/selecao.js"></script>
<script>
var ABAS = ${JSON.stringify(ABAS)};
var est = { aba: 'ocidental', offset: 0, abas: {}, ultimo: null };
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
function fmt(n){ return Number(n||0).toLocaleString('pt-BR'); }
function api(u,b){ var o=b?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}:{};
  return fetch(u,o).then(function(r){ return r.json().then(function(j){ if(!r.ok) throw new Error(j.error||('HTTP '+r.status)); return j; }); }); }
function desenharAbas(){
  $('abas').innerHTML = ABAS.map(function(a){ return '<button data-aba="'+a[0]+'" class="'+(est.aba===a[0]?'ativa':'')+'">'+esc(a[1])+' · '+fmt(est.abas[a[0]]||0)+'</button>'; }).join('');
}
function contagem(){
  return api('/api/aprovacao/contagem').then(function(d){
    est.abas = d.abas || {}; est.ultimo = d.ultimo_lote; desenharAbas();
    $('nSemIA').textContent = fmt(d.sem_ia); $('btIA').disabled = !d.ia_ok || d.job.rodando;
    $('btParar').style.display = d.job.rodando ? '' : 'none';
    $('btDesf').style.display = d.ultimo_lote ? '' : 'none';
    var j = d.job, t = '';
    if (!d.ia_ok) t = 'IA indisponível: falta GEMINI_API_KEY no Railway.';
    else if (j.inicio) {
      t = (j.rodando ? '⏳ analisando · ' : 'Análise · ') + fmt(j.feitas) + ' de ' + fmt(j.alvo);
      var p = []; for (var k in j.porAba) p.push(k.replace('_',' ') + ' ' + j.porAba[k]); if (p.length) t += ' · ' + p.join(', ');
      if (j.erros) t += ' · ' + j.erros + ' erros' + (j.ultimo_erro ? ': ' + esc(j.ultimo_erro) : '');
    }
    $('prog').innerHTML = t;
    return d;
  });
}
function acompanhar(){ contagem().then(function(d){ if (d.job.rodando) setTimeout(acompanhar, 4000); }).catch(function(){}); }
function cartao(o){
  var data = [o.artist, o.date].filter(Boolean).map(esc).join(' · ');
  var ala = o.ala ? '<span class="ala">→ '+esc(o.ala_nome)+(o.conf!=null?' · '+Math.round(o.conf*100)+'%':'')+'</span>'
                  : '<span class="ala sem">sem ala indicada</span>';
  var mot = o.an_motivo || o.ala_motivo || '';
  return '<div class="card" data-sel-id="'+esc(o.id)+'">'
    + '<div class="im" data-alt="'+esc(o.image_url)+'"><img loading="lazy" src="'+esc(o.thumb||o.image_url)+'" alt=""></div>'
    + '<div class="tx"><div class="tit">'+esc(o.title||'(sem título)')+'</div><div class="meta">'+data+'</div>'
    + '<div class="meta">'+esc(o.museum||'')+(o.medium?' · '+esc(o.medium):'')+'</div>'
    + ala + (o.ala2_nome ? ' <span class="meta">2ª: '+esc(o.ala2_nome)+'</span>' : '')
    + (mot ? '<div class="mot">'+esc(mot)+'</div>' : '')
    + ' <a class="meta" href="'+esc(o.hd_url||o.image_url)+'" target="_blank" rel="noopener">abrir imagem</a></div></div>';
}
function carregar(){
  api('/api/aprovacao/lista?aba='+est.aba+'&offset='+est.offset).then(function(d){
    $('grade').innerHTML = d.obras.length ? d.obras.map(cartao).join('') : '<div class="sub" style="padding:30px 0">Nada nesta aba.</div>';
    // imagem que não carrega: tenta o original; se falhar, avisa no próprio quadro
    Array.prototype.forEach.call(document.querySelectorAll('.card .im img'), function(im){
      im.onerror = function(){ var box = im.parentNode, alt = box.getAttribute('data-alt');
        if (alt && im.src !== alt && !im.dataset.tentou) { im.dataset.tentou = 1; im.src = alt; }
        else box.innerHTML = '<div class="falha">a imagem não carrega<br>(candidata a arquivo)</div>'; };
    });
    var total = est.abas[est.aba] || 0, pg = Math.floor(est.offset/100)+1, tot = Math.max(1, Math.ceil(total/100));
    $('pag').innerHTML = '<button id="ant"'+(est.offset?'':' disabled')+'>← Anterior</button><span>'+pg+' / '+tot+'</span><button id="prox"'+(pg<tot?'':' disabled')+'>Próxima →</button>';
    $('ant').onclick = function(){ est.offset = Math.max(0, est.offset-100); carregar(); scrollTo(0,0); };
    $('prox').onclick = function(){ est.offset += 100; carregar(); scrollTo(0,0); };
  }).catch(function(e){ $('grade').innerHTML = '<div class="sub">'+esc(e.message)+'</div>'; });
}
document.addEventListener('click', function(e){
  var b = e.target.closest('[data-aba]');
  if (b) { est.aba = b.getAttribute('data-aba'); est.offset = 0; desenharAbas(); carregar(); return; }
  var im = e.target.closest('.card .im');
  if (im) { var chk = im.parentNode.querySelector('.sel-chk input'); if (chk) chk.click(); }
});
$('btIA').onclick = function(){
  var q = $('qtd').value;
  if (!confirm('A IA vai olhar até ' + q + ' obras ainda sem análise: ala, o que a imagem é (pintura, texto, desenho, foto, objeto) e se é arte ocidental. Custo aproximado: US$ 1 a 3 por mil obras.')) return;
  api('/api/aprovacao/analisar', { quantidade: q }).then(function(r){ $('prog').textContent = r.msg; setTimeout(acompanhar, 1500); }).catch(function(e){ alert(e.message); });
};
$('btParar').onclick = function(){ api('/api/aprovacao/parar', {}).then(contagem); };
$('btDesf').onclick = function(){
  if (!est.ultimo || !confirm('Desfazer o último arquivamento (' + est.ultimo.n + ' obras)?')) return;
  api('/api/aprovacao/desfazer', { lote: Number(est.ultimo.lote) }).then(function(r){ alert(r.restauradas + ' obras de volta.'); contagem().then(carregar); }).catch(function(e){ alert(e.message); });
};
Selecao.iniciar({
  extra: '<select data-sel-ala><option value="">ala indicada de cada obra</option>${opcoes}</select>',
  acoes: [
    { rotulo: 'Publicar', classe: 'ouro',
      fazer: function(ids, barra){
        var ala = barra.querySelector('[data-sel-ala]').value || null;
        return Selecao.emLotes(ids, 500, function(p){ return api('/api/aprovacao/publicar', { ids: p, ala: ala }); }).then(function(rs){
          var feitos = [], sem = 0; rs.forEach(function(r){ feitos = feitos.concat(r.ids||[]); sem += r.sem_ala||0; });
          contagem();
          return { ids: feitos, msg: feitos.length + ' publicadas' + (sem ? ' · ' + sem + ' sem ala indicada continuam marcadas: escolha a ala na barra' : '') };
        });
      } },
    { rotulo: 'Arquivar', classe: 'perigo',
      confirmar: function(n){ return 'Arquivar ' + n + ' obra(s)? Saem da Entrada e não voltam às listas (dá para desfazer o último lote).'; },
      fazer: function(ids){
        return Selecao.emLotes(ids, 500, function(p){ return api('/api/aprovacao/arquivar', { ids: p }); }).then(function(rs){
          var feitos = []; rs.forEach(function(r){ feitos = feitos.concat(r.ids||[]); });
          contagem();
          return { ids: feitos, msg: feitos.length + ' arquivadas' };
        });
      } },
  ],
});
contagem().then(function(d){ if (d.job.rodando) acompanhar(); carregar(); });
</script></body></html>`;
}

module.exports = { montarAprovacao, abaSQL, PARAMS, ABAS };
