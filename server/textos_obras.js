// server/textos_obras.js — Textos das obras, em até 6 idiomas
// ─────────────────────────────────────────────────────────────────────────────
// Tabela obra_textos: um texto por obra e por idioma (pt, en, fr, es, it, de).
// Só os textos marcados como publicados aparecem no site e entram no sitemap.
//
//   /textos                         — painel para colar e publicar os textos
//   GET  /api/admin/textos          — todos os textos (resumo)
//   GET  /api/admin/textos/buscar   — procura obras por título ou autor (?q=)
//   GET  /api/admin/textos/obra/:id — a obra e os textos dela em cada idioma
//   POST /api/admin/textos/obra/:id — grava { lang, titulo, texto, publicado }
//   DELETE /api/admin/textos/obra/:id/:lang
//
// A página pública /obra/<id> (paginas_publicas.js) mostra o texto e passa a ser
// indexada; /obra/<id>?lang=en é a versão em inglês, e assim por diante.
//
// COMO LIGAR (1 linha no server.js, ANTES das páginas públicas):
//     require("./textos_obras").montarTextosObras(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const IDIOMAS = ["pt", "en", "fr", "es", "it", "de"];
const NOME_IDIOMA = { pt: "Português", en: "English", fr: "Français", es: "Español", it: "Italiano", de: "Deutsch" };

let aoMudar = () => {};
function quandoMudar(fn) { aoMudar = fn; }

