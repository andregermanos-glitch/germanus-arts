// server/consulta.js — Consulta ao banco (SOMENTE LEITURA: não altera nada)
// ─────────────────────────────────────────────────────────────────────────────
// Duas formas de consultar, pelo celular ou pelo computador:
//   1. OBRAS  — busca no acervo (título, artista, id, museu), com filtros de
//               estado, ala e fonte, miniatura e ficha completa de cada obra.
//   2. TABELAS — lista todas as tabelas do banco com o número de linhas e
//               permite navegar por qualquer uma, página por página.
//
// Segurança:
//   • Exige senha. Usa CONSULTA_SENHA; na falta dela, FICHAS_SENHA ou
//     NOTICIAS_SENHA. Sem nenhuma senha configurada, a consulta fica fechada.
//   • Toda consulta roda numa transação READ ONLY, com tempo-limite de 8 s:
//     o próprio PostgreSQL recusa qualquer escrita.
//   • Ninguém envia SQL: nomes de tabela e coluna são conferidos contra o
//     catálogo do banco antes de entrar na consulta.
//   • Colunas binárias (bytea, ex.: image_data) nunca são lidas.
//
// Páginas:  GET /consulta                       (painel)
// JSON:     GET /api/consulta/obras?q=&status=&ala=&fonte=&prop=&site=1&pagina=
//               prop = proporção mínima (largura ÷ altura) para o telão de 2 × 1 m;
//               site=1 = só obras publicadas e com imagem
//           GET /api/consulta/obra/:id
//           GET /api/consulta/tabelas
//           GET /api/consulta/tabela/:nome?q=&pagina=
//   A senha vai no cabeçalho x-senha ou no parâmetro ?senha=
//   CONSULTA_CHAVE (opcional): uma segunda senha, só para consultas automáticas
//   (ex.: o Claude). Pode ser trocada ou apagada sem mexer na senha principal.
//
// COMO LIGAR — no server.js, junto dos outros require (perto da linha 1127):
//     require("./consulta").montarConsulta(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const ALAS = {
  retratos: "Retratos", pessoas_reais: "Pessoas Conhecidas", historico: "História",
  perspectiva: "Perspectiva", objetos: "Objetos", lugares: "Lugares Conhecidos",
  natureza: "Natureza", familiar: "Ambiente Familiar", nudes: "Nu Feminino",
  esoterico: "Esotérico", sacro: "Sacro", arquitetura: "Arquitetura",
  povo: "Pessoas do Povo", luz_sol: "Luz do Sol", cores: "Cores",
  cidades: "Emoção", fase: "Psiquê", femininas: "Artistas Femininas",
};
const POR_PAGINA = 50;

function senhaConfigurada() {
  return (process.env.CONSULTA_SENHA || process.env.FICHAS_SENHA || process.env.NOTICIAS_SENHA || "").trim();
}
function autorizado(req, res) {
  const s = senhaConfigurada();
  if (!s) { res.status(503).json({ error: "Consulta fechada: crie CONSULTA_SENHA nas variáveis do Railway." }); return false; }
  const enviada = String(req.get("x-senha") || req.query.senha || "").trim();
  const chave = (process.env.CONSULTA_CHAVE || "").trim();
  if (enviada !== s && !(chave && enviada === chave)) { res.status(401).json({ error: "senha inválida" }); return false; }
  return true;
}

// Executa consultas numa transação somente-leitura, com tempo-limite.
async function lendo(pool, fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN READ ONLY");
    await c.query("SET LOCAL statement_timeout = '8s'");
    return await fn(c);
  } finally {
    try { await c.query("ROLLBACK"); } catch {}
    c.release();
  }
}

