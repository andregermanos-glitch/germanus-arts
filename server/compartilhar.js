// server/compartilhar.js — Compartilhamento das exposições · GERMANUS.Art
// ─────────────────────────────────────────────────────────────────────────────
// Cada exposição ganha um endereço próprio: /exposicao/<slug>
//
// Quando esse endereço é colado no WhatsApp, Facebook, LinkedIn, X, Telegram…,
// o robô da rede lê as etiquetas Open Graph que este módulo injeta no index.html
// e monta o cartão de pré-visualização: imagem com as obras da exposição, título,
// abertura do texto curatorial e a marca. O visitante comum recebe o mesmo
// index.html e o site abre direto na sala da exposição.
//
// Imagens geradas aqui (JPEG, em cache na memória):
//   /og/exposicao/<slug>/cartao.jpg?lang=pt     1200×630  — pré-visualização do link
//   /og/exposicao/<slug>/vertical.jpg?lang=pt   1080×1920 — Stories / Status, com o texto
//
// Se o renderizador não carregar, o site segue normal: o cartão cai para a
// imagem da primeira obra e as etiquetas continuam saindo.
//
// COMO LIGAR (1 linha no server.js, ANTES do app.get("*")):
//     require("./compartilhar").montarCompartilhar(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const fs     = require("fs");
const path   = require("path");
const crypto = require("crypto");

let Resvg = null, opentype = null, jpeg = null;
try { ({ Resvg } = require("@resvg/resvg-js")); } catch (e) { console.log("🔗 Compartilhar — renderizador indisponível:", e.message); }
try { opentype = require("opentype.js"); } catch (e) { console.log("🔗 Compartilhar — opentype indisponível:", e.message); }
try { jpeg = require("jpeg-js"); } catch (e) { console.log("🔗 Compartilhar — jpeg-js indisponível:", e.message); }

const IDIOMAS = ["pt", "en", "fr", "es", "it", "de"];
const LOCALE  = { pt:"pt_BR", en:"en_US", fr:"fr_FR", es:"es_ES", it:"it_IT", de:"de_DE" };
const HTML_LANG = { pt:"pt-BR", en:"en-US", fr:"fr-FR", es:"es-ES", it:"it-IT", de:"de-DE" };

const ROT = {
  pt: { curador:"Curador", expo:"Exposição",  obras:n => `${n} obras`,  de:"uma exposição GERMANUS.Art" },
  en: { curador:"Curator", expo:"Exhibition", obras:n => `${n} works`,  de:"an exhibition at GERMANUS.Art" },
  fr: { curador:"Commissaire", expo:"Exposition", obras:n => `${n} œuvres`, de:"une exposition GERMANUS.Art" },
  es: { curador:"Curador", expo:"Exposición", obras:n => `${n} obras`,  de:"una exposición de GERMANUS.Art" },
  it: { curador:"Curatore", expo:"Mostra",     obras:n => `${n} opere`,  de:"una mostra di GERMANUS.Art" },
  de: { curador:"Kurator", expo:"Ausstellung", obras:n => `${n} Werke`, de:"eine Ausstellung von GERMANUS.Art" },
};

// ─── Fontes (lidas dos pacotes npm — nada binário no repositório) ────────────
// O logo usa Verdana no navegador. Verdana não pode ser distribuída no servidor;
// a substituta mais próxima de licença livre é a DejaVu Sans (família Bitstream Vera).
// Se existir public/marca-cartao.png (o logo exportado, fundo transparente), ele é
// usado no lugar do logo composto — fidelidade total à marca.
function fonteDe(pacote, rel) {
  try { const f = path.join(path.dirname(require.resolve(`${pacote}/package.json`)), rel); return fs.existsSync(f) ? f : null; }
  catch { return null; }
}
const CG = "@expo-google-fonts/cormorant-garamond";
const ARQ = {
  serif:      fonteDe(CG, "400Regular/CormorantGaramond_400Regular.ttf"),
  serifIt:    fonteDe(CG, "400Regular_Italic/CormorantGaramond_400Regular_Italic.ttf"),
  serifSemiIt:fonteDe(CG, "600SemiBold_Italic/CormorantGaramond_600SemiBold_Italic.ttf"),
  serifBold:  fonteDe(CG, "700Bold/CormorantGaramond_700Bold.ttf"),
  sans:       fonteDe("dejavu-fonts-ttf", "ttf/DejaVuSans.ttf"),
  sansBold:   fonteDe("dejavu-fonts-ttf", "ttf/DejaVuSans-Bold.ttf"),
};
const FONT_FILES = Object.values(ARQ).filter(Boolean);

