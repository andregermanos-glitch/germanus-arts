// server/paginas_publicas.js — Endereços que o Google lê: uma página por obra e por sala
// ─────────────────────────────────────────────────────────────────────────────
//   /obra/<id>               — a ficha da obra, já escrita no HTML (título, autor, data,
//                              acervo, momento histórico, nota de procedência), com
//                              dados estruturados schema.org (VisualArtwork)
//   /<ala>/sala/<n>          — uma sala: as obras em ordem, com links para cada ficha
//   /sitemap.xml             — todas as obras visíveis + as salas das alas curadas
//   /robots.txt              — libera o site, tranca a administração e a API
//   /api/obra/<id>/lugar     — em que ala e sala a obra está (o site abre direto nela)
//
// O HTML é o mesmo index.html do site, com o conteúdo da página escrito dentro do
// <div id="root">. O robô lê esse conteúdo; o visitante vê o site abrir por cima,
// na sala da obra. Os endereços de núcleo e de momento ficam reservados para quando
// houver texto publicado (status = 'publicado' nas tabelas nucleos / momentos).
//
// COMO LIGAR (1 linha no server.js, ANTES do express.static e do app.get("*")):
//     require("./paginas_publicas").montarPaginasPublicas(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const fs   = require("fs");
const path = require("path");
const { sequenciaDaAla } = require("./galeria");

const NOMES = require("../src/alas_nomes.json").pt;
const ALAS = new Set(Object.keys(NOMES));
const DIST_INDEX = path.join(__dirname, "../dist/index.html");

let indexCache = null;
function lerIndex() {
  if (indexCache) return indexCache;
  try { indexCache = fs.readFileSync(DIST_INDEX, "utf8"); return indexCache; } catch { return null; }
}
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const base = req => (process.env.SITE_URL || `https://${req.get("host")}`).replace(/\/+$/, "");
const VISIVEL = `image_url IS NOT NULL AND image_url <> '' AND COALESCE(status,'publicada') = 'publicada'
                 AND ala_id IS NOT NULL AND ala_id <> 'entrada'`;

function semAutor(a) { return !a || /^(unknown|anonymous|anônimo|anonimo|anonyme|desconhecido)/i.test(a); }

// Escreve título, descrição, etiquetas e o conteúdo dentro do index.html
function montarHtml(html, { titulo, descricao, url, imagem, jsonld, corpo, anterior, proxima }) {
  const m = (p, v) => `<meta property="${p}" content="${esc(v)}" />`;
  const n = (p, v) => `<meta name="${p}" content="${esc(v)}" />`;
  const tags = [
    `<link rel="canonical" href="${esc(url)}" />`,
    anterior ? `<link rel="prev" href="${esc(anterior)}" />` : "",
    proxima ? `<link rel="next" href="${esc(proxima)}" />` : "",
    m("og:type", "website"), m("og:site_name", "GERMANUS.Art"), m("og:locale", "pt_BR"),
    m("og:title", titulo), m("og:description", descricao), m("og:url", url),
    imagem ? m("og:image", imagem) : "", n("twitter:card", "summary_large_image"),
    n("twitter:title", titulo), n("twitter:description", descricao), imagem ? n("twitter:image", imagem) : "",
    `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>`,
  ].filter(Boolean).join("\n    ");
  let out = html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(titulo)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(descricao)}" />`);
  out = out.includes('<meta charset="UTF-8" />')
    ? out.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${tags}`)
    : out.replace("<head>", `<head>\n    ${tags}`);
  return out.replace('<div id="root"></div>', `<div id="root">${corpo}</div>`);
}

const ESTILO = `style="max-width:760px;margin:0 auto;padding:24px 16px;font-family:Georgia,serif;color:#111"`;

async function lugarDaObra(pool, row) {
  try {
    const { paginas, curada } = await sequenciaDaAla(pool, row.ala_id, false);
    for (let p = 0; p < paginas.length; p++) {
      const i = paginas[p].findIndex(o => o.id === row.id);
      if (i >= 0) return { ala: row.ala_id, page: p, pos: i, sala: curada ? paginas[p][0].sala : p + 1, curada };
    }
  } catch {}
  return { ala: row.ala_id, page: null, pos: null, sala: null, curada: false };
}

async function momentoDe(pool, id) {
  if (!id) return null;
  try { const r = await pool.query(`SELECT id, nome, ano_ini, ano_fim FROM momentos WHERE id = $1`, [id]); return r.rows[0] || null; }
  catch { return null; }
}

function montarPaginasPublicas(app, pool) {
  // Ficha da obra
  app.get("/obra/:id", async (req, res, next) => {
    const html = lerIndex();
    if (!html) return next();
    try {
      const r = await pool.query(`SELECT * FROM artworks WHERE id = $1 AND ${VISIVEL}`, [req.params.id]);
      const o = r.rows[0];
      if (!o) return res.status(404).send(html);
      const b = base(req);
      const url = `${b}/obra/${encodeURIComponent(o.id)}`;
      const lugar = await lugarDaObra(pool, o);
      const mom = await momentoDe(pool, o.momento_id);
      const ala = NOMES[o.ala_id] || o.ala_id;
      const autor = semAutor(o.artist) ? "Autor desconhecido" : o.artist;
      const acervo = o.instituicao || o.museum || "";
      const nota = (o.nota_procedencia && (o.nota_procedencia.pt || Object.values(o.nota_procedencia)[0])) || "";
      const titulo = `${o.title} — ${autor} · GERMANUS.Art`;
      const descricao = [`${o.title}, ${autor}${o.date ? `, ${o.date}` : ""}.`, acervo ? `${acervo}.` : "",
        `Ala ${ala}${lugar.sala ? `, sala ${lugar.sala}` : ""} da GERMANUS.Art.`, mom ? `Momento histórico: ${mom.nome}.` : ""]
        .filter(Boolean).join(" ").slice(0, 300);
      const urlSala = lugar.sala && !o.so_busca ? `${b}/${o.ala_id}/sala/${lugar.sala}` : null;
      const jsonld = {
        "@context": "https://schema.org", "@type": "VisualArtwork", name: o.title, url,
        image: o.hd_url || o.image_url, artform: "Pintura",
        ...(semAutor(o.artist) ? {} : { creator: { "@type": "Person", name: o.artist } }),
        ...(o.date ? { dateCreated: o.date } : {}),
        ...(acervo ? { holdingArchive: { "@type": "Museum", name: acervo } } : {}),
        ...(o.medium ? { artMedium: o.medium } : {}),
        ...(mom ? { temporalCoverage: `${mom.ano_ini}/${mom.ano_fim}`, keywords: [mom.nome, o.governante].filter(Boolean).join(", ") } : {}),
        ...(o.external_url ? { sameAs: o.external_url } : {}),
        isPartOf: { "@type": "CollectionPage", name: `${ala} — GERMANUS.Art`, url: urlSala || `${b}/` },
      };
      const linhas = [
        ["Autor", autor], ["Data", o.date], ["Acervo", acervo + (o.inst_acc ? ` (inv. ${o.inst_acc})` : "")],
        ["Técnica", o.medium], ["Momento histórico", mom ? `${mom.nome} (${mom.ano_ini}–${mom.ano_fim})` : ""],
        ["Contexto", [o.estado_hist, o.governante].filter(Boolean).join(" · ")],
      ].filter(([, v]) => v);
      const corpo = `<main ${ESTILO}>