const qi = (n) => '"' + String(n).replace(/"/g, '""') + '"'; // identificador já validado
const pagina = (v) => Math.max(1, parseInt(v, 10) || 1);

// Colunas (exceto binárias) de uma tabela do schema public; null se não existir.
async function colunas(c, tabela) {
  const r = await c.query(
    `SELECT column_name, data_type FROM information_schema.columns
      WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`, [tabela]);
  if (!r.rows.length) return null;
  return r.rows.filter((x) => x.data_type !== "bytea");
}

function montarConsulta(app, pool) {
  // ── Obras ────────────────────────────────────────────────────────────────
  app.get("/api/consulta/obras", async (req, res) => {
    if (!autorizado(req, res)) return;
    try {
      const out = await lendo(pool, async (c) => {
        const cols = (await colunas(c, "artworks")).map((x) => x.column_name);
        const tem = (n) => cols.includes(n);
        const where = [], args = [];
        const q = String(req.query.q || "").trim();
        if (q) {
          args.push("%" + q + "%");
          where.push(`(title ILIKE $${args.length} OR artist ILIKE $${args.length} OR id ILIKE $${args.length} OR museum ILIKE $${args.length})`);
        }
        if (req.query.status && tem("status")) { args.push(req.query.status); where.push(`COALESCE(status,'publicada') = $${args.length}`); }
        if (req.query.ala) { args.push(req.query.ala); where.push(`ala_id = $${args.length}`); }
        if (req.query.fonte) { args.push(req.query.fonte); where.push(`source = $${args.length}`); }
        if (req.query.site === "1") where.push(`COALESCE(status,'publicada')='publicada' AND image_url IS NOT NULL AND image_url <> ''`);
        const prop = parseFloat(String(req.query.prop || "").replace(",", "."));
        const medida = tem("img_w") && tem("img_h");
        if (prop > 0 && medida) { args.push(prop); where.push(`img_w > 0 AND img_h > 0 AND img_w::float / img_h >= $${args.length}`); }
        const W = where.length ? "WHERE " + where.join(" AND ") : "";
        const p = pagina(req.query.pagina);
        const total = (await c.query(`SELECT count(*)::int n FROM artworks ${W}`, args)).rows[0].n;
        const sel = ["id", "title", "artist", "date", "museum", "source", "ala_id", "image_url"]
          .concat(tem("status") ? ["status"] : []).concat(medida ? ["img_w", "img_h"] : []).map(qi);
        if (medida) sel.push(
          `CASE WHEN img_w > 0 AND img_h > 0 THEN round(img_w::numeric / img_h, 2) END AS proporcao`,
          // largura no telão de 2 × 1 m com a obra inteira na altura máxima (faixa de 6 cm embaixo)
          `CASE WHEN img_w > 0 AND img_h > 0 THEN LEAST(100, round(img_w::numeric / img_h * 1800 / 3840 * 100))::int END AS largura_telao_pct`);
        const ordem = prop > 0 && medida ? "img_w::float / img_h DESC, title" : "title NULLS LAST, id";
        const rows = (await c.query(
          `SELECT ${sel.join(",")} FROM artworks ${W}
            ORDER BY ${ordem} LIMIT ${POR_PAGINA} OFFSET ${(p - 1) * POR_PAGINA}`, args)).rows;
        return { total, pagina: p, por_pagina: POR_PAGINA, obras: rows };
      });
      res.json(out);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/consulta/obra/:id", async (req, res) => {
    if (!autorizado(req, res)) return;
    try {
      const out = await lendo(pool, async (c) => {
        const cols = (await colunas(c, "artworks")).map((x) => x.column_name);
        const r = await c.query(`SELECT ${cols.map(qi).join(",")} FROM artworks WHERE id = $1`, [req.params.id]);
        return r.rows[0] || null;
      });
      if (!out) return res.status(404).json({ error: "obra não encontrada" });
      res.json(out);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/consulta/filtros", async (req, res) => {
    if (!autorizado(req, res)) return;
    try {
      const out = await lendo(pool, async (c) => {
        const cols = (await colunas(c, "artworks")).map((x) => x.column_name);
        const fontes = (await c.query(`SELECT source, count(*)::int n FROM artworks GROUP BY 1 ORDER BY 2 DESC`)).rows;
        const status = cols.includes("status")
          ? (await c.query(`SELECT COALESCE(status,'publicada') status, count(*)::int n FROM artworks GROUP BY 1 ORDER BY 2 DESC`)).rows
          : [];
        let medidas = null;
        if (cols.includes("img_w") && cols.includes("img_h")) {
          medidas = (await c.query(
            `SELECT count(*)::int total,
                    count(*) FILTER (WHERE img_w > 0 AND img_h > 0)::int medidas,
                    count(*) FILTER (WHERE img_w > 0 AND img_h > 0 AND img_w::float / img_h >= 1.3)::int boas,
                    count(*) FILTER (WHERE img_w > 0 AND img_h > 0 AND img_w::float / img_h >= 1.5)::int otimas,
                    count(*) FILTER (WHERE img_w > 0 AND img_h > 0 AND img_w::float / img_h >= 2.0)::int panoramicas
               FROM artworks WHERE COALESCE(status,'publicada')='publicada' AND image_url IS NOT NULL AND image_url <> ''`)).rows[0];
        }
        return { alas: ALAS, fontes, status, medidas };
      });
      res.json(out);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ── Tabelas ──────────────────────────────────────────────────────────────
  app.get("/api/consulta/tabelas", async (req, res) => {
    if (!autorizado(req, res)) return;
    try {
      const out = await lendo(pool, async (c) => {
        const r = await c.query(
          `SELECT c.relname AS tabela, c.reltuples::bigint AS linhas_aprox,
                  pg_total_relation_size(c.oid) AS bytes
             FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`);
        return r.rows.map((x) => ({ ...x, linhas_aprox: Number(x.linhas_aprox) < 0 ? null : Number(x.linhas_aprox), bytes: Number(x.bytes) }));
      });
      res.json(out);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/consulta/tabela/:nome", async (req, res) => {
    if (!autorizado(req, res)) return;
    try {
      const out = await lendo(pool, async (c) => {
        const cols = await colunas(c, req.params.nome);
        if (!cols) return null;
        const T = qi(req.params.nome);
        const args = [];
        let W = "";
        const q = String(req.query.q || "").trim();
        if (q) {
          const texto = cols.filter((x) => /char|text/.test(x.data_type)).map((x) => x.column_name);
          if (texto.length) {
            args.push("%" + q + "%");
            W = "WHERE " + texto.map((n) => `${qi(n)} ILIKE $1`).join(" OR ");
          }
        }
        const p = pagina(req.query.pagina);
        const total = (await c.query(`SELECT count(*)::int n FROM ${T} ${W}`, args)).rows[0].n;
        const rows = (await c.query(
          `SELECT ${cols.map((x) => qi(x.column_name)).join(",")} FROM ${T} ${W}
            LIMIT ${POR_PAGINA} OFFSET ${(p - 1) * POR_PAGINA}`, args)).rows;
        return { tabela: req.params.nome, colunas: cols, total, pagina: p, por_pagina: POR_PAGINA, linhas: rows };
      });
      if (!out) return res.status(404).json({ error: "tabela não encontrada" });
      res.json(out);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ── Painel ───────────────────────────────────────────────────────────────
  app.get("/consulta", (req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.send(PAGINA.replace("__ABERTA__", senhaConfigurada() ? "1" : "0"));
  });

  console.log("🔎 Consulta ao banco (somente leitura) — /consulta");
}

const PAGINA = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Consulta · GERMANUS.Art</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#0a0a0a;color:#ddd;font:14px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:20px 16px;max-width:1100px;margin:0 auto}
h1{font-size:20px;color:#fff;font-weight:600}.sub{color:#666;font-size:12px;margin:4px 0 16px}
.abas{display:flex;gap:8px;margin-bottom:14px}.abas button{flex:1}
button,input,select{font:inherit;color:#eee;background:#161616;border:1px solid #2a2a2a;border-radius:8px;padding:9px 11px}
button{cursor:pointer}button.on{background:#2a2a2a;border-color:#555;color:#fff}
.linha{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}.linha input{flex:1 1 220px}.linha select{flex:1 1 140px}
.info{color:#777;font-size:12px;margin:6px 0 10px}
.obras{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}
.ob{background:#141414;border:1px solid #222;border-radius:10px;overflow:hidden;cursor:pointer}
.ob img{width:100%;height:120px;object-fit:cover;background:#1b1b1b;display:block}
.ob div{padding:8px 9px;font-size:12px}.ob b{display:block;color:#fff;font-weight:600;margin-bottom:2px}
.ob span{color:#888}.tag{font-size:10px;border:1px solid #333;border-radius:10px;padding:1px 6px;color:#aaa;margin-left:4px}
.pag{display:flex;gap:8px;align-items:center;justify-content:center;margin:16px 0}
.wrap{overflow-x:auto}table{border-collapse:collapse;font-size:12px;min-width:100%}
th{text-align:left;color:#666;font-size:10px;text-transform:uppercase;padding:6px 8px;border-bottom:1px solid #222;white-space:nowrap;position:sticky;top:0;background:#0a0a0a}
td{padding:6px 8px;border-bottom:1px solid #151515;vertical-align:top;max-width:340px;overflow:hidden;text-overflow:ellipsis}
tr.cl{cursor:pointer}tr.cl:hover td{background:#121212}
#ficha{position:fixed;inset:0;background:rgba(0,0,0,.85);display:none;overflow:auto;padding:20px 16px}
#ficha .box{max-width:820px;margin:0 auto;background:#111;border:1px solid #2a2a2a;border-radius:12px;padding:16px}
#ficha img{max-width:100%;max-height:50vh;display:block;margin:0 auto 12px;border-radius:6px}
#ficha dl{display:grid;grid-template-columns:150px 1fr;gap:4px 12px;font-size:13px}
#ficha dt{color:#777}#ficha dd{color:#eee;white-space:pre-wrap;word-break:break-word}
@media(max-width:600px){#ficha dl{grid-template-columns:1fr}#ficha dt{margin-top:8px}}
.aviso{background:#2a1a0a;border:1px solid #5a3a1a;color:#e8b878;border-radius:8px;padding:10px 12px;margin-bottom:12px}
</style></head><body>
<h1>Consulta ao banco</h1>
<div class="sub">GERMANUS.Art · somente leitura — nada aqui altera o banco</div>
<div id="fechada" class="aviso" style="display:none">Consulta fechada: crie a variável <b>CONSULTA_SENHA</b> no Railway e recarregue.</div>
<div class="linha" id="login"><input id="senha" type="password" placeholder="Senha da consulta"><button onclick="entrar()">Entrar</button></div>
<div id="app" style="display:none">
  <div class="abas"><button id="b-obras" class="on" onclick="aba('obras')">Obras</button><button id="b-tab" onclick="aba('tab')">Tabelas</button></div>
  <section id="s-obras">
    <div class="linha">
      <input id="q" placeholder="Título, artista, id ou museu" onkeydown="if(event.key==='Enter')buscar(1)">
      <select id="f-status"><option value="">Todos os estados</option></select>
      <select id="f-ala"><option value="">Todas as alas</option></select>
      <select id="f-fonte"><option value="">Todas as fontes</option></select>
      <select id="f-prop"><option value="">Qualquer formato</option>
        <option value="1.3">Telão: boa (≥ 1,3 · 61%+ da largura)</option>
        <option value="1.5">Telão: ótima (≥ 1,5 · 70%+)</option>
        <option value="1.7">Telão: tela cheia com pouco corte (≥ 1,7)</option>
        <option value="2">Panorâmica (≥ 2 · 94%+)</option></select>
      <label class="info" style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="f-site" checked style="flex:0">só o que está no site</label>
      <button onclick="buscar(1)">Buscar</button>
    </div>
    <div class="info" id="i-med"></div><div class="info" id="i-obras"></div><div class="obras" id="obras"></div><div class="pag" id="p-obras"></div>
  </section>
  <section id="s-tab" style="display:none">
    <div class="linha"><select id="t-nome" onchange="tabela(1)"></select>
      <input id="t-q" placeholder="Filtrar texto nesta tabela" onkeydown="if(event.key==='Enter')tabela(1)"><button onclick="tabela(1)">Filtrar</button></div>
    <div class="info" id="i-tab"></div><div class="wrap"><table id="tab"></table></div><div class="pag" id="p-tab"></div>
  </section>
</div>
<div id="ficha" onclick="if(event.target===this)this.style.display='none'"><div class="box" id="f-box"></div></div>
<script>
const ABERTA = "__ABERTA__" === "1";
let S = ""; try { S = localStorage.getItem("germ_consulta") || ""; } catch(e) {}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
async function api(u) {
  const r = await fetch(u, { headers: { "x-senha": S } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { sair(); throw new Error("senha inválida"); }
  if (!r.ok) throw new Error(j.error || r.status);
  return j;
}
function sair() { S = ""; try { localStorage.removeItem("germ_consulta"); } catch(e) {}
  document.getElementById("app").style.display = "none"; document.getElementById("login").style.display = ""; }
async function entrar() {
  S = document.getElementById("senha").value || S;
  try { const f = await api("/api/consulta/filtros");
    try { localStorage.setItem("germ_consulta", S); } catch(e) {}
    document.getElementById("login").style.display = "none"; document.getElementById("app").style.display = "";
    const st = document.getElementById("f-status"), al = document.getElementById("f-ala"), fo = document.getElementById("f-fonte");
    if (st.options.length === 1) {
      f.status.forEach(x => st.add(new Option(x.status + " (" + x.n + ")", x.status)));
      Object.entries(f.alas).forEach(([k, v]) => al.add(new Option(v, k)));
      f.fontes.forEach(x => fo.add(new Option((x.source || "—") + " (" + x.n + ")", x.source || "")));
    }
    if (f.medidas) document.getElementById("i-med").textContent = "No site: " + f.medidas.medidas.toLocaleString("pt-BR") +
      " de " + f.medidas.total.toLocaleString("pt-BR") + " obras com tamanho medido · boas para o telão: " + f.medidas.boas.toLocaleString("pt-BR") +
      " · ótimas: " + f.medidas.otimas.toLocaleString("pt-BR") + " · panorâmicas: " + f.medidas.panoramicas.toLocaleString("pt-BR");
    buscar(1);
  } catch(e) { alert(e.message); }
}
function aba(a) {
  document.getElementById("s-obras").style.display = a === "obras" ? "" : "none";
  document.getElementById("s-tab").style.display = a === "tab" ? "" : "none";
  document.getElementById("b-obras").className = a === "obras" ? "on" : "";
  document.getElementById("b-tab").className = a === "tab" ? "on" : "";
  if (a === "tab" && !document.getElementById("t-nome").options.length) carregarTabelas();
}
function pag(el, d, fn) {
  const n = Math.max(1, Math.ceil(d.total / d.por_pagina));
  document.getElementById(el).innerHTML = n < 2 ? "" :
    '<button ' + (d.pagina <= 1 ? "disabled" : "") + ' onclick="' + fn + '(' + (d.pagina - 1) + ')">‹</button>' +
    '<span class="info">página ' + d.pagina + ' de ' + n + '</span>' +
    '<button ' + (d.pagina >= n ? "disabled" : "") + ' onclick="' + fn + '(' + (d.pagina + 1) + ')">›</button>';
}
async function buscar(p) {
  const v = id => encodeURIComponent(document.getElementById(id).value);
  const d = await api("/api/consulta/obras?q=" + v("q") + "&status=" + v("f-status") + "&ala=" + v("f-ala") + "&fonte=" + v("f-fonte") + "&prop=" + v("f-prop") + "&site=" + (document.getElementById("f-site").checked ? "1" : "") + "&pagina=" + p);
  document.getElementById("i-obras").textContent = d.total.toLocaleString("pt-BR") + " obras encontradas";
  document.getElementById("obras").innerHTML = d.obras.map(o =>
    '<div class="ob" onclick="ficha(\\'' + esc(o.id).replace(/'/g, "\\\\'") + '\\')">' +
    (o.image_url ? '<img loading="lazy" referrerpolicy="no-referrer" src="' + esc(o.image_url) + '" onerror="this.style.visibility=\\'hidden\\'">' : '<img>') +
    '<div><b>' + esc(o.title) + '</b><span>' + esc((o.artist || "").split("\\n")[0]) + (o.date ? " · " + esc(o.date) : "") + '</span>' +
    '<br><span>' + esc(o.source) + '</span>' + (o.status ? '<span class="tag">' + esc(o.status) + '</span>' : '') +
    (o.ala_id ? '<span class="tag">' + esc(o.ala_id) + '</span>' : '') +
    (o.proporcao ? '<br><span>proporção ' + String(o.proporcao).replace(".", ",") + ' · telão ' + o.largura_telao_pct + '%</span>' : '') + '</div></div>').join("");
  pag("p-obras", d, "buscar"); window.scrollTo(0, 0);
}
async function ficha(id) {
  const o = await api("/api/consulta/obra/" + encodeURIComponent(id));
  document.getElementById("f-box").innerHTML =
    ((o.hd_url || o.image_url) ? '<img referrerpolicy="no-referrer" src="' + esc(o.hd_url || o.image_url) + '" onerror="this.remove()">' : '') +
    '<dl>' + Object.entries(o).filter(([k, v]) => v !== null && v !== "").map(([k, v]) =>
      '<dt>' + esc(k) + '</dt><dd>' + esc(typeof v === "object" ? JSON.stringify(v) : v) + '</dd>').join("") + '</dl>' +
    '<div class="pag"><button onclick="document.getElementById(\\'ficha\\').style.display=\\'none\\'">Fechar</button></div>';
  document.getElementById("ficha").style.display = "block"; document.getElementById("ficha").scrollTop = 0;
}
async function carregarTabelas() {
  const t = await api("/api/consulta/tabelas"); const s = document.getElementById("t-nome");
  t.forEach(x => s.add(new Option(x.tabela + (x.linhas_aprox === null ? "" : " (~" + x.linhas_aprox.toLocaleString("pt-BR") + ")"), x.tabela)));
  tabela(1);
}
async function tabela(p) {
  const n = document.getElementById("t-nome").value; if (!n) return;
  const d = await api("/api/consulta/tabela/" + encodeURIComponent(n) + "?q=" + encodeURIComponent(document.getElementById("t-q").value) + "&pagina=" + p);
  document.getElementById("i-tab").textContent = d.total.toLocaleString("pt-BR") + " linhas · colunas binárias omitidas";
  const cols = d.colunas.map(c => c.column_name);
  document.getElementById("tab").innerHTML = "<tr>" + cols.map(c => "<th>" + esc(c) + "</th>").join("") + "</tr>" +
    d.linhas.map(r => (n === "artworks" ? '<tr class="cl" onclick="ficha(\\'' + esc(r.id).replace(/'/g, "\\\\'") + '\\')">' : "<tr>") +
      cols.map(c => { const v = r[c]; const t = v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
        return '<td title="' + esc(t.slice(0, 500)) + '">' + esc(t.length > 120 ? t.slice(0, 120) + "…" : t) + "</td>"; }).join("") + "</tr>").join("");
  pag("p-tab", d, "tabela");
}
if (!ABERTA) { document.getElementById("fechada").style.display = ""; document.getElementById("login").style.display = "none"; }
else if (S) entrar();
</script></body></html>`;

module.exports = { montarConsulta };
