// server/historias.js — Histórias do Acervo · GERMANUS.Art
// ─────────────────────────────────────────────────────────────────────────────
// Cada história são 12 obras do acervo, numa ordem fixa, com começo e fim. No final, o
// visitante escolhe uma delas e segue pelo Acervo Guiado.
//
//   GET  /historias                       a lista (HTML para o Google; o site abre por cima)
//   GET  /historia/<slug>[?lang=en]       a história (idem)
//   GET  /api/historias?lang=pt           a lista com as aberturas, para o site
//   GET  /api/historia/<slug>?lang=pt     a abertura e as obras em ordem
//   GET  /historias-textos                painel: abertura de cada história e o que está no ar (senha do /admin)
//
// As histórias (título, frase e obras, nos 6 idiomas) estão em server/historias.json; a ordem do
// arquivo é a ordem da página. O texto de abertura é escrito no painel (tabela historia_textos) e o
// texto de cada obra é o mesmo de /textos (tabela obra_textos), lido ao ampliar a obra.
// Da abertura, só as 3 ou 4 primeiras frases ficam à vista (dividir); o resto abre em "Ler a história toda".
// Só entram obras visíveis no site: a que for arquivada sai sozinha da história.
//
// COMO LIGAR (no server.js, ANTES das páginas públicas):
//     require("./historias").montarHistorias(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const { mapRow } = require("./galeria");
const { IDIOMAS } = require("./textos_obras");
const HISTORIAS = require("./historias.json");

const POR_SLUG = new Map(HISTORIAS.map(h => [h.slug, h]));
const NOME_IDIOMA = { pt: "Português", en: "English", fr: "Français", es: "Español", it: "Italiano", de: "Deutsch" };
const ABA = { pt: "Histórias do Acervo", en: "Stories from the Collection", fr: "Histoires de la collection",
              es: "Historias de la colección", it: "Storie dalla collezione", de: "Geschichten aus der Sammlung" };
const SUB = { pt: "Doze obras em sequência, com começo e fim.", en: "Twelve works in sequence, with a beginning and an end.",
              fr: "Douze œuvres qui se suivent, avec un début et une fin.", es: "Doce obras en secuencia, con principio y fin.",
              it: "Dodici opere in sequenza, con un inizio e una fine.", de: "Zwölf Werke in Folge, mit Anfang und Ende." };
const paragrafos = t => String(t || "").split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);