// Métricas, para medir e quebrar linhas
const MET = {};
if (opentype) for (const [k, f] of Object.entries(ARQ)) {
  if (!f) continue;
  try { const b = fs.readFileSync(f); MET[k] = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
  catch (e) { console.log("🔗 Compartilhar — fonte", k, e.message); }
}
function largura(texto, fonte, tam, espac = 0) {
  const m = MET[fonte];
  const s = String(texto || "");
  const cs = [...s];
  if (!m) return cs.length * tam * 0.55 + cs.length * espac;
  // Soma direta das larguras e do kerning (sem o motor de substituições do opentype,
  // que não aceita algumas tabelas da DejaVu)
  const k = tam / m.unitsPerEm;
  let w = 0, ant = null;
  for (const ch of cs) {
    const g = m.charToGlyph(ch);
    if (ant) { try { w += m.getKerningValue(ant, g) * k; } catch {} }
    w += (g.advanceWidth || 0) * k;
    ant = g;
  }
  return w + cs.length * espac;
}
function quebrar(texto, fonte, tam, max) {
  const linhas = [];
  for (const par of String(texto || "").split(/\n/)) {
    const palavras = par.split(/\s+/).filter(Boolean);
    let atual = "";
    for (const p of palavras) {
      const t = atual ? atual + " " + p : p;
      if (atual && largura(t, fonte, tam) > max) { linhas.push(atual); atual = p; }
      else atual = t;
    }
    if (atual) linhas.push(atual);
  }
  return linhas;
}

const MARCA_PNG = [path.join(__dirname, "../public/marca-cartao.png"), path.join(__dirname, "../dist/marca-cartao.png")]
  .find(f => { try { return fs.existsSync(f); } catch { return false; } });
let marcaPng = null; // { uri, w, h }
if (MARCA_PNG) try {
  const b = fs.readFileSync(MARCA_PNG);
  const d = dimensoes(b);
  if (d) marcaPng = { uri: "data:image/png;base64," + b.toString("base64"), w: d.w, h: d.h };
} catch {}

// ─── Utilidades ──────────────────────────────────────────────────────────────
function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const tit = (c, L) => c?.[`titulo_${L}`] || c?.titulo_en || c?.titulo_pt || "";
const txt = (c, L) => c?.[`texto_${L}`]  || c?.texto_en  || c?.texto_pt  || "";
const paragrafos = t => String(t || "").split(/\n\s*\n/).map(p => p.replace(/\s+/g, " ").trim()).filter(Boolean);

function resumo(t, max) {
  const p = paragrafos(t)[0] || "";
  if (p.length <= max) return p;
  const corte = p.slice(0, max);
  const fim = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("? "), corte.lastIndexOf("! "));
  if (fim > max * 0.55) return corte.slice(0, fim + 1);
  return corte.slice(0, corte.lastIndexOf(" ")).replace(/[,;:—–-]+$/, "") + "…";
}
const idioma = q => (IDIOMAS.includes(String(q || "")) ? String(q) : "pt");

