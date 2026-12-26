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
const { textosDaObra, obrasComTexto, quandoMudar, IDIOMAS } = require("./textos_obras");
const { historiasComTexto, noAr: historiasNoAr } = require("./historias");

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

// Autor sem o parêntese de nacionalidade e datas ("Albert Schindler (Austrian, 1805–1861)"),
// e sem a forma longa ("Velázquez (Diego Rodríguez de Silva y Velázquez)"). Entidades que
// não são pintores (companhias, governos) ficam de fora das listas de autores.
function autorCurto(a) { return String(a || "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim(); }
function ehPessoa(a) { return !semAutor(a) && !/compagnie|company|companhia|governo|government|staten|stad |city of|museum/i.test(a); }
// Título que cabe no que o Google mostra (~60 caracteres)
function tituloCurto(...cands) { const ok = cands.find(c => c.length <= 65); return ok || cands[cands.length - 1]; }
// Descrição que cabe no que o Google mostra (~155 caracteres), cortada numa palavra
function descCurta(t, max = 158) {
  t = String(t || "").replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[,;:—–-]$/, "") + "…";
}
function semAutor(a) { return !a || /^(unknown|anonymous|anônimo|anonimo|anonyme|desconhecido)/i.test(a); }

// Escreve título, descrição, etiquetas e o conteúdo dentro do index.html
const LOCALE = { pt: "pt_BR", en: "en_US", fr: "fr_FR", es: "es_ES", it: "it_IT", de: "de_DE" };
const HTML_LANG = { pt: "pt-BR", en: "en", fr: "fr", es: "es", it: "it", de: "de" };
function montarHtml(html, { titulo, descricao, url, imagem, jsonld, corpo, anterior, proxima, lang = "pt", alternativas = null, raiz = "" }) {
  const m = (p, v) => `<meta property="${p}" content="${esc(v)}" />`;
  const n = (p, v) => `<meta name="${p}" content="${esc(v)}" />`;
  const tags = [
    `<link rel="canonical" href="${esc(url)}" />`,
    anterior ? `<link rel="prev" href="${esc(anterior)}" />` : "",
    proxima ? `<link rel="next" href="${esc(proxima)}" />` : "",
    ...(alternativas ? Object.entries(alternativas).map(([l, u]) => `<link rel="alternate" hreflang="${l === "x-default" ? l : HTML_LANG[l]}" href="${esc(u)}" />`) : []),
    m("og:type", "website"), m("og:site_name", "GERMANUS.Art"), m("og:locale", LOCALE[lang] || "pt_BR"),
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
  if (lang !== "pt") out = out.replace(/<html lang="[^"]*"/, `<html lang="${HTML_LANG[lang]}"`);
  return out.replace('<div id="root"></div>', `<div id="root"${raiz}>${corpo}</div>`);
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
      const titulo = tituloCurto(`${o.title} — ${autorCurto(autor)} · GERMANUS.Art`, `${o.title} — ${autorCurto(autor)}`, o.title);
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
      const textos = await textosDaObra(pool, o.id);
      // ?lang=xx pedido num idioma que ainda não tem texto → a ficha, sem texto de outro idioma
      // (o site abre por cima, no idioma do visitante)
      const semTextoNoIdioma = IDIOMAS.includes(req.query.lang) && !textos[req.query.lang];
      if (Object.keys(textos).length && !semTextoNoIdioma) {
        const pedido = IDIOMAS.includes(req.query.lang) ? req.query.lang : "pt";
        const L = textos[pedido] ? pedido : (textos.pt ? "pt" : Object.keys(textos)[0]);
        const urlDe = l => l === "pt" ? url : `${url}?lang=${l}`;
        const alternativas = Object.fromEntries(Object.keys(textos).map(l => [l, urlDe(l)]));
        alternativas["x-default"] = urlDe(textos.pt ? "pt" : L);
        const t = textos[L];
        const tit = t.titulo || o.title;
        const paras = t.texto.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
        const resumoTxt = paras.join(" ").replace(/\s+/g, " ");
        const desc = descCurta(resumoTxt);
        const ac = autorCurto(autor);
        // Ligações internas: as exposições em que a obra está e outros textos no mesmo idioma
        let expos = [], outrosTextos = [];
        try {
          expos = (await pool.query(`SELECT c.slug, COALESCE(c.titulo_${L}, c.titulo_pt) AS titulo FROM colecao_obras co
                    JOIN colecoes c ON c.slug = co.colecao WHERE co.obra_id = $1 AND c.publicada ORDER BY c.ordem`, [o.id])).rows;
        } catch {}
        try {
          outrosTextos = (await pool.query(`SELECT t.obra_id, COALESCE(t.titulo, a.title) AS titulo, a.artist FROM obra_textos t
                    JOIN artworks a ON a.id = t.obra_id WHERE t.publicado AND t.lang = $1 AND t.obra_id <> $2
                    ORDER BY t.atualizado_em DESC LIMIT 8`, [L, o.id])).rows;
        } catch {}
        const ROT2 = { pt: ["Na exposição", "Outros textos"], en: ["In the exhibition", "More essays"], fr: ["Dans l'exposition", "Autres textes"],
                       es: ["En la exposición", "Otros textos"], it: ["Nella mostra", "Altri testi"], de: ["In der Ausstellung", "Weitere Texte"] }[L];
        const linkL = id => `/obra/${encodeURIComponent(id)}${L === "pt" ? "" : `?lang=${L}`}`;
        const blocoLigacoes = (expos.length ? `<p style="font-family:system-ui,sans-serif;font-size:16px">${ROT2[0]}: ${expos.map(e => `<a href="/exposicao/${encodeURIComponent(e.slug)}${L === "pt" ? "" : `?lang=${L}`}" style="color:#7a2430">${esc(e.titulo)}</a>`).join(" · ")}</p>` : "") +
          (outrosTextos.length ? `<h2 style="font-size:20px;margin:28px 0 8px">${ROT2[1]}</h2><ul style="font-family:system-ui,sans-serif;font-size:15px;padding-left:18px">${outrosTextos.map(x => `<li style="margin:0 0 6px"><a href="${linkL(x.obra_id)}" style="color:#7a2430">${esc(x.titulo)}</a> — ${esc(autorCurto(x.artist))}</li>`).join("")}</ul>` : "");
        const ROT = { pt: ["Ver a obra na sala", "Ficha", "Ler em"], en: ["See the work in its room", "Details", "Read in"], fr: ["Voir l'œuvre dans sa salle", "Fiche", "Lire en"],
                      es: ["Ver la obra en su sala", "Ficha", "Leer en"], it: ["Vedi l'opera nella sua sala", "Scheda", "Leggi in"], de: ["Das Werk im Saal ansehen", "Angaben", "Lesen auf"] }[L];
        const NOME_L = { pt: "Português", en: "English", fr: "Français", es: "Español", it: "Italiano", de: "Deutsch" };
        const jsonldT = { ...jsonld, url: urlDe(L), inLanguage: HTML_LANG[L], description: desc,
          subjectOf: { "@type": "Article", headline: tit, inLanguage: HTML_LANG[L], url: urlDe(L),
                       publisher: { "@type": "Organization", name: "GERMANUS.Art" },
                       ...(t.atualizado_em ? { dateModified: new Date(t.atualizado_em).toISOString() } : {}) } };
        const outros = Object.keys(textos).filter(l => l !== L);
        const corpoT = `<main style="max-width:720px;margin:0 auto;padding:28px 18px 64px;font-family:Georgia,'Times New Roman',serif;color:#1b1714;line-height:1.65;font-size:19px">
<p style="font-family:system-ui,sans-serif;font-size:14px;color:#6b625a"><a href="/" style="color:#7a2430">GERMANUS.Art</a> · ${urlSala ? `<a href="${esc(urlSala)}" style="color:#7a2430">${esc(ala)} — sala ${lugar.sala}</a>` : esc(ala)}</p>
<h1 style="font-size:34px;line-height:1.15;margin:8px 0 6px">${esc(tit)}</h1>
<p style="font-family:system-ui,sans-serif;font-size:16px;color:#6b625a;margin:0 0 20px">${esc(ac)}${o.date ? `, ${esc(o.date)}` : ""}</p>
<figure style="margin:0 0 24px"><img src="${esc(o.hd_url || o.image_url)}" alt="${esc(`${o.title} — ${autor}`)}" style="max-width:100%;height:auto;display:block"></figure>
<article>${paras.map(x => `<p>${esc(x).replace(/\n/g, "<br>")}</p>`).join("\n")}</article>
<h2 style="font-size:20px;margin:36px 0 8px">${ROT[1]}</h2>
<dl style="font-family:system-ui,sans-serif;font-size:15px">${linhas.map(([k, v]) => `<dt style="color:#6b625a">${esc(k)}</dt><dd style="margin:0 0 8px">${esc(v)}</dd>`).join("")}</dl>
<p style="font-family:system-ui,sans-serif;font-size:16px">${urlSala ? `<a href="${esc(urlSala)}?obra=${encodeURIComponent(o.id)}" style="color:#7a2430">${ROT[0]} →</a>` : ""}${o.external_url ? ` · <a href="${esc(o.external_url)}" rel="noopener" style="color:#7a2430">${L === "pt" ? "Acervo de origem" : "Source collection"}</a>` : ""}</p>
${blocoLigacoes}
${outros.length ? `<p style="font-family:system-ui,sans-serif;font-size:14px;color:#6b625a">${ROT[2]}: ${outros.map(l => `<a href="${esc(urlDe(l))}" hreflang="${HTML_LANG[l]}" lang="${HTML_LANG[l]}" style="color:#7a2430">${NOME_L[l]}</a>`).join(" · ")}</p>` : ""}
</main>`;
        res.set("Cache-Control", "public, max-age=600");
        return res.send(montarHtml(html, { titulo: tituloCurto(`${tit} — ${ac} · GERMANUS.Art`, `${tit} — ${ac}`, tit), descricao: desc, url: urlDe(L), imagem: o.image_url,
          jsonld: jsonldT, corpo: corpoT, lang: L, alternativas, raiz: ' data-pagina="texto"' }));
      }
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

  // Página inicial: título e descrição em português, canônico e, no HTML, os caminhos
  // para o que tem conteúdo próprio (exposições, salas de abertura, textos das obras).
  // O site abre por cima, como sempre.
  app.get("/", async (req, res, next) => {
    const html = lerIndex();
    if (!html) return next();
    try {
      const b = base(req);
      let expos = [], textos = [], salas = [];
      const historias = await historiasNoAr(pool);
      try { expos = (await pool.query(`SELECT slug, titulo_pt FROM colecoes WHERE publicada ORDER BY ordem, slug`)).rows; } catch {}
      try { textos = (await pool.query(`SELECT t.obra_id, COALESCE(t.titulo, a.title) AS titulo, a.artist FROM obra_textos t
                JOIN artworks a ON a.id = t.obra_id WHERE t.publicado AND t.lang = 'pt' ORDER BY t.atualizado_em DESC LIMIT 30`)).rows; } catch {}
      for (const ala of ["retratos", "historico", "pessoas_reais", "cores"]) {
        try { const { paginas, curada } = await sequenciaDaAla(pool, ala, false);
              if (curada && paginas[0] && paginas[0][0]) salas.push([ala, paginas[0][0].sala]); } catch {}
      }
      const titulo = "GERMANUS.Art — arte clássica em domínio público, em salas com curadoria";
      const descricao = "Acervo de arte clássica em domínio público, de museus do mundo inteiro, organizado em alas e salas com curadoria, com exposições e textos sobre as obras.";
      const jsonld = { "@context": "https://schema.org", "@type": "WebSite", name: "GERMANUS.Art", url: `${b}/`, inLanguage: "pt-BR",
        publisher: { "@type": "Organization", name: "GERMANUS.Art", url: `${b}/` } };
      const corpo = `<main ${ESTILO}>
<h1 style="font-size:32px">GERMANUS.Art</h1>
<p>${esc(descricao)}</p>
${expos.length ? `<h2>Exposições</h2><ul>${expos.map(e => `<li><a href="/exposicao/${encodeURIComponent(e.slug)}">${esc(e.titulo_pt)}</a></li>`).join("")}</ul>` : ""}
${historias.length ? `<h2><a href="/historias">Histórias do Acervo</a></h2><ul>${historias.map(h => `<li><a href="/historia/${h.slug}">${esc(h.titulo.pt)}</a>: ${esc(h.sub.pt)}</li>`).join("")}</ul>` : ""}
${salas.length ? `<h2>Alas</h2><ul>${salas.map(([a, n]) => `<li><a href="/${a}/sala/${n}">${esc(NOMES[a] || a)}</a></li>`).join("")}</ul>` : ""}
${textos.length ? `<h2>Textos sobre as obras</h2><ul>${textos.map(x => `<li><a href="/obra/${encodeURIComponent(x.obra_id)}">${esc(x.titulo)}</a> — ${esc(autorCurto(x.artist))}</li>`).join("")}</ul>` : ""}
</main>`;
      res.set("Cache-Control", "public, max-age=600");
      res.send(montarHtml(html, { titulo, descricao, url: `${b}/`, imagem: null, jsonld, corpo }));
    } catch (e) { console.log("📄 Página inicial:", e.message); next(); }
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
      const autores = [...new Set(obras.map(o => o.artist).filter(ehPessoa).map(autorCurto))].slice(0, 5);
      const titulo = `${nome} — sala ${n} · GERMANUS.Art`;
      const descricao = descCurta(`${obras.length} obras na sala ${n} da ala ${nome}${autores.length ? `: ${autores.join(", ")}` : ""}.`);
      const jsonld = {
        "@context": "https://schema.org", "@type": "CollectionPage", name: `${nome} — sala ${n}`, url,
        mainEntity: { "@type": "ItemList", numberOfItems: obras.length,
          itemListElement: obras.map((o, i) => ({ "@type": "ListItem", position: i + 1, url: `${b}/obra/${encodeURIComponent(o.id)}`, name: o.title })) },
      };
      const corpo = `<main ${ESTILO}>
<p><a href="/">GERMANUS.Art</a> · ${esc(nome)}</p>
<h1 style="font-size:32px">${esc(nome)} — sala ${n}</h1>
<ol style="list-style:none;padding:0">${obras.map(o => `<li style="margin:0 0 18px"><a href="/obra/${encodeURIComponent(o.id)}"><img src="${esc(o.image_url)}" alt="${esc(`${o.title} — ${semAutor(o.artist) ? "autor desconhecido" : autorCurto(o.artist)}`)}" loading="lazy" style="max-width:240px;height:auto;display:block;margin:0 0 6px">${esc(o.title)}</a> — ${esc(semAutor(o.artist) ? "autor desconhecido" : autorCurto(o.artist))}${o.date ? `, ${esc(o.date)}` : ""}</li>`).join("")}</ol>
<p>${anterior ? `<a href="${esc(anterior)}">← sala anterior</a>` : ""} ${proxima ? `<a href="${esc(proxima)}">próxima sala →</a>` : ""}</p>
</main>`;
      res.set("Cache-Control", "public, max-age=600");
      res.send(montarHtml(html, { titulo, descricao, url, imagem: obras[0] && obras[0].image_url, jsonld, corpo, anterior, proxima }));
    } catch (e) {
      console.log("📄 Página da sala:", e.message);
      res.send(html);
    }
  });

  // Página da obra no site (visor ampliado): o texto no idioma pedido, se houver,
  // e sempre a ficha, com os rótulos no idioma do visitante.
  const ROT_FICHA = {
    pt: { registrado:"Título registrado", artista:"Artista", data:"Data", tecnica:"Técnica", dimensoes:"Dimensões",
          acervo:"Acervo", inv:"inv.", origem:"Origem", estilo:"Estilo", momento:"Momento histórico", contexto:"Contexto",
          procedencia:"Procedência", credito:"Crédito", fonte:"Acervo de origem", ver:"Ver o registro", desconhecido:"Autor desconhecido" },
    en: { registrado:"Recorded title", artista:"Artist", data:"Date", tecnica:"Medium", dimensoes:"Dimensions",
          acervo:"Collection", inv:"inv.", origem:"Origin", estilo:"Style", momento:"Historical moment", contexto:"Context",
          procedencia:"Provenance", credito:"Credit", fonte:"Source collection", ver:"See the record", desconhecido:"Unknown artist" },
    fr: { registrado:"Titre enregistré", artista:"Artiste", data:"Date", tecnica:"Technique", dimensoes:"Dimensions",
          acervo:"Collection", inv:"inv.", origem:"Origine", estilo:"Style", momento:"Moment historique", contexto:"Contexte",
          procedencia:"Provenance", credito:"Crédit", fonte:"Collection d'origine", ver:"Voir la notice", desconhecido:"Artiste inconnu" },
    es: { registrado:"Título registrado", artista:"Artista", data:"Fecha", tecnica:"Técnica", dimensoes:"Dimensiones",
          acervo:"Colección", inv:"inv.", origem:"Origen", estilo:"Estilo", momento:"Momento histórico", contexto:"Contexto",
          procedencia:"Procedencia", credito:"Crédito", fonte:"Colección de origen", ver:"Ver el registro", desconhecido:"Autor desconocido" },
    it: { registrado:"Titolo registrato", artista:"Artista", data:"Data", tecnica:"Tecnica", dimensoes:"Dimensioni",
          acervo:"Collezione", inv:"inv.", origem:"Origine", estilo:"Stile", momento:"Momento storico", contexto:"Contesto",
          procedencia:"Provenienza", credito:"Crediti", fonte:"Collezione d'origine", ver:"Vedi la scheda", desconhecido:"Autore sconosciuto" },
    de: { registrado:"Erfasster Titel", artista:"Künstler", data:"Datierung", tecnica:"Technik", dimensoes:"Maße",
          acervo:"Sammlung", inv:"Inv.", origem:"Herkunft", estilo:"Stil", momento:"Historischer Moment", contexto:"Kontext",
          procedencia:"Provenienz", credito:"Bildnachweis", fonte:"Herkunftssammlung", ver:"Zum Eintrag", desconhecido:"Unbekannter Künstler" },
  };
  app.get("/api/obra/:id/pagina", async (req, res) => {
    const L = IDIOMAS.includes(req.query.lang) ? req.query.lang : "pt";
    const R = ROT_FICHA[L];
    try {
      const o = (await pool.query(`SELECT * FROM artworks WHERE id = $1`, [req.params.id])).rows[0];
      if (!o) return res.status(404).json({ error: "obra não encontrada" });
      const textos = await textosDaObra(pool, o.id);
      const t = textos[L];
      const texto = t ? { titulo: t.titulo || null, paragrafos: t.texto.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean) } : null;
      const tituloL = (o.ficha_titulos && o.ficha_titulos[L]) || o.title;
      const acervo = o.instituicao || o.museum || "";
      const mom = L === "pt" ? await momentoDe(pool, o.momento_id) : null;   // momentos e contexto estão em português
      const nota = o.nota_procedencia && typeof o.nota_procedencia === "object" ? (o.nota_procedencia[L] || "") : "";
      const campos = [
        tituloL !== o.title ? [R.registrado, o.title] : null,
        [R.artista, semAutor(o.artist) ? R.desconhecido : o.artist],
        [R.data, o.date],
        [R.tecnica, o.medium],
        [R.dimensoes, o.dimensions],
        [R.acervo, acervo ? acervo + (o.inst_acc ? ` — ${R.inv} ${o.inst_acc}` : "") : ""],
        [R.origem, o.origin],
        [R.estilo, o.style],
        mom ? [R.momento, `${mom.nome} (${mom.ano_ini}–${mom.ano_fim})`] : null,
        L === "pt" ? [R.contexto, [o.estado_hist, o.governante].filter(Boolean).join(" · ")] : null,
        [R.procedencia, nota],
        [R.credito, o.credit],
      ].filter(c => c && c[1] && String(c[1]).trim());
      res.set("Cache-Control", "public, max-age=300");
      res.json({ texto, ficha: { titulo: tituloL, campos,
        fonte: o.external_url ? { rotulo: R.fonte, nome: R.ver, url: o.external_url } : null } });
    } catch (e) { res.status(500).json({ error: e.message }); }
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

  // Mapa do site — só o que tem conteúdo próprio: a página inicial, as exposições
  // publicadas, a sala de abertura das alas escolhidas e as obras com texto publicado
  // (uma entrada por idioma, com as versões nos outros idiomas ligadas por hreflang).
  // As demais páginas continuam no ar; só não são oferecidas ao Google pelo sitemap.
  const ALAS_ABERTURA = ["retratos", "historico", "pessoas_reais", "cores"];
  let mapa = { em: 0, xml: null };
  quandoMudar(() => { mapa = { em: 0, xml: null }; });
  app.get("/sitemap.xml", async (req, res) => {
    try {
      if (!mapa.xml || Date.now() - mapa.em > 3600 * 1000) {
        const b = base(req);
        const entradas = [`<url><loc>${esc(b)}/</loc></url>`];
        try {
          const ex = await pool.query(`SELECT slug FROM colecoes WHERE publicada ORDER BY ordem, slug`);
          for (const { slug } of ex.rows) entradas.push(`<url><loc>${esc(`${b}/exposicao/${encodeURIComponent(slug)}`)}</loc></url>`);
        } catch {}
        for (const ala of ALAS_ABERTURA) {
          try {
            const { paginas, curada } = await sequenciaDaAla(pool, ala, false);
            if (curada && paginas[0] && paginas[0][0]) entradas.push(`<url><loc>${esc(`${b}/${ala}/sala/${paginas[0][0].sala}`)}</loc></url>`);
          } catch {}
        }
        const HL = { pt: "pt-BR", en: "en", fr: "fr", es: "es", it: "it", de: "de" };
        // Histórias do Acervo com abertura publicada: mesma regra das obras com texto
        const comTexto = [...(await historiasComTexto(pool)).map(h => ({ ...h, u: `${b}/historia/${h.slug}` })),
                          ...(await obrasComTexto(pool)).map(o => ({ ...o, u: `${b}/obra/${encodeURIComponent(o.obra_id)}` }))];
        if (comTexto.some(x => x.slug)) entradas.push(`<url><loc>${esc(`${b}/historias`)}</loc></url>`);
        for (const ob of comTexto) {
          const u = ob.u;
          const de = l => l === "pt" ? u : `${u}?lang=${l}`;
          const alts = ob.langs.map(l => `<xhtml:link rel="alternate" hreflang="${HL[l]}" href="${esc(de(l))}"/>`).join("") +
            `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(de(ob.langs.includes("pt") ? "pt" : ob.langs[0]))}"/>`;
          const mod = ob.atualizado_em ? `<lastmod>${new Date(ob.atualizado_em).toISOString().slice(0, 10)}</lastmod>` : "";
          for (const l of ob.langs) entradas.push(`<url><loc>${esc(de(l))}</loc>${mod}${ob.langs.length > 1 ? alts : ""}</url>`);
        }
        mapa = { em: Date.now(), xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
          entradas.join("\n") + `\n</urlset>\n` };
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
Disallow: /textos
Disallow: /historias-textos
Sitemap: ${base(req)}/sitemap.xml
`);
  });

  console.log("📄 Páginas públicas montadas — /obra/:id, /:ala/sala/:n, /sitemap.xml");
}

module.exports = { montarPaginasPublicas, montarHtml, lerIndex, esc, base, descCurta, autorCurto, semAutor, HTML_LANG };
