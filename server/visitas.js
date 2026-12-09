// server/visitas.js — Contador de visitas · GERMANUS.Art (v2, dez/2026)
// ─────────────────────────────────────────────────────────────────────────────
// Privacidade (LGPD/GDPR): NÃO armazena IP, user-agent nem endereço de origem
// completo. Cada visita é classificada na hora e só entram no banco contagens
// agregadas por dia: classe (pessoa / robô / você), país, origem, página de
// entrada, celular ou computador e idioma do navegador.
//
// Uma visita por navegador por dia (cookie anônimo de 24h, sem dado pessoal).
// O contador roda no navegador (App.jsx chama /api/visita), então robôs que não
// executam JavaScript — como os de pré-visualização de link — já não entravam.
// Os que executam (Googlebot, Bingbot, navegadores automatizados) agora são
// separados pelo user-agent e pelo sinal navigator.webdriver.
//
// "Você": abrir o /banco grava no navegador o cookie germ_dono (5 anos). Daí em
// diante as visitas daquele navegador ficam fora da contagem de pessoas.
//
// A tabela antiga (visitas_pais, total por país sem filtro) deixa de ser
// alimentada e aparece no /banco como histórico bruto.
//
// COMO LIGAR (1 linha no server.js, ANTES do app.get("*")):
//     require("./visitas").montarVisitas(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

// Nomes de país por código ISO-2 (os mais comuns; outros mostram o código)
const PAIS_NOME = {
  BR:"Brasil", PT:"Portugal", US:"Estados Unidos", GB:"Reino Unido", FR:"França",
  ES:"Espanha", IT:"Itália", DE:"Alemanha", NL:"Países Baixos", BE:"Bélgica",
  CH:"Suíça", AT:"Áustria", IE:"Irlanda", CA:"Canadá", MX:"México",
  AR:"Argentina", CL:"Chile", CO:"Colômbia", PE:"Peru", UY:"Uruguai",
  PY:"Paraguai", BO:"Bolívia", VE:"Venezuela", EC:"Equador",
  JP:"Japão", CN:"China", KR:"Coreia do Sul", IN:"Índia", RU:"Rússia",
  AU:"Austrália", NZ:"Nova Zelândia", ZA:"África do Sul", AO:"Angola",
  MZ:"Moçambique", CV:"Cabo Verde", PL:"Polônia", SE:"Suécia", NO:"Noruega",
  DK:"Dinamarca", FI:"Finlândia", GR:"Grécia", TR:"Turquia", IL:"Israel",
  AE:"Emirados Árabes", SA:"Arábia Saudita", EG:"Egito", MA:"Marrocos",
  CZ:"Tchéquia", HU:"Hungria", RO:"Romênia", UA:"Ucrânia",
  HK:"Hong Kong", SG:"Singapura", TW:"Taiwan", NP:"Nepal", NG:"Nigéria",
};
const FLAG = c => c && c.length === 2 && c !== "??"
  ? String.fromCodePoint(...[...c.toUpperCase()].map(x => 0x1F1E6 + x.charCodeAt(0) - 65))
  : "🌐";
const nomePais = c => c === "??" ? "Desconhecido" : (PAIS_NOME[c] || c);

const IDIOMA_NOME = {
  pt:"português", en:"inglês", es:"espanhol", fr:"francês", it:"italiano",
  de:"alemão", nl:"neerlandês", zh:"chinês", ja:"japonês", ko:"coreano",
  ru:"russo", "??":"não informado",
};

// ─── Classificação ───────────────────────────────────────────────────────────

// Robôs e ferramentas automáticas que executam JavaScript ou chamam a API direto.
const ROBO_RE = new RegExp([
  "bot\\b", "bot/", "crawl", "spider", "slurp", "scrap", "headless", "phantom",
  "puppeteer", "playwright", "selenium", "webdriver", "lighthouse", "pagespeed",
  "gtmetrix", "pingdom", "uptime", "monitor", "preview", "facebookexternalhit",
  "meta-external", "bytespider", "petalbot", "yandex", "baiduspider", "semrush",
  "ahrefs", "mj12", "dataforseo", "googleother", "google-inspectiontool",
  "applebot", "amazonbot", "gptbot", "chatgpt-user", "oai-searchbot",
  "claudebot", "claude-user", "claude-searchbot", "anthropic", "perplexity",
  "ccbot", "diffbot", "curl/", "wget", "python-", "python/", "go-http",
  "java/", "okhttp", "axios", "node-fetch", "undici", "httpclient", "libwww",
].join("|"), "i");