// Largura e altura a partir do cabeçalho do arquivo (JPEG, PNG, GIF, WebP)
function dimensoes(b) {
  try {
    if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), tipo: "png" };
    if (b[0] === 0x47 && b[1] === 0x49) return { w: b.readUInt16LE(6), h: b.readUInt16LE(8), tipo: "gif" };
    if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
      const f = b.toString("ascii", 12, 16);
      if (f === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, tipo: "webp" };
      if (f === "VP8L") { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1, tipo: "webp" }; }
      if (f === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), tipo: "webp" };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
          return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5), tipo: "jpeg" };
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch {}
  return null;
}
const MIME = { jpeg:"image/jpeg", png:"image/png", gif:"image/gif", webp:"image/webp" };

function svgParaJpeg(svg, qualidade = 86) {
  const r = new Resvg(svg, {
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: "Cormorant Garamond" },
    imageRendering: 0, shapeRendering: 2, textRendering: 1,
  }).render();
  return jpeg.encode({ data: r.pixels, width: r.width, height: r.height }, qualidade).data;
}

// ─── Miniaturas das obras (baixadas uma vez, reduzidas e guardadas) ──────────
const MINI = new Map();          // url → { uri, w, h }
const MINI_MAX = 160;
async function miniatura(url, lado = 820) {
  if (!url) return null;
  if (MINI.has(url)) return MINI.get(url);
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    const r = await fetch(url, { signal: ctl.signal, redirect: "follow",
      headers: { "User-Agent": "GERMANUS.Art/1.0 (+https://germanus.art)", "Accept": "image/*" } });
    clearTimeout(t);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const b = Buffer.from(await r.arrayBuffer());
    const d = dimensoes(b);
    if (!d || !d.w || !d.h) throw new Error("formato não reconhecido");
    const k = Math.min(1, lado / Math.max(d.w, d.h));
    const w = Math.max(1, Math.round(d.w * k)), h = Math.max(1, Math.round(d.h * k));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}">
      <rect width="${w}" height="${h}" fill="#ffffff"/>
      <image width="${w}" height="${h}" preserveAspectRatio="none" xlink:href="data:${MIME[d.tipo]};base64,${b.toString("base64")}"/></svg>`;
    const out = svgParaJpeg(svg, 88);
    const mini = { uri: "data:image/jpeg;base64," + Buffer.from(out).toString("base64"), w, h };
    if (MINI.size >= MINI_MAX) MINI.delete(MINI.keys().next().value);
    MINI.set(url, mini);
    return mini;
  } catch (e) {
    console.log("🔗 Compartilhar — miniatura falhou:", String(url).slice(0, 90), e.message);
    MINI.set(url, null);
    setTimeout(() => { if (MINI.get(url) === null) MINI.delete(url); }, 10 * 60 * 1000);
    return null;
  }
}
async function miniaturas(obras, quantas) {
  const out = [];
  for (let i = 0; i < obras.length && out.length < quantas; i += 4) {
    const lote = await Promise.all(obras.slice(i, i + 4).map(o => miniatura(o.imageUrl)));
    for (const m of lote) if (m && out.length < quantas) out.push(m);
  }
  return out;
}

// ─── Desenho ─────────────────────────────────────────────────────────────────
const SOMBRA = `<filter id="sombra" x="-15%" y="-15%" width="130%" height="140%">
  <feDropShadow dx="0" dy="7" stdDeviation="9" flood-color="#000000" flood-opacity="0.20"/></filter>`;

function quadro(m, x, y, w, h) {
  return `<g filter="url(#sombra)"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff"/></g>
  <image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" xlink:href="${m.uri}"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#e2ddd3" stroke-width="1"/>`;
}

// O logo como no site: GERMANUS (Verdana, caixa-alta, .04em) · ponto azul · Art vermelho.
// Proporções do componente Logo: 40 / 68 / 44.
function logo(n, x, base, alinhar = "start") {
  if (marcaPng) {
    const h = n * 1.75, w = h * marcaPng.w / marcaPng.h;
    const x0 = alinhar === "end" ? x - w : alinhar === "middle" ? x - w / 2 : x;
    return { svg: `<image x="${x0}" y="${base - h * 0.78}" width="${w}" height="${h}" xlink:href="${marcaPng.uri}"/>`, w };
  }
  const d = n * 68 / 40, a = n * 44 / 40;
  const e1 = n * 0.04, e3 = -a * 0.02;
  const w1 = largura("GERMANUS", "sansBold", n, e1);
  const w2 = largura(".", "serifBold", d) + 2;
  const w3 = largura("Art", "serifBold", a, e3);
  const w = w1 + w2 + w3;
  const x0 = alinhar === "end" ? x - w : alinhar === "middle" ? x - w / 2 : x;
  return { w, svg:
    `<text x="${x0}" y="${base}" font-family="DejaVu Sans" font-weight="700" font-size="${n}" letter-spacing="${e1}" fill="#111111">GERMANUS</text>` +
    `<text x="${x0 + w1 + 1}" y="${base}" font-family="Cormorant Garamond" font-weight="700" font-size="${d}" fill="#1545c7">.</text>` +
    `<text x="${x0 + w1 + w2}" y="${base}" font-family="Cormorant Garamond" font-weight="700" font-size="${a}" letter-spacing="${e3}" fill="#d41515">Art</text>` };
}

function ajustarTam(texto, fonte, tam, max, min) {
  let t = tam;
  while (t > min && largura(texto, fonte, t) > max) t -= 2;
  return t;
}

// 1200×630 — parede com as primeiras obras, faixa branca com título e marca
async function cartao(d, L) {
  const W = 1200, H = 630, FAIXA = 150, PAREDE = H - FAIXA;
  const ms = await miniaturas(d.obras, 6);
  const mg = 60, gap = 28, maxH = PAREDE - 84, dispW = W - 2 * mg;

  let esc_ = [], h = 0;
  for (let n = Math.min(5, ms.length); n >= 1; n--) {
    const s = ms.slice(0, n);
    const soma = s.reduce((a, m) => a + m.w / m.h, 0);
    const hh = Math.min(maxH, (dispW - gap * (n - 1)) / soma);
    if (hh >= 290 || n === 1) { esc_ = s; h = hh; break; }
  }
  let obras = "";
  if (esc_.length) {
    const ws = esc_.map(m => h * m.w / m.h);
    const total = ws.reduce((a, b) => a + b, 0) + gap * (esc_.length - 1);
    let x = (W - total) / 2;
    const y = (PAREDE - h) / 2 + 6;
    esc_.forEach((m, i) => { obras += quadro(m, x, y, ws[i], h); x += ws[i] + gap; });
  }

  const R = ROT[L] || ROT.pt;
  const titulo = tit(d.c, L);
  const marca = logo(25, W - mg, PAREDE + 96, "end");
  const tamT = ajustarTam(titulo, "serifBold", 62, W - 2 * mg - marca.w - 50, 34);
  const rotulo = `${R.expo} · ${R.obras(d.n)}`.toUpperCase();

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${SOMBRA}</defs>
  <rect width="${W}" height="${H}" fill="#f4f1ea"/>
  ${obras}
  <rect x="0" y="${PAREDE}" width="${W}" height="${FAIXA}" fill="#ffffff"/>
  <rect x="0" y="${PAREDE}" width="${W}" height="1" fill="#e8e4dc"/>
  <text x="${mg}" y="${PAREDE + 50}" font-family="DejaVu Sans" font-size="13" letter-spacing="2.6" fill="#a39d92">${esc(rotulo)}</text>
  <text x="${mg - 2}" y="${PAREDE + 108}" font-family="Cormorant Garamond" font-weight="700" font-size="${tamT}" fill="#0a0a0a">${esc(titulo)}</text>
  ${marca.svg}
</svg>`;
  return svgParaJpeg(svg, 84);
}