async function garantirTabela(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS obra_textos (
      obra_id       TEXT NOT NULL,
      lang          TEXT NOT NULL,
      titulo        TEXT,
      texto         TEXT NOT NULL,
      publicado     BOOLEAN NOT NULL DEFAULT FALSE,
      criado_em     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (obra_id, lang)
    )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_obra_textos_pub ON obra_textos (publicado, obra_id)`);
}

// Textos publicados de uma obra: { pt: {titulo, texto, atualizado_em}, en: … }
async function textosDaObra(pool, id) {
  try {
    const r = await pool.query(`SELECT lang, titulo, texto, atualizado_em FROM obra_textos
                                WHERE obra_id = $1 AND publicado ORDER BY lang`, [id]);
    const out = {};
    for (const x of r.rows) if (IDIOMAS.includes(x.lang)) out[x.lang] = x;
    return out;
  } catch { return {}; }
}

// Para o sitemap: [{ obra_id, langs: [...], atualizado_em }]
async function obrasComTexto(pool) {
  try {
    const r = await pool.query(`
      SELECT t.obra_id, array_agg(t.lang ORDER BY t.lang) AS langs, max(t.atualizado_em) AS atualizado_em
      FROM obra_textos t JOIN artworks a ON a.id = t.obra_id
      WHERE t.publicado AND a.image_url IS NOT NULL AND a.image_url <> ''
        AND COALESCE(a.status,'publicada') = 'publicada'
      GROUP BY t.obra_id ORDER BY t.obra_id`);
    return r.rows.map(x => ({ ...x, langs: x.langs.filter(l => IDIOMAS.includes(l)) }));
  } catch { return []; }
}

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Textos entregues por André em arquivo (server/dados/textos_*.json): cada um é gravado
// uma única vez, já publicado, na obra que casa com o título, o autor e a data.
// A tabela obra_textos_sementes guarda o que já foi aplicado — se André apagar ou mudar
// o texto em /textos depois, a semente não volta a escrever por cima.
async function aplicarSementes(pool) {
  const dir = require("path").join(__dirname, "dados");
  const fs = require("fs");
  let arquivos = [];
  try { arquivos = fs.readdirSync(dir).filter(f => /^textos_.*\.json$/.test(f)); } catch { return; }
  await pool.query(`CREATE TABLE IF NOT EXISTS obra_textos_sementes (
    chave TEXT PRIMARY KEY, obra_id TEXT, aplicado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  let gravados = 0;
  for (const arq of arquivos) {
    let lista = [];
    try { lista = JSON.parse(fs.readFileSync(require("path").join(dir, arq), "utf8")); } catch (e) {
      console.log(`✍️  Sementes de texto — ${arq} ilegível:`, e.message); continue;
    }
    for (const s of lista) {
      try {
        const ja = await pool.query(`SELECT 1 FROM obra_textos_sementes WHERE chave = $1`, [s.chave]);
        if (ja.rows.length) continue;
        const r = await pool.query(`
          SELECT id, title, artist, date FROM artworks
          WHERE title ILIKE ANY($1::text[]) AND artist ILIKE ANY($2::text[])
            AND image_url IS NOT NULL AND image_url <> '' AND COALESCE(status,'publicada') = 'publicada'
          ORDER BY (ala_id IS NOT NULL AND ala_id <> 'entrada') DESC,
                   (COALESCE(date,'') ILIKE $3) DESC,
                   (lower(title) = lower($4)) DESC,
                   (COALESCE(instituicao, museum, '') <> '') DESC, id
          LIMIT 5`, [s.busca.titulos, s.busca.autores, s.busca.data || "%", s.titulo]);
        if (!r.rows.length) { console.log(`✍️  Semente "${s.chave}": nenhuma obra encontrada — cole o texto em /textos`); continue; }
        const o = r.rows[0];
        if (r.rows.length > 1) console.log(`✍️  Semente "${s.chave}": ${r.rows.length} candidatas, escolhida ${o.id} (${o.title}, ${o.date || "s/d"})`);
        const tem = await pool.query(`SELECT 1 FROM obra_textos WHERE obra_id = $1 AND lang = 'pt'`, [o.id]);
        if (!tem.rows.length) {
          await pool.query(`INSERT INTO obra_textos (obra_id, lang, titulo, texto, publicado) VALUES ($1, 'pt', $2, $3, TRUE)`,
            [o.id, s.titulo, s.texto]);
          gravados++;
        }
        await pool.query(`INSERT INTO obra_textos_sementes (chave, obra_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [s.chave, o.id]);
        console.log(`✍️  Semente "${s.chave}" → obra ${o.id} (${o.title})`);
      } catch (e) { console.log(`✍️  Semente "${s.chave}":`, e.message); }
    }
  }
  if (gravados) aoMudar();
}

function montarTextosObras(app, pool) {
  garantirTabela(pool)
    .then(() => aplicarSementes(pool))
    .catch(e => console.log("✍️  Textos das obras — tabela:", e.message));

  // Texto publicado de uma obra num idioma, para a página da obra no site.
  // Sem texto nesse idioma → 404 (o visitante vê a obra ampliada, como sempre).
  app.get("/api/obra/:id/texto", async (req, res) => {
    const lang = IDIOMAS.includes(req.query.lang) ? req.query.lang : "pt";
    try {
      const r = await pool.query(`SELECT titulo, texto FROM obra_textos WHERE obra_id = $1 AND lang = $2 AND publicado`,
        [req.params.id, lang]);
      res.set("Cache-Control", "public, max-age=300");
      if (!r.rows[0]) return res.status(404).json({ texto: null });
      const t = r.rows[0];
      res.json({ titulo: t.titulo || null, paragrafos: t.texto.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/textos", async (req, res) => {
    try {
      const r = await pool.query(`
        SELECT t.obra_id, t.lang, t.titulo, t.publicado, length(t.texto) AS tamanho, t.atualizado_em,
               a.title, a.artist, a.ala_id
        FROM obra_textos t LEFT JOIN artworks a ON a.id = t.obra_id
        ORDER BY t.atualizado_em DESC`);
      res.json({ textos: r.rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/textos/buscar", async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.json({ obras: [] });
    try {
      const r = await pool.query(`
        SELECT id, title, artist, date, ala_id, image_url FROM artworks
        WHERE (title ILIKE $1 OR artist ILIKE $1 OR id = $2) AND image_url IS NOT NULL
          AND COALESCE(status,'publicada') = 'publicada'
        ORDER BY (ala_id IN ('retratos','historico','pessoas_reais','cores')) DESC, title LIMIT 30`,
        [`%${q}%`, q]);
      res.json({ obras: r.rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/textos/obra/:id", async (req, res) => {
    try {
      const o = (await pool.query(`SELECT id, title, artist, date, ala_id, image_url FROM artworks WHERE id = $1`, [req.params.id])).rows[0];
      if (!o) return res.status(404).json({ error: "obra não encontrada" });
      const t = (await pool.query(`SELECT lang, titulo, texto, publicado, atualizado_em FROM obra_textos WHERE obra_id = $1`, [o.id])).rows;
      res.json({ obra: o, textos: Object.fromEntries(t.map(x => [x.lang, x])) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/admin/textos/obra/:id", async (req, res) => {
    const { lang, titulo, texto, publicado } = req.body || {};
    if (!IDIOMAS.includes(lang)) return res.status(400).json({ error: "idioma inválido" });
    if (!String(texto || "").trim()) return res.status(400).json({ error: "texto vazio" });
    try {
      const o = (await pool.query(`SELECT id FROM artworks WHERE id = $1`, [req.params.id])).rows[0];
      if (!o) return res.status(404).json({ error: "obra não encontrada" });
      await pool.query(`
        INSERT INTO obra_textos (obra_id, lang, titulo, texto, publicado)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (obra_id, lang) DO UPDATE SET titulo = EXCLUDED.titulo, texto = EXCLUDED.texto,
          publicado = EXCLUDED.publicado, atualizado_em = NOW()`,
        [o.id, lang, String(titulo || "").trim() || null, String(texto).replace(/\r\n/g, "\n").trim(), !!publicado]);
      aoMudar();
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.delete("/api/admin/textos/obra/:id/:lang", async (req, res) => {
    try {
      await pool.query(`DELETE FROM obra_textos WHERE obra_id = $1 AND lang = $2`, [req.params.id, req.params.lang]);
      aoMudar();
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/textos", (req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(PAINEL);
  });

  console.log("✍️  Textos das obras — /textos (painel) · 6 idiomas");
}

const PAINEL = `<!DOCTYPE html><html lang="pt"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>GERMANUS — Textos das obras</title>
<style>
body{margin:0;font-family:system-ui,sans-serif;background:#f6f3ee;color:#1b1714}
main{max-width:820px;margin:0 auto;padding:20px 16px 60px}
h1{font-family:Georgia,serif;font-size:28px;margin:4px 0 6px}
p.sub{color:#6b625a;margin:0 0 18px}
input,textarea,select{font:inherit;font-size:16px;width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cfc6bb;border-radius:8px;background:#fff}
textarea{min-height:340px;line-height:1.5}
button{font:inherit;font-size:16px;padding:10px 16px;border-radius:8px;border:1px solid #1b1714;background:#1b1714;color:#fff;cursor:pointer;min-height:44px}
button.sec{background:#fff;color:#1b1714}
.card{background:#fff;border:1px solid #e3dbd0;border-radius:12px;padding:14px;margin:12px 0}
.res{display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid #eee;cursor:pointer}
.res img{width:48px;height:60px;object-fit:cover;border-radius:4px;background:#ddd}
.res small{color:#6b625a;display:block}
.langs{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.langs button{background:#fff;color:#1b1714;padding:8px 12px}
.langs button.on{background:#1b1714;color:#fff}
.langs button .ok{color:#3c8a4e}
label{display:block;font-size:14px;color:#6b625a;margin:12px 0 4px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}
.msg{margin-top:10px;font-size:14px}
table{width:100%;border-collapse:collapse;font-size:14px}
td{padding:8px 6px;border-top:1px solid #eee;vertical-align:top}
a{color:#7a2430}
</style></head><body><main>
<h1>Textos das obras</h1>
<p class="sub">Procure a obra, escolha o idioma, cole o texto e publique. A obra com texto publicado passa a ter página própria no Google, em cada idioma publicado.</p>
<div class="card"><label for="q">Procurar obra (título, autor ou id)</label><input id="q" type="search" autocomplete="off" placeholder="Ex.: Fala do Trono, Benczúr, Duchess of York"><div id="res"></div></div>
<div class="card" id="ed" hidden>
  <div id="obra"></div>
  <div class="langs" id="langs"></div>
  <label for="tt">Título da página (opcional; sem ele, usa o título da obra)</label><input id="tt">
  <label for="tx">Texto (parágrafos separados por linha em branco)</label><textarea id="tx"></textarea>
  <div class="row"><label style="margin:0;display:flex;gap:8px;align-items:center;color:#1b1714"><input id="pub" type="checkbox" style="width:auto"> Publicado</label></div>
  <div class="row"><button id="salvar">Salvar</button><button class="sec" id="ver">Ver a página</button><button class="sec" id="apagar">Apagar este idioma</button></div>
  <div class="msg" id="msg"></div>
</div>
<div class="card"><h2 style="font-family:Georgia,serif;margin:0 0 6px">Textos gravados</h2><div id="lista">Carregando…</div></div>
</main><script>
const L=${JSON.stringify(IDIOMAS)}, N=${JSON.stringify(NOME_IDIOMA)};
let obra=null, textos={}, lang='pt';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(u,o){const r=await fetch(u,o);const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||r.status);return j}
let t0;document.getElementById('q').addEventListener('input',e=>{clearTimeout(t0);t0=setTimeout(()=>buscar(e.target.value),300)});
async function buscar(q){const el=document.getElementById('res');if(q.trim().length<2){el.innerHTML='';return}
  const d=await api('/api/admin/textos/buscar?q='+encodeURIComponent(q));
  el.innerHTML=d.obras.length?d.obras.map(o=>'<div class="res" data-id="'+esc(o.id)+'"><img src="'+esc(o.image_url)+'" alt=""><div><b>'+esc(o.title)+'</b><small>'+esc(o.artist||'')+(o.date?' · '+esc(o.date):'')+' · '+esc(o.ala_id||'')+'</small></div></div>').join(''):'<p class="sub">Nada encontrado.</p>'}
document.getElementById('res').addEventListener('click',e=>{const r=e.target.closest('.res');if(r)abrir(r.dataset.id)});
async function abrir(id){const d=await api('/api/admin/textos/obra/'+encodeURIComponent(id));obra=d.obra;textos=d.textos;
  document.getElementById('ed').hidden=false;
  document.getElementById('obra').innerHTML='<b>'+esc(obra.title)+'</b><br><span class="sub">'+esc(obra.artist||'')+(obra.date?' · '+esc(obra.date):'')+' · id '+esc(obra.id)+'</span>';
  mostrar(textos.pt||!Object.keys(textos).length?'pt':Object.keys(textos)[0]);document.getElementById('ed').scrollIntoView({behavior:'smooth'})}
function mostrar(l){lang=l;const t=textos[l]||{};
  document.getElementById('langs').innerHTML=L.map(x=>'<button data-l="'+x+'" class="'+(x===l?'on':'')+'">'+N[x]+(textos[x]?(textos[x].publicado?' <span class="ok">●</span>':' ○'):'')+'</button>').join('');
  document.getElementById('tt').value=t.titulo||'';document.getElementById('tx').value=t.texto||'';document.getElementById('pub').checked=t.publicado!==undefined?!!t.publicado:true;document.getElementById('msg').textContent=''}
document.getElementById('langs').addEventListener('click',e=>{const b=e.target.closest('button');if(b)mostrar(b.dataset.l)});
document.getElementById('salvar').onclick=async()=>{const m=document.getElementById('msg');try{
  await api('/api/admin/textos/obra/'+encodeURIComponent(obra.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lang,titulo:document.getElementById('tt').value,texto:document.getElementById('tx').value,publicado:document.getElementById('pub').checked})});
  m.textContent='Salvo ('+N[lang]+').';const d=await api('/api/admin/textos/obra/'+encodeURIComponent(obra.id));textos=d.textos;mostrar(lang);m.textContent='Salvo ('+N[lang]+').';lista()}catch(e){m.textContent='Erro: '+e.message}};
document.getElementById('ver').onclick=()=>window.open('/obra/'+encodeURIComponent(obra.id)+(lang==='pt'?'':'?lang='+lang),'_blank');
document.getElementById('apagar').onclick=async()=>{if(!textos[lang]||!confirm('Apagar o texto em '+N[lang]+'?'))return;
  await api('/api/admin/textos/obra/'+encodeURIComponent(obra.id)+'/'+lang,{method:'DELETE'});delete textos[lang];mostrar(lang);lista()};
async function lista(){const d=await api('/api/admin/textos');const g={};for(const t of d.textos){(g[t.obra_id]=g[t.obra_id]||{t,ls:[]}).ls.push(t)}
  const v=Object.values(g);document.getElementById('lista').innerHTML=v.length?'<table>'+v.map(({t,ls})=>'<tr><td><a href="#" data-id="'+esc(t.obra_id)+'">'+esc(t.title||t.obra_id)+'</a><br><span class="sub">'+esc(t.artist||'')+'</span></td><td>'+ls.map(x=>x.lang+(x.publicado?' ●':' ○')).join(' · ')+'</td></tr>').join('')+'</table><p class="sub">● publicado · ○ rascunho</p>':'<p class="sub">Nenhum texto ainda.</p>'}
document.getElementById('lista').addEventListener('click',e=>{const a=e.target.closest('a[data-id]');if(a){e.preventDefault();abrir(a.dataset.id)}});
lista();
</script></body></html>`;

module.exports = { montarTextosObras, textosDaObra, obrasComTexto, quandoMudar, mudou: () => aoMudar(), IDIOMAS };