function ehRobo(ua, webdriver) {
  if (webdriver === "1") return true;
  if (!ua || ua.length < 25) return true;          // sem identificação de navegador
  if (!/mozilla|opera/i.test(ua)) return true;    // todo navegador real começa assim
  return ROBO_RE.test(ua);
}

// Origem conhecida pelo nome do site de onde a pessoa veio
const ORIGEM_POR_HOST = [
  [/(^|\.)gemini\.google\./, "gemini"],
  [/(^|\.)google\./,          "google"],
  [/(^|\.)bing\.com$/,        "bing"],
  [/(^|\.)duckduckgo\.com$/,  "duckduckgo"],
  [/(^|\.)yahoo\./,           "yahoo"],
  [/(^|\.)ecosia\.org$/,      "ecosia"],
  [/(^|\.)yandex\./,          "yandex"],
  [/(^|\.)instagram\.com$/,   "instagram"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.com$|(^|\.)fb\.me$/, "facebook"],
  [/(^|\.)tiktok\.com$/,      "tiktok"],
  [/(^|\.)threads\.(net|com)$/, "threads"],
  [/^t\.co$|(^|\.)x\.com$|(^|\.)twitter\.com$/, "x"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, "linkedin"],
  [/(^|\.)youtube\.com$|^youtu\.be$/, "youtube"],
  [/(^|\.)pinterest\./,       "pinterest"],
  [/(^|\.)reddit\.com$/,      "reddit"],
  [/whatsapp\.com$|^wa\.me$/, "whatsapp"],
  [/(^|\.)chatgpt\.com$|chat\.openai\.com$/, "chatgpt"],
  [/(^|\.)perplexity\.ai$/,   "perplexity"],
  [/(^|\.)claude\.ai$/,       "claude"],
  [/copilot\.microsoft\.com$/, "copilot"],
  [/(^|\.)germanus\.art$|railway\.app$|^localhost$/, "direto"],
];

const ORIGEM_NOME = {
  direto:"Direto / sem origem", google:"Google", bing:"Bing", duckduckgo:"DuckDuckGo",
  yahoo:"Yahoo", ecosia:"Ecosia", yandex:"Yandex", instagram:"Instagram",
  facebook:"Facebook", tiktok:"TikTok", threads:"Threads", x:"X / Twitter",
  linkedin:"LinkedIn", youtube:"YouTube", pinterest:"Pinterest", reddit:"Reddit",
  whatsapp:"WhatsApp", chatgpt:"ChatGPT", perplexity:"Perplexity", claude:"Claude",
  gemini:"Gemini", copilot:"Copilot",
};

function classificarOrigem(ua, ref, utm) {
  // 1) Etiqueta explícita no link (?utm_source=tiktok) — a mais confiável
  const u = String(utm || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 30);
  if (u) {
    if (/^(ig|insta)/.test(u)) return "instagram";
    if (/^(fb|face)/.test(u)) return "facebook";
    if (/^(tt|tiktok)/.test(u)) return "tiktok";
    if (/^(wa|whats|zap)/.test(u)) return "whatsapp";
    return u;
  }
  // 2) Navegador interno dos aplicativos (muitas vezes não mandam o endereço de origem)
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS/.test(ua)) return "facebook";
  if (/BytedanceWebview|musical_ly|TikTok|ByteLocale/i.test(ua)) return "tiktok";
  if (/LinkedInApp/i.test(ua)) return "linkedin";
  if (/Barcelona/.test(ua)) return "threads";
  // 3) Site de onde a pessoa veio — só o nome do site; o resto do endereço é descartado
  let host = "";
  try { host = new URL(String(ref || "")).hostname.toLowerCase().replace(/^www\./, ""); } catch {}
  if (!host) return "direto";
  for (const [re, nome] of ORIGEM_POR_HOST) if (re.test(host)) return nome;
  return host.replace(/[^a-z0-9.-]/g, "").slice(0, 60) || "direto";
}