// Mosaico justificado (linhas de mesma largura), escolhido para ocupar o espaço
function mosaico(ms, x0, y0, W, Hmax, gap) {
  const padroes = [[1],[2],[3],[1,2],[2,1],[2,2],[2,3],[3,2],[3,3],[1,2,2],[2,2,2],[2,3,2]];
  let melhor = null;
  for (const p of padroes) {
    const nec = p.reduce((a, b) => a + b, 0);
    if (nec > ms.length) continue;
    let i = 0; const linhas = [];
    for (const k of p) { const s = ms.slice(i, i + k); i += k;
      const soma = s.reduce((a, m) => a + m.w / m.h, 0);
      linhas.push({ s, h: (W - gap * (k - 1)) / soma }); }
    if (linhas.some(l => l.h > 640)) continue;               // nenhuma obra gigante sozinha
    const tot = linhas.reduce((a, l) => a + l.h, 0) + gap * (linhas.length - 1);
    const k = Math.min(1, Hmax / tot);
    const area = (tot * k) * (W * k) / (W * Hmax);
    const nota = area + nec * 0.015;
    if (!melhor || nota > melhor.nota) melhor = { linhas, k, tot, nota };
  }
  if (!melhor) return { svg: "", h: 0 };
  const { linhas, k } = melhor;
  const g = gap * k, Wk = W * k, xi = x0 + (W - Wk) / 2;
  let y = y0, svg = "";
  for (const l of linhas) {
    const h = l.h * k; let x = xi;
    for (const m of l.s) { const w = h * m.w / m.h; svg += quadro(m, x, y, w, h); x += w + g; }
    y += h + g;
  }
  return { svg, h: y - g - y0 };
}