<p><a href="/">GERMANUS.Art</a> · ${urlSala ? `<a href="${esc(urlSala)}">${esc(ala)} — sala ${lugar.sala}</a>` : esc(ala)}</p>
<h1 style="font-size:32px;line-height:1.15">${esc(o.title)}</h1>
<figure style="margin:0 0 16px"><img src="${esc(o.image_url)}" alt="${esc(`${o.title} — ${autor}`)}" style="max-width:100%;height:auto"></figure>
<dl>${linhas.map(([k, v]) => `<dt style="color:#666">${esc(k)}</dt><dd style="margin:0 0 8px">${esc(v)}</dd>`).join("")}</dl>
${nota ? `<p><strong>Nota de procedência.</strong> ${esc(nota)}</p>` : ""}
${o.external_url ? `<p><a href="${esc(o.external_url)}" rel="noopener">Ver no acervo de origem</a></p>` : ""}
</main>`;
      res.set("Cache-Control", "public, max-age=600");
      res.send(montarHtml(html, { titulo, descricao, url, imagem: o.image_url, jsonld, corpo }));
    } catch (e) {
      console.log("📄 Página da obra:", e.message);
      res.send(html);
    }
  });

  // Sala de uma ala
  app.get("/:ala/sala/:n", async (req, res, next) => {
    const html = lerIndex();
    if (!html || !ALAS.has(req.params.ala)) return next();
    try {
      const ala = req.params.ala, n = parseInt(req.params.n, 10);
      const { paginas, curada } = await sequenciaDaAla(pool, ala, false);
      if (!curada) return next();   // ala sem salas fixas: os blocos mudam, então não viram endereço
      const p = paginas.findIndex(pg => pg[0] && pg[0].sala === n);
      if (!(p >= 0 && paginas[p])) return res.status(404).send(html);
      const ids = paginas[p].map(o => o.id);
      const r = await pool.query(`SELECT id, title, artist, date, image_url, instituicao, museum FROM artworks WHERE id = ANY($1::text[])`, [ids]);
      const por = new Map(r.rows.map(x => [x.id, x]));
      const obras = ids.map(id => por.get(id)).filter(Boolean);
      const b = base(req), nome = NOMES[ala];
      const url = `${b}/${ala}/sala/${n}`;
      const numDe = i => paginas[i][0].sala;
      const anterior = p > 0 ? `${b}/${ala}/sala/${numDe(p - 1)}` : null;
      const proxima = p + 1 < paginas.length ? `${b}/${ala}/sala/${numDe(p + 1)}` : null;
      const autores = [...new Set(obras.map(o => o.artist).filter(a => !semAutor(a)))].slice(0, 6);
      const titulo = `${nome} — sala ${n} · GERMANUS.Art`;
      const descricao = `${obras.length} obras na sala ${n} da ala ${nome}${autores.length ? `: ${autores.join(", ")}` : ""}.`.slice(0, 300);
      const jsonld = {
        "@context": "https://schema.org", "@type": "CollectionPage", name: `${nome} — sala ${n}`, url,
        mainEntity: { "@type": "ItemList", numberOfItems: obras.length,
          itemListElement: obras.map((o, i) => ({ "@type": "ListItem", position: i + 1, url: `${b}/obra/${encodeURIComponent(o.id)}`, name: o.title })) },
      };
      const corpo = `<main ${ESTILO}>