// Página de entrada: só os dois primeiros trechos do caminho (/exposicao/olhares)
function normalizarPagina(p) {
  const s = String(p || "/").split(/[?#]/)[0].toLowerCase();
  const partes = s.split("/").filter(Boolean).slice(0, 2)
    .map(x => { try { return decodeURIComponent(x); } catch { return x; } })
    .map(x => x.replace(/[^a-z0-9_-]/g, "").slice(0, 40))
    .filter(Boolean);
  return "/" + partes.join("/");
}

function idiomaDo(req) {
  const al = String(req.headers["accept-language"] || "").trim().toLowerCase();
  const m = al.match(/^([a-z]{2})/);
  return m ? m[1] : "??";
}

const dispositivoDo = ua => /Mobi|Android|iPhone|iPad|iPod/i.test(ua) ? "celular" : "computador";

// Data de hoje em São Paulo (YYYY-MM-DD)
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

// ─── Utilidades de requisição ────────────────────────────────────────────────

function lerCookie(req, nome) {
  const raw = req.headers.cookie || "";
  for (const par of raw.split(";")) {
    const [k, v] = par.trim().split("=");
    if (k === nome) return v;
  }
  return null;
}

function ipDoPedido(req) {
  const xff = (req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xff || req.socket?.remoteAddress || "";
}

// País pelo cabeçalho (custo zero); fallback API só se necessário
async function detectarPais(req) {
  const h = req.headers;
  const cab = h["cf-ipcountry"] || h["x-vercel-ip-country"] || h["x-country-code"];
  if (cab && cab.length === 2 && cab !== "XX") return cab.toUpperCase();

  // Fallback: geolocalização na hora. O IP é usado e descartado aqui mesmo.
  const ip = ipDoPedido(req);
  if (!ip || ip.startsWith("127.") || ip.startsWith("::1") || ip.startsWith("10.") || ip.startsWith("192.168.")) return null;
  try {
    const r = await fetch(`https://ipapi.co/${ip}/country/`, {
      signal: AbortSignal.timeout(2500),
      headers: { "User-Agent": "GermanusArt/1.0 (germanus.art)" },
    });
    if (r.ok) {
      const c = (await r.text()).trim();
      if (c.length === 2) return c.toUpperCase();
    }
  } catch {}
  return null;
}

// Marca este navegador como sendo do André (chamado ao abrir o /banco)
function marcarDono(res) {
  res.append("Set-Cookie", "germ_dono=1; Max-Age=157680000; Path=/; SameSite=Lax; Secure");
}

// ─── Rotas ───────────────────────────────────────────────────────────────────

function montarVisitas(app, pool) {
  pool.query(`
    CREATE TABLE IF NOT EXISTS visitas_dia (
      dia         DATE   NOT NULL,
      classe      TEXT   NOT NULL,   -- pessoa | robo | dono
      pais        TEXT   NOT NULL,
      origem      TEXT   NOT NULL,
      pagina      TEXT   NOT NULL,
      dispositivo TEXT   NOT NULL,   -- celular | computador
      idioma      TEXT   NOT NULL,
      n           BIGINT NOT NULL DEFAULT 0,
      PRIMARY KEY (dia, classe, pais, origem, pagina, dispositivo, idioma)
    )
  `).then(() => console.log("🌍 Visitas v2 — tabela pronta"))
    .catch(e => console.log("🌍 Visitas v2 — migração:", e.message));

  // Registro: chamado pelo frontend a cada carregamento de página.
  // Conta no máximo 1×/dia por navegador (cookie anônimo de 24h).
  app.get("/api/visita", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const hoje = hojeSP();
      if (lerCookie(req, "germ_v") === hoje) return res.json({ ok: true, contado: false });

      const ua = String(req.headers["user-agent"] || "");
      const classe = lerCookie(req, "germ_dono") === "1" ? "dono"
                   : ehRobo(ua, String(req.query.w || "")) ? "robo"
                   : "pessoa";
      const pais   = (await detectarPais(req)) || "??";
      const origem = classe === "robo" ? "-" : classificarOrigem(ua, req.query.r, req.query.u);
      const pagina = classe === "robo" ? "-" : normalizarPagina(req.query.p);

      await pool.query(`
        INSERT INTO visitas_dia (dia, classe, pais, origem, pagina, dispositivo, idioma, n)
        VALUES ($1, $2, $3, $4, $5, $6, $7, 1)
        ON CONFLICT (dia, classe, pais, origem, pagina, dispositivo, idioma)
        DO UPDATE SET n = visitas_dia.n + 1
      `, [hoje, classe, pais, origem, pagina, dispositivoDo(ua), idiomaDo(req)]);

      res.append("Set-Cookie", `germ_v=${hoje}; Max-Age=86400; Path=/; SameSite=Lax`);
      res.json({ ok: true, contado: true });
    } catch (e) {
      res.json({ ok: false }); // nunca quebra a navegação por causa do contador
    }
  });

  // JSON dos números (só pessoas, por país) — ?dias=30
  app.get("/api/visitas", async (req, res) => {
    try {
      const dias = diasValidos(req.query.dias);
      const r = await pool.query(`
        SELECT pais, SUM(n)::int AS total FROM visitas_dia
        WHERE classe = 'pessoa' AND dia > (NOW() AT TIME ZONE 'America/Sao_Paulo')::date - $1::int
        GROUP BY pais ORDER BY total DESC`, [dias]);
      const paises = r.rows.map(x => ({ pais: x.pais, nome: nomePais(x.pais), flag: FLAG(x.pais), total: x.total }));
      res.json({ dias, total: paises.reduce((s, l) => s + l.total, 0), paises });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  console.log("🌍 Visitas v2 montado — /api/visita (registro) e /api/visitas (dados)");
}

const diasValidos = d => [7, 30, 90, 365].includes(parseInt(d, 10)) ? parseInt(d, 10) : 30;

// ─── Painel para o /banco ────────────────────────────────────────────────────

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const fmt = n => Number(n).toLocaleString("pt-PT");

function tabela(titulo, colunas, linhas, vazio = "Ainda sem visitas neste período.") {
  const th = colunas.map((c, i) => `<th${i ? ' style="text-align:right"' : ""}>${c}</th>`).join("");
  const corpo = linhas.length ? linhas.join("")
    : `<tr><td colspan="${colunas.length}" style="padding:10px 12px;color:#555">${vazio}</td></tr>`;
  return `<h2>${titulo}</h2><table><thead><tr>${th}</tr></thead><tbody>${corpo}</tbody></table>`;
}

function linha(rotulo, n, total) {
  const pct = total > 0 ? (n / total * 100).toFixed(1) : "0.0";
  return `<tr>
    <td style="padding:6px 12px;color:#e0e0e0">${rotulo}</td>
    <td style="padding:6px 12px;text-align:right;color:#aaa">${fmt(n)}</td>
    <td style="padding:6px 12px;text-align:right;color:#666;font-size:11px">${pct}%</td>
  </tr>`;
}

async function painelVisitasHTML(pool, diasPedido) {
  const dias = diasValidos(diasPedido);
  const filtro = `dia > (NOW() AT TIME ZONE 'America/Sao_Paulo')::date - $1::int`;
  const q = (sql) => pool.query(sql, [dias]).then(r => r.rows).catch(() => []);

  const [classes, porDia, porOrigem, porPais, porIdioma, porPagina, robosPais, disp] = await Promise.all([
    q(`SELECT classe, SUM(n)::int AS n FROM visitas_dia WHERE ${filtro} GROUP BY classe`),
    q(`SELECT to_char(dia,'DD/MM') AS d, dia, SUM(n)::int AS n FROM visitas_dia
       WHERE classe='pessoa' AND dia > (NOW() AT TIME ZONE 'America/Sao_Paulo')::date - LEAST($1::int, 30)
       GROUP BY dia ORDER BY dia`),
    q(`SELECT origem, SUM(n)::int AS n FROM visitas_dia WHERE classe='pessoa' AND ${filtro} GROUP BY origem ORDER BY n DESC LIMIT 25`),
    q(`SELECT pais, SUM(n)::int AS n FROM visitas_dia WHERE classe='pessoa' AND ${filtro} GROUP BY pais ORDER BY n DESC LIMIT 40`),
    q(`SELECT idioma, SUM(n)::int AS n FROM visitas_dia WHERE classe='pessoa' AND ${filtro} GROUP BY idioma ORDER BY n DESC LIMIT 12`),
    q(`SELECT pagina, SUM(n)::int AS n FROM visitas_dia WHERE classe='pessoa' AND ${filtro} GROUP BY pagina ORDER BY n DESC LIMIT 12`),
    q(`SELECT pais, SUM(n)::int AS n FROM visitas_dia WHERE classe='robo' AND ${filtro} GROUP BY pais ORDER BY n DESC LIMIT 20`),
    q(`SELECT dispositivo, SUM(n)::int AS n FROM visitas_dia WHERE classe='pessoa' AND ${filtro} GROUP BY dispositivo`),
  ]);

  const c = Object.fromEntries(classes.map(r => [r.classe, r.n]));
  const pessoas = c.pessoa || 0, robos = c.robo || 0, dono = c.dono || 0;
  const celular = (disp.find(r => r.dispositivo === "celular") || {}).n || 0;
  const pctCel  = pessoas > 0 ? Math.round(celular / pessoas * 100) : 0;

  // Barras por dia (só pessoas)
  const maxDia = Math.max(1, ...porDia.map(r => r.n));
  const barras = porDia.map(r => `
    <div title="${r.d}: ${r.n}" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;min-width:6px">
      <div style="width:100%;max-width:18px;height:${Math.max(2, Math.round(r.n / maxDia * 90))}px;background:#1D9E75;border-radius:2px 2px 0 0"></div>
    </div>`).join("");
  const rotDia = porDia.length
    ? `<div style="display:flex;justify-content:space-between;color:#555;font-size:10px;margin-top:4px"><span>${porDia[0].d}</span><span>máx. ${maxDia}/dia</span><span>${porDia[porDia.length - 1].d}</span></div>`
    : "";

  const seletor = [7, 30, 90, 365].map(d => d === dias
    ? `<b style="color:#e0e0e0">${d} dias</b>`
    : `<a href="/banco?dias=${d}#visitas">${d} dias</a>`).join(" &nbsp;·&nbsp; ");

  return `
<h2 id="visitas" style="margin-top:8px">visitas · últimos ${dias} dias</h2>
<p class="sub" style="margin-bottom:14px">${seletor}<br>
Contagem só de pessoas: robôs e as suas visitas ficam de fora (este navegador já está marcado como seu).
Cada navegador conta uma vez por dia.</p>

<div class="cards">
  <div class="card g"><div class="v">${fmt(pessoas)}</div><div class="l">pessoas</div></div>
  <div class="card r"><div class="v">${fmt(robos)}</div><div class="l">robôs filtrados</div></div>
  <div class="card b"><div class="v">${fmt(dono)}</div><div class="l">suas visitas</div></div>
  <div class="card a"><div class="v">${pctCel}%</div><div class="l">no celular</div></div>
</div>

<h2>pessoas por dia${dias > 30 ? " (últimos 30)" : ""}</h2>
<div style="background:#141414;border:1px solid #222;border-radius:10px;padding:14px 16px 10px;margin-bottom:28px">
  ${porDia.length ? `<div style="display:flex;gap:3px;align-items:flex-end;height:92px">${barras}</div>${rotDia}`
                  : '<span style="color:#555;font-size:13px">Ainda sem visitas neste período.</span>'}
</div>

${tabela("de onde vieram", ["Origem", "Pessoas", "%"],
  porOrigem.map(r => linha(esc(ORIGEM_NOME[r.origem] || r.origem), r.n, pessoas)))}

${tabela("pessoas por país", ["País", "Pessoas", "%"],
  porPais.map(r => linha(`${FLAG(r.pais)} ${esc(nomePais(r.pais))}`, r.n, pessoas)))}

${tabela("idioma do navegador", ["Idioma", "Pessoas", "%"],
  porIdioma.map(r => linha(esc(IDIOMA_NOME[r.idioma] || r.idioma), r.n, pessoas)))}

${tabela("página de entrada", ["Página", "Pessoas", "%"],
  porPagina.map(r => linha(`<code style="color:#ccc">${esc(r.pagina)}</code>`, r.n, pessoas)))}

<details style="margin-bottom:28px">
  <summary style="cursor:pointer;color:#666;font-size:12px;margin-bottom:10px">Robôs filtrados, por país</summary>
  ${tabela("robôs por país", ["País", "Carregamentos", "%"],
    robosPais.map(r => linha(`${FLAG(r.pais)} ${esc(nomePais(r.pais))}`, r.n, robos)), "Nenhum robô neste período.")}
</details>`;
}

// Histórico bruto da v1 (sem filtro de robôs), para comparação
async function historicoBrutoHTML(pool) {
  try {
    const r = await pool.query(`SELECT pais, total, atualizado FROM visitas_pais ORDER BY total DESC LIMIT 60`);
    if (!r.rows.length) return "";
    const total = r.rows.reduce((s, x) => s + parseInt(x.total, 10), 0);
    const ult = Math.max(...r.rows.map(x => parseInt(x.atualizado, 10) || 0));
    const ate = ult ? new Date(ult * 1000).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
    return `
<details style="margin-bottom:28px">
  <summary style="cursor:pointer;color:#666;font-size:12px;margin-bottom:10px">Histórico bruto, sem filtro de robôs · ${fmt(total)} visitas até ${ate}</summary>
  ${tabela("contagem antiga por país", ["País", "Visitas", "%"],
    r.rows.map(x => linha(`${FLAG(x.pais)} ${esc(nomePais(x.pais))}`, parseInt(x.total, 10), total)))}
</details>`;
  } catch { return ""; }
}

module.exports = {
  montarVisitas, marcarDono, painelVisitasHTML, historicoBrutoHTML,
  PAIS_NOME, FLAG,
  // expostos para teste
  ehRobo, classificarOrigem, normalizarPagina,
};