// 1080×1920 — para Stories e Status: marca, título, obras e o texto curatorial
async function vertical(d, L, host) {
  const W = 1080, H = 1920, mg = 90, larg = W - 2 * mg;
  const R = ROT[L] || ROT.pt;
  const titulo = tit(d.c, L);
  const pars = paragrafos(txt(d.c, L));
  const abertura = pars[0] || "";
  const fecho = pars.length > 1 && pars[pars.length - 1].length <= 90 ? pars[pars.length - 1] : "";

  let tamTx = 40, linhas = quebrar(abertura, "serifIt", tamTx, larg);
  while (linhas.length > 9 && tamTx > 32) { tamTx -= 2; linhas = quebrar(abertura, "serifIt", tamTx, larg); }
  if (linhas.length > 10) { linhas = linhas.slice(0, 10); linhas[9] = linhas[9].replace(/[\s,;:.]*$/, "") + "…"; }
  const lh = Math.round(tamTx * 1.42);
  const fLinhas = fecho ? quebrar(fecho, "serifSemiIt", tamTx + 2, larg) : [];

  const marca = logo(40, W / 2, 200, "middle");
  const tamT = ajustarTam(titulo, "serifBold", 132, larg, 64);
  const rotulo = `${R.expo} · ${R.obras(d.n)}`.toUpperCase();

  const rodapeY = H - 120;
  const blocoTx = linhas.length * lh + (fLinhas.length ? 34 + fLinhas.length * lh : 0);
  const yTitulo = 322 + 30 + tamT * 0.82;
  const curador = d.c.curador ? String(d.c.curador) : "";
  const yCurador = yTitulo + 62;
  const rotCur = `${R.curador}`.toUpperCase();
  const tamCur = 30, espRot = 4;
  const wRot = largura(rotCur, "sans", 17, espRot), wNome = largura(curador, "serifIt", tamCur);
  const xCur = (W - (wRot + 14 + wNome)) / 2;
  const linhaCurador = curador ? `
  <text x="${xCur}" y="${yCurador}" font-family="DejaVu Sans" font-size="17" letter-spacing="${espRot}" fill="#a39d92">${esc(rotCur)}</text>
  <text x="${xCur + wRot + 14}" y="${yCurador}" font-family="Cormorant Garamond" font-style="italic" font-size="${tamCur}" fill="#2a2a2a">${esc(curador)}</text>` : "";
  const topoMos = curador ? yCurador + 48 : 520, baseMos = rodapeY - 90 - blocoTx - 70;
  const ms = await miniaturas(d.obras, 7);
  const mos = mosaico(ms, mg, topoMos, larg, Math.max(200, baseMos - topoMos), 22);
  const yTx = topoMos + mos.h + 80 + tamTx;

  let tx = "";
  linhas.forEach((l, i) => { tx += `<text x="${mg}" y="${yTx + i * lh}" font-family="Cormorant Garamond" font-style="italic" font-size="${tamTx}" fill="#2e2e2e">${esc(l)}</text>`; });
  const yF = yTx + linhas.length * lh + 34;
  fLinhas.forEach((l, i) => { tx += `<text x="${mg}" y="${yF + i * lh}" font-family="Cormorant Garamond" font-style="italic" font-weight="600" font-size="${tamTx + 2}" fill="#0a0a0a">${esc(l)}</text>`; });

  const endereco = `${host}/exposicao/${d.c.slug}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${SOMBRA}</defs>
  <rect width="${W}" height="${H}" fill="#f4f1ea"/>
  ${marca.svg}
  <text x="${W / 2}" y="322" text-anchor="middle" font-family="DejaVu Sans" font-size="21" letter-spacing="5" fill="#a39d92">${esc(rotulo)}</text>
  <text x="${W / 2}" y="${yTitulo}" text-anchor="middle" font-family="Cormorant Garamond" font-weight="700" font-size="${tamT}" fill="#0a0a0a">${esc(titulo)}</text>${linhaCurador}
  ${mos.svg}
  ${tx}
  <rect x="${W / 2 - 40}" y="${rodapeY - 52}" width="80" height="1" fill="#cfc8bb"/>
  <text x="${W / 2}" y="${rodapeY}" text-anchor="middle" font-family="DejaVu Sans" font-size="22" letter-spacing="1.5" fill="#8d877c">${esc(endereco)}</text>
</svg>`;
  return svgParaJpeg(svg, 85);
}