// Abertura → [[à vista, recolhido], …], um par por parágrafo. À vista: 3 frases, ou 4 se forem curtas.
// Ponto de abreviatura ("D. Pedro", "séc. XIX", "19. Jahrhundert") não termina frase.
const ABREV = /(?:^|[\s("“«])(?:\p{Lu}|sra?|dra?|st[ae]?|mrs?|mme|mlle|séc|sec|sig|ca?|cf|n[oº]?|vol|p[áa]gs?|p|jr|prof|gen|cel|cap|av|hl|fig)\.$/iu;
const ORDINAL = /(?:^|\s)(?:\d{1,2}|[IVX]+)\.$/;   // só em alemão: "19. Jahrhundert", "Pedro II."
function frases(p, lang) {
  const r = []; let ini = 0;
  for (const m of p.matchAll(/[.!?…]["”»’)]*\s+(?=["“«‘(¿¡—–]*[\p{Lu}\d])/gu)) {
    const fim = m.index + m[0].length;
    const ate = p.slice(ini, m.index + 1);
    if (p[m.index] === "." && (ABREV.test(ate) || (lang === "de" && ORDINAL.test(ate)))) continue;
    r.push(p.slice(ini, fim)); ini = fim;
  }
  r.push(p.slice(ini));
  return r;
}
function dividir(ps, lang) {
  let n = 0, letras = 0;
  const pares = ps.map(p => {
    let a = "", b = "";
    for (const f of frases(p, lang)) {
      if (!b && (n < 3 || (n === 3 && letras + f.length <= 420))) { a += f; n++; letras += f.length; }
      else { b += f; n = 9; }
    }
    return [a, b];
  });
  // sobra mínima não merece um botão
  return pares.reduce((s, x) => s + x[1].length, 0) < 90 ? ps.map(p => [p, ""]) : pares;
}
const idioma = l => IDIOMAS.includes(l) ? l : "pt";

async function garantirTabelas(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS historia_textos (
    slug TEXT NOT NULL, lang TEXT NOT NULL, texto TEXT NOT NULL, publicado BOOLEAN NOT NULL DEFAULT FALSE,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (slug, lang))`);
  await pool.query(`CREATE TABLE IF NOT EXISTS historia_ocultas (slug TEXT PRIMARY KEY)`);
}

async function ocultas(pool) {
  try { return new Set((await pool.query(`SELECT slug FROM historia_ocultas`)).rows.map(r => r.slug)); }
  catch { return new Set(); }
}
const noAr = async pool => { const o = await ocultas(pool); return HISTORIAS.filter(h => !o.has(h.slug)); };

// Aberturas publicadas de uma história: { pt: {texto, atualizado_em}, … }
async function aberturas(pool, slug) {
  try {
    const r = await pool.query(`SELECT lang, texto, atualizado_em FROM historia_textos WHERE slug = $1 AND publicado`, [slug]);
    return Object.fromEntries(r.rows.filter(x => IDIOMAS.includes(x.lang)).map(x => [x.lang, x]));
  } catch { return {}; }
}

// As aberturas publicadas num idioma: Map(slug → pares de dividir)
async function aberturasNo(pool, lang) {
  try {
    const r = await pool.query(`SELECT slug, texto FROM historia_textos WHERE lang = $1 AND publicado`, [lang]);
    return new Map(r.rows.map(x => [x.slug, dividir(paragrafos(x.texto), lang)]));
  } catch { return new Map(); }
}

async function obrasDa(pool, h, lang) {
  const r = await pool.query(`SELECT * FROM artworks WHERE id = ANY($1::text[]) AND image_url IS NOT NULL AND image_url <> ''
      AND COALESCE(status,'publicada') = 'publicada' AND ala_id IS NOT NULL AND ala_id <> 'entrada'`, [h.obras]);
  let textos = new Set();
  try {
    const t = await pool.query(`SELECT obra_id FROM obra_textos WHERE obra_id = ANY($1::text[]) AND lang = $2 AND publicado`, [h.obras, lang]);
    textos = new Set(t.rows.map(x => x.obra_id));
  } catch {}
  const por = new Map(r.rows.map(x => [x.id, x]));
  return h.obras.map(id => por.get(id)).filter(Boolean).map(x => {
    const titulo = (x.ficha_titulos && x.ficha_titulos[lang]) || x.title;
    return { ...mapRow(x), title: titulo, museum: x.instituicao || x.museum || "", temTexto: textos.has(x.id) };
  });
}

// Para o sitemap: só as histórias no ar com abertura publicada, nos idiomas em que ela existe
async function historiasComTexto(pool) {
  try {
    const vivas = new Set((await noAr(pool)).map(h => h.slug));
    const r = await pool.query(`SELECT slug, array_agg(lang ORDER BY lang) AS langs, max(atualizado_em) AS atualizado_em
                                  FROM historia_textos WHERE publicado GROUP BY slug ORDER BY slug`);
    return r.rows.filter(x => vivas.has(x.slug)).map(x => ({ ...x, langs: x.langs.filter(l => IDIOMAS.includes(l)) })).filter(x => x.langs.length);
  } catch { return []; }
}

function montarHistorias(app, pool) {
  // carregado aqui dentro porque paginas_publicas.js também usa este módulo
  const { montarHtml, lerIndex, esc, base, descCurta, autorCurto, semAutor, HTML_LANG } = require("./paginas_publicas");
  const { mudou } = require("./textos_obras");
  garantirTabelas(pool).catch(e => console.log("📖 Histórias — tabelas:", e.message));

  app.get("/api/historias", async (req, res) => {
    const [l, ab] = await Promise.all([noAr(pool), aberturasNo(pool, idioma(req.query.lang))]);
    res.set("Cache-Control", "public, max-age=60");
    res.json({ historias: l.map(h => ({ slug: h.slug, titulo: h.titulo, sub: h.sub, n: h.obras.length, abertura: ab.get(h.slug) || [] })) });
  });

  app.get("/api/historia/:slug", async (req, res) => {
    const h = POR_SLUG.get(req.params.slug), lang = idioma(req.query.lang);
    if (!h || (await ocultas(pool)).has(h.slug)) return res.status(404).json({ error: "história não encontrada" });
    try {
      const [obras, ab] = await Promise.all([obrasDa(pool, h, lang), aberturas(pool, h.slug)]);
      res.set("Cache-Control", "public, max-age=60");
      res.json({ slug: h.slug, titulo: h.titulo, sub: h.sub, abertura: ab[lang] ? dividir(paragrafos(ab[lang].texto), lang) : [], obras });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ─── Endereços que o Google lê ─────────────────────────────────────────────
  const LINK = 'style="color:#7a2430"';
  const ESTILO = `style="max-width:760px;margin:0 auto;padding:24px 16px;font-family:Georgia,serif;color:#1b1714;font-size:19px;line-height:1.6"`;
  const q = l => l === "pt" ? "" : `?lang=${l}`;

  app.get("/historias", async (req, res, next) => {
    const html = lerIndex(); if (!html) return next();
    const L = idioma(req.query.lang), b = base(req), [l, ab] = await Promise.all([noAr(pool), aberturasNo(pool, L)]), url = `${b}/historias${q(L)}`;
    const corpo = `<main ${ESTILO}><p><a href="/" ${LINK}>GERMANUS.Art</a></p><h1>${esc(ABA[L])}</h1><p>${esc(SUB[L])}</p>
<ul>${l.map(h => `<li><a href="/historia/${h.slug}${q(L)}" ${LINK}>${esc(h.titulo[L])}</a>: ${esc(h.sub[L])}${(ab.get(h.slug) || []).filter(p => p[0]).map(p => `<p>${esc(p[0].trim())}</p>`).join("")}</li>`).join("")}</ul></main>`;
    res.set("Cache-Control", "public, max-age=600");
    res.send(montarHtml(html, { titulo: `${ABA[L]} · GERMANUS.Art`, descricao: `${SUB[L]} ${l.map(h => h.titulo[L]).join(", ")}.`, url, lang: L,
      imagem: l[0] ? `${b}/historias/${l[0].slug}-cartao.jpg` : null, corpo,
      alternativas: { ...Object.fromEntries(IDIOMAS.map(x => [x, `${b}/historias${q(x)}`])), "x-default": `${b}/historias` },
      jsonld: { "@context": "https://schema.org", "@type": "CollectionPage", name: ABA[L], url, inLanguage: HTML_LANG[L],
        mainEntity: { "@type": "ItemList", itemListElement: l.map((h, i) => ({ "@type": "ListItem", position: i + 1, name: h.titulo[L], url: `${b}/historia/${h.slug}${q(L)}` })) } } }));
  });

  app.get("/historia/:slug", async (req, res, next) => {
    const html = lerIndex(); if (!html) return next();
    const h = POR_SLUG.get(req.params.slug);
    if (!h || (await ocultas(pool)).has(h.slug)) return res.status(404).send(html);
    try {
      const L = idioma(req.query.lang), b = base(req), de = l => `${b}/historia/${h.slug}${q(l)}`;
      const [obras, ab] = await Promise.all([obrasDa(pool, h, L), aberturas(pool, h.slug)]);
      const abre = ab[L] ? paragrafos(ab[L].texto) : [];
      const autor = o => semAutor(o.artist) ? "" : autorCurto(o.artist);
      const titulo = `${h.titulo[L]}: ${h.sub[L]}`;
      const corpo = `<main ${ESTILO}>
<p><a href="/" ${LINK}>GERMANUS.Art</a> · <a href="/historias${q(L)}" ${LINK}>${esc(ABA[L])}</a></p>
<h1 style="line-height:1.15">${esc(h.titulo[L])}</h1><p>${esc(h.sub[L])}</p>
${abre.map(p => `<p>${esc(p)}</p>`).join("\n")}
${obras.map(o => `<section><h2 style="line-height:1.2"><a href="/obra/${encodeURIComponent(o.id)}${q(L)}" ${LINK}>${esc(o.title)}</a></h2>
<p>${esc([autor(o), o.date, o.museum].filter(Boolean).join(", "))}</p>
<img src="${esc(o.imageUrl)}" alt="${esc([o.title, autor(o)].filter(Boolean).join(", "))}" loading="lazy" style="max-width:100%;height:auto"></section>`).join("\n")}
</main>`;
      // versões por idioma só onde há abertura própria; sem ela, o endereço oficial é o português
      const comTexto = IDIOMAS.filter(l => ab[l]);
      res.set("Cache-Control", "public, max-age=600");
      res.send(montarHtml(html, { titulo: titulo.length <= 50 ? `${titulo} · GERMANUS.Art` : titulo, url: ab[L] ? de(L) : de("pt"), lang: L, corpo,
        descricao: descCurta(abre.length ? abre.join(" ") : `${h.sub[L]}. ${[...new Set(obras.map(autor).filter(Boolean))].slice(0, 5).join(", ")}.`),
        imagem: `${b}/historias/${h.slug}-cartao.jpg`,
        alternativas: comTexto.length > 1 ? { ...Object.fromEntries(comTexto.map(l => [l, de(l)])), "x-default": de(ab.pt ? "pt" : comTexto[0]) } : null,
        jsonld: { "@context": "https://schema.org", "@type": abre.length ? "Article" : "CollectionPage", ...(abre.length ? { headline: titulo.slice(0, 110) } : {}),
          name: h.titulo[L], url: de(L), inLanguage: HTML_LANG[L], image: `${b}/historias/${h.slug}-cartao.jpg`,
          publisher: { "@type": "Organization", name: "GERMANUS.Art", url: `${b}/` },
          ...(ab[L] ? { dateModified: new Date(ab[L].atualizado_em).toISOString() } : {}),
          hasPart: obras.map((o, i) => ({ "@type": "VisualArtwork", position: i + 1, name: o.title, url: `${b}/obra/${encodeURIComponent(o.id)}`,
            ...(autor(o) ? { creator: { "@type": "Person", name: autor(o) } } : {}) })) } }));
    } catch (e) { console.log("📖 História:", e.message); res.send(html); }
  });

  // ─── Painel (PAGINAS e /api/admin/ em admin.js pedem a senha) ──────────────
  app.get("/api/admin/historias", async (req, res) => {
    try {
      const o = await ocultas(pool);
      const t = (await pool.query(`SELECT slug, lang, texto, publicado FROM historia_textos`)).rows;
      const ids = HISTORIAS.flatMap(h => h.obras);
      const a = new Map((await pool.query(`SELECT id, title, artist FROM artworks WHERE id = ANY($1::text[])`, [ids])).rows.map(x => [x.id, x]));
      const c = (await pool.query(`SELECT obra_id, lang FROM obra_textos WHERE obra_id = ANY($1::text[]) AND publicado`, [ids])).rows;
      res.json({ historias: HISTORIAS.map(h => ({ slug: h.slug, titulo: h.titulo, sub: h.sub, oculta: o.has(h.slug),
        textos: Object.fromEntries(t.filter(x => x.slug === h.slug).map(x => [x.lang, { texto: x.texto, publicado: x.publicado }])),
        obras: h.obras.map(id => ({ id, title: a.get(id)?.title || id, artist: a.get(id)?.artist || "", existe: a.has(id), langs: c.filter(x => x.obra_id === id).map(x => x.lang) })) })) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/admin/historias/:slug", async (req, res) => {
    const h = POR_SLUG.get(req.params.slug), { lang, texto, publicado, oculta } = req.body || {};
    if (!h) return res.status(404).json({ error: "história não encontrada" });
    try {
      if (typeof oculta === "boolean") {
        await pool.query(oculta ? `INSERT INTO historia_ocultas (slug) VALUES ($1) ON CONFLICT DO NOTHING` : `DELETE FROM historia_ocultas WHERE slug = $1`, [h.slug]);
      } else {
        if (!IDIOMAS.includes(lang)) return res.status(400).json({ error: "idioma inválido" });
        const tx = String(texto || "").replace(/\r\n/g, "\n").trim();
        if (!tx) await pool.query(`DELETE FROM historia_textos WHERE slug = $1 AND lang = $2`, [h.slug, lang]);
        else await pool.query(`INSERT INTO historia_textos (slug, lang, texto, publicado) VALUES ($1, $2, $3, $4)
          ON CONFLICT (slug, lang) DO UPDATE SET texto = EXCLUDED.texto, publicado = EXCLUDED.publicado, atualizado_em = NOW()`, [h.slug, lang, tx, !!publicado]);
      }
      mudou();   // o sitemap se refaz
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/historias-textos", (req, res) => res.type("html").send(PAINEL));
  console.log(`📖 Histórias do Acervo — ${HISTORIAS.length} histórias · /historias, /historias-textos`);
}

const PAINEL = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>GERMANUS — Histórias do Acervo</title><style>
body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f6f3ee;color:#1b1714}main{max-width:820px;margin:0 auto;padding:20px 16px 60px}
h1{font-family:Georgia,serif;font-size:28px;margin:4px 0 6px}h2{font-family:Georgia,serif;font-size:22px;margin:0}.sub{color:#6b625a;margin:0 0 14px}
section{background:#fff;border:1px solid #e3dbd0;border-radius:12px;padding:16px;margin:14px 0}
textarea{font:inherit;width:100%;box-sizing:border-box;min-height:220px;padding:10px 12px;border:1px solid #cfc6bb;border-radius:8px}
button{font:inherit;min-height:44px;padding:0 16px;border-radius:8px;border:1px solid #1b1714;background:#fff;color:#1b1714;cursor:pointer}button.on,button.f{background:#1b1714;color:#fff}
.l{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0;align-items:center}a{color:#7a2430}ol{padding-left:22px;margin:12px 0 0}li{margin:0 0 6px}label{display:flex;gap:8px;align-items:center;min-height:44px}
</style></head><body><main><h1>Histórias do Acervo</h1>
<p class="sub">Escreva aqui a abertura de cada história. As 3 ou 4 primeiras frases ficam à vista; o resto abre em “Ler a história toda”. O texto de cada obra continua em <a href="/textos">Textos das obras</a> e aparece quando o visitante amplia a obra. A história só é oferecida ao Google quando tem abertura publicada.</p>
<div id="h">Carregando…</div></main><script>
const N=${JSON.stringify(NOME_IDIOMA)},L=${JSON.stringify(IDIOMAS)},E={};let H=[];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
async function api(u,b){const r=await fetch(u,b?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}:{}),j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||r.status);return j}
function sec(h){const l=E[h.slug]||'pt',t=h.textos[l]||{texto:'',publicado:true};
 return '<section data-s="'+h.slug+'"><h2>'+esc(h.titulo.pt)+'</h2><p class="sub">'+esc(h.sub.pt)+'</p>'
 +'<div class="l"><button data-a="oculta">'+(h.oculta?'Pôr no ar':'Tirar do ar')+'</button><a href="/historia/'+h.slug+(l==='pt'?'':'?lang='+l)+'" target="_blank">Ver a página</a><span>'+(h.oculta?'Fora do ar':'No ar')+'</span></div>'
 +'<div class="l">'+L.map(x=>'<button data-l="'+x+'" class="'+(x===l?'on':'')+'">'+N[x]+(h.textos[x]?(h.textos[x].publicado?' ●':' ○'):'')+'</button>').join('')+'</div>'
 +'<textarea aria-label="Abertura em '+N[l]+'" placeholder="Abertura (parágrafos separados por linha em branco)">'+esc(t.texto)+'</textarea>'
 +'<label><input type="checkbox" '+(t.publicado?'checked':'')+'> Publicado</label><div class="l"><button class="f" data-a="salvar">Salvar abertura</button><span class="m" role="status"></span></div>'
 +'<ol>'+h.obras.map(o=>'<li>'+esc(o.title)+' <span class="sub">'+esc((o.artist||'').split('(')[0])+'</span>'+(o.existe?'':' <b>(não encontrada)</b>')+(o.langs.length?' ● '+o.langs.join(', '):'')+'</li>').join('')+'</ol></section>'}
function troca(s){const e=document.querySelector('section[data-s="'+s+'"]'),d=document.createElement('div');d.innerHTML=sec(H.find(h=>h.slug===s));e.replaceWith(d.firstChild)}
async function ler(){H=(await api('/api/admin/historias')).historias}
document.getElementById('h').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const s=b.closest('section'),k=s.dataset.s,h=H.find(x=>x.slug===k),l=E[k]||'pt',ta=s.querySelector('textarea');
 if(b.dataset.l){if(ta.value.trim()!==((h.textos[l]||{}).texto||'')&&!confirm('A abertura em '+N[l]+' não foi salva. Trocar de idioma mesmo assim?'))return;E[k]=b.dataset.l;return troca(k)}
 try{b.disabled=true;if(b.dataset.a==='oculta'){if(ta.value.trim()!==((h.textos[l]||{}).texto||''))throw new Error('salve a abertura antes');await api('/api/admin/historias/'+k,{oculta:!h.oculta})}
  else await api('/api/admin/historias/'+k,{lang:l,texto:ta.value,publicado:s.querySelector('input').checked});
  await ler();troca(k);document.querySelector('section[data-s="'+k+'"] .m').textContent='Salvo.'}catch(x){b.disabled=false;s.querySelector('.m').textContent='Erro: '+x.message}});
ler().then(()=>{document.getElementById('h').innerHTML=H.map(sec).join('')}).catch(e=>{document.getElementById('h').textContent='Erro: '+e.message});
</script></body></html>`;

module.exports = { montarHistorias, historiasComTexto, noAr };