<p><a href="/">GERMANUS.Art</a> · ${esc(nome)}</p>
<h1 style="font-size:32px">${esc(nome)} — sala ${n}</h1>
<ol>${obras.map(o => `<li><a href="/obra/${encodeURIComponent(o.id)}">${esc(o.title)}</a> — ${esc(semAutor(o.artist) ? "autor desconhecido" : o.artist)}${o.date ? `, ${esc(o.date)}` : ""}</li>`).join("")}</ol>
<p>${anterior ? `<a href="${esc(anterior)}">← sala anterior</a>` : ""} ${proxima ? `<a href="${esc(proxima)}">próxima sala →</a>` : ""}</p>
</main>`;
      res.set("Cache-Control", "public, max-age=600");
      res.send(montarHtml(html, { titulo, descricao, url, imagem: obras[0] && obras[0].image_url, jsonld, corpo, anterior, proxima }));
    } catch (e) {
      console.log("📄 Página da sala:", e.message);
      res.send(html);
    }
  });

  // Onde a obra está (o site abre direto nela)
  app.get("/api/obra/:id/lugar", async (req, res) => {
    try {
      const r = await pool.query(`SELECT id, ala_id, so_busca FROM artworks WHERE id = $1 AND ${VISIVEL}`, [req.params.id]);
      if (!r.rows[0]) return res.status(404).json({ error: "obra não encontrada" });
      res.json(await lugarDaObra(pool, r.rows[0]));
    } catch (e) {
      try {   // coluna so_busca ainda não existe
        const r = await pool.query(`SELECT id, ala_id FROM artworks WHERE id = $1 AND ${VISIVEL}`, [req.params.id]);
        if (!r.rows[0]) return res.status(404).json({ error: "obra não encontrada" });
        res.json(await lugarDaObra(pool, r.rows[0]));
      } catch (e2) { res.status(500).json({ error: e2.message }); }
    }
  });

  // Mapa do site
  let mapa = { em: 0, xml: null };
  app.get("/sitemap.xml", async (req, res) => {
    try {
      if (!mapa.xml || Date.now() - mapa.em > 6 * 3600 * 1000) {
        const b = base(req);
        const urls = [`${b}/`];
        let curadas = [];
        try { curadas = (await pool.query(`SELECT ala_id FROM ala_config`)).rows.map(x => x.ala_id); } catch {}
        for (const ala of curadas) {
          try {
            const { paginas, curada } = await sequenciaDaAla(pool, ala, false);
            paginas.forEach((pg, i) => urls.push(`${b}/${ala}/sala/${curada ? pg[0].sala : i + 1}`));
          } catch {}
        }
        const r = await pool.query(`SELECT id FROM artworks WHERE ${VISIVEL} ORDER BY id`);
        for (const { id } of r.rows) urls.push(`${b}/obra/${encodeURIComponent(id)}`);
        mapa = { em: Date.now(), xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
          urls.slice(0, 50000).map(u => `<url><loc>${esc(u)}</loc></url>`).join("\n") + `\n</urlset>\n` };
      }
      res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(mapa.xml);
    } catch (e) { res.status(500).type("text/plain").send(e.message); }
  });

  app.get("/robots.txt", (req, res) => {
    res.type("text/plain").set("Cache-Control", "public, max-age=86400").send(
`User-agent: *
Allow: /
Disallow: /api/
Disallow: /admin
Disallow: /aplicar-curadoria
Disallow: /banco
Disallow: /curadoria
Disallow: /fichas
Disallow: /triagem
Sitemap: ${base(req)}/sitemap.xml
`);
  });

  console.log("📄 Páginas públicas montadas — /obra/:id, /:ala/sala/:n, /sitemap.xml");
}

module.exports = { montarPaginasPublicas };