// ─── Dados ───────────────────────────────────────────────────────────────────
async function carregar(pool, slug) {
  const c = await pool.query(`SELECT * FROM colecoes WHERE slug = $1 AND publicada = TRUE`, [slug]);
  if (!c.rows[0]) return null;
  const o = await pool.query(`
    SELECT a.id, a.image_url FROM colecao_obras co JOIN artworks a ON a.id = co.obra_id
     WHERE co.colecao = $1 AND a.image_url IS NOT NULL AND a.image_url <> ''
     ORDER BY co.ordem, a.title`, [slug]);
  const obras = o.rows.map(r => ({ id: r.id, imageUrl: r.image_url }));
  const col = c.rows[0];
  const versao = crypto.createHash("sha1").update(JSON.stringify([
    IDIOMAS.map(L => [col[`titulo_${L}`], col[`texto_${L}`]]), col.curador || "", obras.slice(0, 8).map(x => x.imageUrl), obras.length,
  ])).digest("hex").slice(0, 10);
  return { c: col, obras, n: obras.length, versao };
}

// ─── Cache das imagens prontas ───────────────────────────────────────────────
const PRONTAS = new Map();   // chave → Buffer
const EM_CURSO = new Map();  // chave → Promise
async function imagemPronta(pool, slug, tipo, L, host) {
  const d = await carregar(pool, slug);
  if (!d) return { d: null };
  const chave = `${slug}|${tipo}|${L}|${d.versao}`;
  if (PRONTAS.has(chave)) return { d, buf: PRONTAS.get(chave) };
  if (!Resvg || !jpeg) return { d };
  if (!EM_CURSO.has(chave)) EM_CURSO.set(chave, (async () => {
    const buf = Buffer.from(tipo === "vertical" ? await vertical(d, L, host) : await cartao(d, L));
    if (PRONTAS.size > 60) PRONTAS.delete(PRONTAS.keys().next().value);
    PRONTAS.set(chave, buf);
    return buf;
  })().finally(() => EM_CURSO.delete(chave)));
  return { d, buf: await EM_CURSO.get(chave) };
}

// ─── index.html com as etiquetas da exposição ────────────────────────────────
const DIST_INDEX = path.join(__dirname, "../dist/index.html");
let indexCache = null;
function lerIndex() {
  if (indexCache) return indexCache;
  try { indexCache = fs.readFileSync(DIST_INDEX, "utf8"); return indexCache; } catch { return null; }
}

function etiquetas({ titulo, descricao, url, imagem, alt, L }) {
  const m = (p, v) => `<meta property="${p}" content="${esc(v)}" />`;
  const n = (p, v) => `<meta name="${p}" content="${esc(v)}" />`;
  return [
    `<link rel="canonical" href="${esc(url)}" />`,
    m("og:type", "website"), m("og:site_name", "GERMANUS.Art"), m("og:locale", LOCALE[L]),
    m("og:title", titulo), m("og:description", descricao), m("og:url", url),
    m("og:image", imagem), m("og:image:secure_url", imagem), m("og:image:type", "image/jpeg"),
    m("og:image:width", "1200"), m("og:image:height", "630"), m("og:image:alt", alt),
    n("twitter:card", "summary_large_image"), n("twitter:title", titulo),
    n("twitter:description", descricao), n("twitter:image", imagem), n("twitter:image:alt", alt),
  ].join("\n    ");
}

function montarCompartilhar(app, pool) {
  const base = req => (process.env.SITE_URL || `https://${req.get("host")}`).replace(/\/+$/, "");

  // Página da exposição (para pessoas e para os robôs das redes)
  app.get("/exposicao/:slug", async (req, res, next) => {
    const html = lerIndex();
    if (!html) return next();
    try {
      const L = idioma(req.query.lang);
      const d = await carregar(pool, req.params.slug);
      if (!d) return res.send(html);
      const R = ROT[L] || ROT.pt;
      const titulo = tit(d.c, L);
      const descricao = resumo(txt(d.c, L), 158) || `${titulo} — ${R.de}`;
      const b = base(req);
      // Canônico: o português sem ?lang (o endereço que está no sitemap); os outros idiomas com ?lang
      const urlDe = l => `${b}/exposicao/${encodeURIComponent(d.c.slug)}${l === "pt" ? "" : `?lang=${l}`}`;
      const url = urlDe(L);
      const comTexto = IDIOMAS.filter(l => d.c[`texto_${l}`]);
      const alternativas = comTexto.map(l => `<link rel="alternate" hreflang="${HTML_LANG[l]}" href="${esc(urlDe(l))}" />`)
        .concat(`<link rel="alternate" hreflang="x-default" href="${esc(urlDe("pt"))}" />`).join("\n    ");
      const imagem = `${b}/og/exposicao/${encodeURIComponent(d.c.slug)}/cartao.jpg?lang=${L}&v=${d.versao}`;
      const tags = etiquetas({ titulo: `${titulo} — ${R.expo} · GERMANUS.Art`, descricao, url, imagem,
                               alt: `${titulo} — ${R.de}`, L }) + "\n    " + alternativas;
      // Corpo para quem lê o HTML (o Google): o texto curatorial e as obras, com links.
      // O site abre por cima com a exposição, como sempre.
      let obrasEx = [];
      try {
        obrasEx = (await pool.query(`SELECT a.id, a.title, a.artist, a.date, a.image_url FROM colecao_obras co
          JOIN artworks a ON a.id = co.obra_id WHERE co.colecao = $1 AND a.image_url IS NOT NULL AND a.image_url <> ''
          ORDER BY co.ordem, a.title`, [d.c.slug])).rows;
      } catch {}
      const curto = a => String(a || "").replace(/\s*\([^)]*\)\s*/g, " ").trim();
      const paras = String(txt(d.c, L) || "").split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
      const sufixo = L === "pt" ? "" : `?lang=${L}`;
      const corpo = `<main style="max-width:760px;margin:0 auto;padding:24px 16px;font-family:Georgia,serif;color:#111">
<p><a href="/">GERMANUS.Art</a> · ${esc(R.expo)}</p>
<h1 style="font-size:32px">${esc(titulo)}</h1>
${d.c.curador ? `<p>${esc(d.c.curador)}</p>` : ""}
${paras.map(x => `<p>${esc(x)}</p>`).join("\n")}
<ol style="list-style:none;padding:0">${obrasEx.map(o => `<li style="margin:0 0 18px"><a href="/obra/${encodeURIComponent(o.id)}${sufixo}"><img src="${esc(o.image_url)}" alt="${esc(`${o.title} — ${curto(o.artist)}`)}" loading="lazy" style="max-width:240px;height:auto;display:block;margin:0 0 6px">${esc(o.title)}</a> — ${esc(curto(o.artist))}${o.date ? `, ${esc(o.date)}` : ""}</li>`).join("")}</ol>
</main>`;
      const jsonld = { "@context": "https://schema.org", "@type": "CollectionPage", name: titulo, url, inLanguage: HTML_LANG[L], description: descricao,
        mainEntity: { "@type": "ItemList", numberOfItems: obrasEx.length,
          itemListElement: obrasEx.map((o, i) => ({ "@type": "ListItem", position: i + 1, url: `${b}/obra/${encodeURIComponent(o.id)}`, name: o.title })) } };
      let out = html
        .replace(/<html lang="[^"]*"/, `<html lang="${HTML_LANG[L]}"`)
        .replace(/<title>[^<]*<\/title>/, `<title>${esc(titulo)} · GERMANUS.Art</title>`)
        .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(descricao)}" />`);
      out = out.includes('<meta charset="UTF-8" />')
        ? out.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${tags}`)
        : out.replace("<head>", `<head>\n    ${tags}`);
      out = out.replace("</head>", `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>\n</head>`)
        .replace('<div id="root"></div>', `<div id="root">${corpo}</div>`);
      res.set("Cache-Control", "public, max-age=300");
      res.send(out);
    } catch (e) {
      console.log("🔗 Compartilhar — página:", e.message);
      res.send(html);
    }
  });

  // Cartão (1200×630) e imagem vertical (1080×1920)
  app.get("/og/exposicao/:slug/:arquivo", async (req, res) => {
    const tipo = req.params.arquivo === "vertical.jpg" ? "vertical"
               : req.params.arquivo === "cartao.jpg"   ? "cartao" : null;
    if (!tipo) return res.status(404).end();
    try {
      const L = idioma(req.query.lang);
      const host = base(req).replace(/^https?:\/\//, "");
      const { d, buf } = await imagemPronta(pool, req.params.slug, tipo, L, host);
      if (!d) return res.status(404).end();
      if (!buf) return d.obras[0] ? res.redirect(302, d.obras[0].imageUrl) : res.status(404).end();
      res.set({ "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" });
      if (req.query.baixar) res.set("Content-Disposition", `attachment; filename="${d.c.slug}-germanus-art.jpg"`);
      res.send(buf);
    } catch (e) {
      console.log("🔗 Compartilhar — imagem:", e.message);
      res.status(500).end();
    }
  });

  // Aquecimento: prepara as miniaturas e os cartões das exposições publicadas,
  // para que o primeiro robô a pedir o cartão não espere o download das obras.
  setTimeout(async () => {
    if (!Resvg || !jpeg) return;
    try {
      const { rows } = await pool.query(`SELECT slug FROM colecoes WHERE publicada = TRUE ORDER BY ordem`);
      const host = (process.env.SITE_URL || "https://germanus.art").replace(/^https?:\/\//, "").replace(/\/+$/, "");
      for (const r of rows) for (const L of ["pt", "en"])
        await imagemPronta(pool, r.slug, "cartao", L, host).catch(() => {});
      console.log(`🔗 Compartilhar — ${rows.length} cartão(ões) de exposição prontos`);
    } catch (e) { console.log("🔗 Compartilhar — aquecimento:", e.message); }
  }, 90 * 1000);

  console.log(`🔗 Compartilhar — rotas prontas${Resvg && jpeg ? "" : " (sem renderizador: cartão = 1ª obra)"}`);
}

module.exports = { montarCompartilhar, _teste: { cartao, vertical, MINI } };
