// server/triagem_ui.js — Aba de Triagem (revisão de direitos autorais)
// ─────────────────────────────────────────────────────────────────────────────
// Separa as obras que a triagem marcou (🟡 verificar / 🔴 risco) num painel PRÓPRIO,
// fora da Entrada comum (para não misturar com as importações novas).
// Aqui você pode, obra a obra:
//   • CORRIGIR título, artista, data/ano ali mesmo (inline)
//   • RE-VERIFICAR (roda a triagem de novo — ex.: corrigiu "Monet" → vira 🟢)
//   • PUBLICAR (libera para o site) ou ARQUIVAR (descarta, mantém no banco)
//
// COMO LIGAR (1 linha no server.js, ANTES do app.get("*")):
//     require("./triagem_ui").montarTriagem(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const { enriquecerObra } = require("./enriquecedor");

function montarTriagem(app, pool) {

  // salvar correções de metadados (título/artista/data)
  // ficha_manual=TRUE: o agente de fichas (/fichas) não mexe mais nesta obra
  pool.query(`ALTER TABLE artworks ADD COLUMN IF NOT EXISTS ficha_manual BOOLEAN DEFAULT FALSE`).catch(() => {});
  app.post("/api/triagem/salvar", async (req, res) => {
    try {
      const { id, title, artist, date } = req.body || {};
      if (!id) return res.status(400).json({ error: "id obrigatório" });
      await pool.query(
        `UPDATE artworks SET title=$2, artist=$3, date=$4, ficha_manual=TRUE WHERE id=$1`,
        [id, (title || "").trim(), (artist || "").trim(), (date || "").trim()]
      );
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // { id } ou { ids: [...] } (até 500)
  const idsDe = (b) => (Array.isArray(b?.ids) ? b.ids : b?.id ? [b.id] : []).map(String).filter(Boolean).slice(0, 500);

  // publicar (libera para o site): direitos 🟢 por decisão sua. Só vai ao site quem
  // tem ala; sem ala, fica verde na Entrada e sobe quando a ala for aceita no /agente.
  app.post("/api/triagem/publicar", async (req, res) => {
    try {
      const ids = idsDe(req.body);
      if (!ids.length) return res.status(400).json({ error: "nenhuma obra" });
      const alas = Object.keys(require("./agente_alas").ALAS);
      // ala: a que a obra já tem; se está na Entrada, a sugerida pelo agente (vira decisão sua)
      const pub = await pool.query(
        `UPDATE artworks SET status='publicada', triagem='verde',
                ala_id      = CASE WHEN ala_id = ANY($2::text[]) THEN ala_id ELSE ala_sugerida END,
                ala_decisao = CASE WHEN ala_id = ANY($2::text[]) THEN ala_decisao ELSE COALESCE(ala_decisao,'1') END
          WHERE id = ANY($1::text[]) AND (ala_id = ANY($2::text[]) OR ala_sugerida = ANY($2::text[]))
            AND image_url IS NOT NULL AND image_url<>''`, [ids, alas]);
      const ver = await pool.query(
        `UPDATE artworks SET triagem='verde'
          WHERE id = ANY($1::text[]) AND COALESCE(status,'publicada') NOT IN ('publicada','arquivada')`, [ids]);
      res.json({ ok: true, publicadas: pub.rowCount, sem_ala: ver.rowCount });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // arquivar (descarta do site, mantém no banco); obras de exposição não são tocadas
  app.post("/api/triagem/arquivar", async (req, res) => {
    try {
      const ids = idsDe(req.body);
      if (!ids.length) return res.status(400).json({ error: "nenhuma obra" });
      let r;
      try {
        r = await pool.query(`UPDATE artworks SET status='arquivada' WHERE id = ANY($1::text[])
                                AND NOT EXISTS (SELECT 1 FROM colecao_obras co WHERE co.obra_id=artworks.id)`, [ids]);
      } catch {
        r = await pool.query(`UPDATE artworks SET status='arquivada' WHERE id = ANY($1::text[])`, [ids]);
      }
      res.json({ ok: true, arquivadas: r.rowCount });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // re-verificar: roda a triagem de novo nessa obra (usa os dados já corrigidos)
  app.post("/api/triagem/reverificar", async (req, res) => {
    try {
      const { id } = req.body || {};
      const r = await pool.query(
        `SELECT id,title,artist,date,museum,credit,style FROM artworks WHERE id=$1`, [id]
      );
      if (r.rowCount === 0) return res.status(404).json({ error: "não encontrada" });
      const faixa = await enriquecerObra(pool, r.rows[0]);
      res.json({ ok: true, faixa });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // dados da aba (JSON) — paginado
  app.get("/api/triagem/lista", async (req, res) => {
    try {
      const faixa = ["amarelo", "vermelho"].includes(req.query.faixa) ? req.query.faixa : null;
      const offset = Math.max(parseInt(req.query.offset || "0", 10) || 0, 0);
      const filtro = faixa ? `triagem=$1` : `triagem IN ('amarelo','vermelho')`;
      const params = faixa ? [faixa] : [];
      const r = await pool.query(
        `SELECT id,title,artist,date,triagem,image_url,museum
           FROM artworks WHERE ${filtro}
          ORDER BY triagem DESC, indexed_at ASC
          LIMIT 100 OFFSET ${offset}`, params
      );
      const tot = await pool.query(
        `SELECT COUNT(*) FILTER (WHERE triagem='amarelo') AS amarelo,
                COUNT(*) FILTER (WHERE triagem='vermelho') AS vermelho
           FROM artworks`
      );
      res.json({ obras: r.rows, ...tot.rows[0], offset });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // painel visual
  app.get("/triagem", async (req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(`<!DOCTYPE html><html lang="pt"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Germanus — Triagem</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#0a0a0a;color:#e0e0e0;font-family:-apple-system,Segoe UI,sans-serif;padding:24px;max-width:1100px;margin:0 auto}
h1{font-size:20px;color:#fff}.sub{color:#666;font-size:12px;margin:4px 0 20px}
a{color:#378ADD;text-decoration:none}
.tabs{display:flex;gap:8px;margin-bottom:18px;flex-wrap:wrap}
.tabs button{padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;cursor:pointer;font-size:12px}
.tabs button.on{background:#e0a23a22;border-color:#e0a23a55;color:#e0a23a}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px}
.card{background:#141414;border:1px solid #222;border-radius:10px;overflow:hidden;display:flex;flex-direction:column}
.card img{width:100%;height:150px;object-fit:cover;background:#000}
.card .b{padding:10px;display:flex;flex-direction:column;gap:6px}
.tag{font-size:10px;font-weight:700;padding:2px 7px;border-radius:5px;align-self:flex-start;text-transform:uppercase}
.tag.amarelo{background:#e0a23a22;color:#e0a23a}.tag.vermelho{background:#e24b4a22;color:#e24b4a}
.card label{font-size:9px;color:#666;text-transform:uppercase}
.card input{width:100%;padding:5px 7px;border-radius:5px;border:1px solid #2a2a2a;background:#0e0e0e;color:#eee;font-size:12px}
.acts{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}
.acts button{flex:1;min-width:70px;padding:6px;border-radius:6px;border:1px solid #2a2a2a;background:#161616;color:#ccc;cursor:pointer;font-size:11px}
.acts .pub{background:#1D9E7522;border-color:#1D9E7555;color:#5fd6a8}
.acts .arq{background:#e24b4a18;border-color:#e24b4a44;color:#e88}
.acts .rev{background:#378add22;border-color:#378add55;color:#8bc0f5}
.acts .sav{background:#2a2a2a}
.more{margin:20px auto;display:block;padding:10px 20px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;cursor:pointer}
.msg{font-size:10px;margin-top:4px;min-height:12px}
</style></head><body>
<h1>GERMANUS.Art — Triagem de Direitos</h1>
<p class="sub"><a href="/banco">← banco</a> · <a href="/enriquecimento">enriquecimento</a> · corrija, re-verifique e decida obra a obra · régua: domínio público = morte do autor +70 anos (ou obra anterior a 1875)</p>

<div class="tabs">
  <button id="t_todas" class="on" onclick="carregar(null)">Todas</button>
  <button id="t_amarelo" onclick="carregar('amarelo')">🟡 Verificar (<span id="c_a">–</span>)</button>
  <button id="t_vermelho" onclick="carregar('vermelho')">🔴 Risco (<span id="c_v">–</span>)</button>
</div>

<div id="lote" style="background:#141414;border:1px solid #2a2a2a;border-radius:10px;padding:12px 14px;margin-bottom:18px;font-size:13px">
  <b style="color:#fff">Re-verificar todos os 🟡 de uma vez</b>
  <p style="color:#888;font-size:12px;margin:4px 0 10px"><b>1. Analisar</b> lê as datas de vida que o museu gravou junto do nome do artista e procura a data de morte no Wikidata. Só grava a sugestão: nada muda no site. Se parar ou o servidor reiniciar, é só analisar de novo que continua de onde parou. <b>2. Aplicar</b> publica as 🟢 sugeridas (morte há mais de 70 anos) que já têm ala e imagem boa; as outras 🟢 ficam verdes na Entrada, esperando a ala. Marca as 🔴 sugeridas como risco. Entram também as obras que nunca passaram pela triagem. As 🔴 atuais não são tocadas.</p>
  <p style="margin:6px 0 10px"><a href="/aprovacao" style="color:#c9a96e">→ Aprovar as 🟢 da Entrada em tamanho grande, separadas (pintura ocidental, não ocidental, texto, desenho…)</a></p>
  <div style="display:flex;gap:8px;flex-wrap:wrap">
    <button onclick="analisarLote()" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px">🔍 1. Analisar</button>
    <button onclick="pararLote()" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px;color:#888">Parar</button>
    <button onclick="aplicarLote()" style="padding:8px 14px;border-radius:8px;border:1px solid #1D9E7555;background:#1D9E7522;color:#1D9E75;font-size:12px">✓ 2. Aplicar (publicar 🟢)</button>
  </div>
  <div id="l_st" style="margin-top:10px;color:#ccc"></div>
  <div style="margin-top:12px;padding-top:10px;border-top:1px solid #222">
    <b style="color:#fff">🧾 Não parecem pintura</b>
    <p style="color:#888;font-size:12px;margin:4px 0 8px">Manuscritos, cartas, documentos, mapas, fotos, gravuras e desenhos: pelo título, pela técnica ou pelo que o agente viu. O passo 2 não publica nenhuma delas. Confira as miniaturas e arquive.</p>
    <div id="np_st" style="color:#ccc;margin-bottom:8px"></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button onclick="verNP('entrada')" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px">Ver na Entrada</button>
      <button onclick="arquivarNPTodas()" style="padding:8px 14px;border-radius:8px;border:1px solid #E24B4A55;background:#E24B4A22;color:#E24B4A;font-size:12px">Arquivar todas as da Entrada</button>
      <button onclick="verNP('site')" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px">Ver as que já estão no site</button>
      <button id="np_desf" onclick="desfazerNP()" style="display:none;padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#888;font-size:12px">Desfazer último arquivamento</button>
    </div>
    <div id="np_res" style="margin-top:8px;max-height:520px;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px"></div>
    <button id="np_mais" onclick="maisNP()" style="display:none;margin-top:8px;padding:6px 12px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px">Mais</button>
  </div>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
    <button onclick="verSug('verde')" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px">Ver 🟢 sugeridas</button>
    <button onclick="verSug('vermelho')" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px">Ver 🔴 sugeridas</button>
    <button onclick="verSug('amarelo')" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px">Ver 🟡 sem resposta</button>
    <button onclick="verConferir()" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px;color:#666">⚠️ Publicadas para conferir</button>
    <button onclick="refazerLote()" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px;color:#666">Recomeçar análise</button>
  </div>
  <div id="l_res" style="margin-top:8px;max-height:420px;overflow:auto;font-size:12px"></div>
  <button id="l_mais" onclick="maisSug()" style="padding:8px 14px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#ccc;font-size:12px;display:none;margin-top:6px">Mais ↓</button>
</div>

<div class="grid" id="grid"></div>
<button class="more" id="more" onclick="mais()" style="display:none">Carregar mais ↓</button>

<script>
let faixaAtual = null, offset = 0;

function card(o){
  const t = (o.triagem||'amarelo');
  return \`<div class="card" id="card_\${o.id}" data-sel-id="\${o.id}">
    <img src="\${o.image_url||''}" onerror="this.style.opacity=.2">
    <div class="b">
      <span class="tag \${t}">\${t==='vermelho'?'🔴 risco':'🟡 verificar'}</span>
      <label>Título</label><input id="ti_\${o.id}" value="\${(o.title||'').replace(/"/g,'&quot;')}">
      <label>Artista</label><input id="ar_\${o.id}" value="\${(o.artist||'').replace(/"/g,'&quot;')}">
      <label>Ano/Data</label><input id="da_\${o.id}" value="\${(o.date||'').replace(/"/g,'&quot;')}">
      <div class="acts">
        <button class="sav" onclick="salvar('\${o.id}')">💾 Salvar</button>
        <button class="rev" onclick="reverificar('\${o.id}')">🔄 Re-verificar</button>
      </div>
      <div class="acts">
        <button class="pub" onclick="publicar('\${o.id}')">✓ Publicar</button>
        <button class="arq" onclick="arquivar('\${o.id}')">✕ Arquivar</button>
      </div>
      <div class="msg" id="ms_\${o.id}"></div>
    </div>
  </div>\`;
}

async function carregar(faixa){
  faixaAtual = faixa; offset = 0;
  document.getElementById('t_todas').className = faixa===null?'on':'';
  document.getElementById('t_amarelo').className = faixa==='amarelo'?'on':'';
  document.getElementById('t_vermelho').className = faixa==='vermelho'?'on':'';
  document.getElementById('grid').innerHTML = '';
  await mais();
}
async function mais(){
  const q = faixaAtual ? \`?faixa=\${faixaAtual}&offset=\${offset}\` : \`?offset=\${offset}\`;
  const d = await (await fetch('/api/triagem/lista'+q)).json();
  document.getElementById('c_a').textContent = d.amarelo||0;
  document.getElementById('c_v').textContent = d.vermelho||0;
  document.getElementById('grid').insertAdjacentHTML('beforeend', (d.obras||[]).map(card).join(''));
  offset += (d.obras||[]).length;
  document.getElementById('more').style.display = (d.obras||[]).length>=100 ? 'block' : 'none';
}
function msg(id,txt){ const e=document.getElementById('ms_'+id); if(e) e.textContent=txt; }
function some(id){ const c=document.getElementById('card_'+id); if(c){ c.style.opacity=.3; setTimeout(()=>c.remove(),400);} }

async function post(url,body){ return (await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json(); }

async function salvar(id){
  const body={id,title:v('ti_'+id),artist:v('ar_'+id),date:v('da_'+id)};
  const d=await post('/api/triagem/salvar',body);
  msg(id, d.ok?'💾 salvo':'erro');
}
async function reverificar(id){
  await salvar(id); // salva antes de re-verificar
  msg(id,'⏳ re-verificando...');
  const d=await post('/api/triagem/reverificar',{id});
  if(d.ok){
    if(d.faixa==='verde'){ msg(id,'🟢 virou seguro! (publique)'); }
    else msg(id, d.faixa==='vermelho'?'🔴 continua risco':'🟡 continua a verificar');
  } else msg(id,'erro: '+(d.error||''));
}
async function publicar(id){ const d=await post('/api/triagem/publicar',{id}); if(d.ok) some(id); }
async function arquivar(id){ const d=await post('/api/triagem/arquivar',{id}); if(d.ok) some(id); }
function v(id){ return document.getElementById(id).value; }

function senhaLote(){ let x=''; try{ x=localStorage.getItem('germ_senha')||''; }catch(e){}
  if(!x){ x=prompt('Senha do painel (a mesma das fichas):')||''; try{ localStorage.setItem('germ_senha',x); }catch(e){} } return x; }
async function apiLote(url,opt){ const r=await fetch(url,{...(opt||{}),headers:{'Content-Type':'application/json','x-senha':senhaLote()}});
  const j=await r.json().catch(()=>({})); if(r.status===401){ try{localStorage.removeItem('germ_senha');}catch(e){} throw new Error('senha inválida'); }
  if(!r.ok) throw new Error(j.error||r.status); return j; }
let timerLote=null, sugFaixa='verde', sugOff=0;
const corF={verde:'#1D9E75',vermelho:'#E24B4A',amarelo:'#e0a23a'};
const escL=t=>String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;');
async function analisarLote(refazer){ try{ const d=await apiLote('/api/triagem/lote/analisar',{method:'POST',body:JSON.stringify({refazer:!!refazer})});
  if(!d.ok) alert(d.mensagem||'não iniciou'); acompanhar(); }catch(e){ alert(e.message); } }
function refazerLote(){ if(confirm('Apagar as sugestões já feitas e analisar tudo de novo?')) analisarLote(true); }
async function pararLote(){ try{ await apiLote('/api/triagem/lote/parar',{method:'POST'}); acompanhar(); }catch(e){ alert(e.message); } }
async function aplicarLote(){
  try{ const st=await apiLote('/api/triagem/lote/status'); const b=st.banco||{};
    if(!confirm('Publicar '+b.sugere_verde+' obras 🟢 e marcar '+b.sugere_vermelho+' como 🔴?'+(b.analisadas<b.amarelas?'\\n\\n('+(b.amarelas-b.analisadas)+' 🟡 ainda não foram analisadas e continuam como estão.)':''))) return;
    const d=await apiLote('/api/triagem/lote/aplicar',{method:'POST'});
    if(!d.ok){ alert(d.mensagem); return; }
    alert('Pronto: '+d.publicadas+' publicadas no site · '+d.verdes_na_entrada+' 🟢 ficaram na Entrada (ainda sem ala aceita ou com imagem/tipo a conferir) · '+d.vermelhas+' marcadas 🔴 · '+d.devolvidas+' publicadas sem ala voltaram para a Entrada.'); acompanhar(); carregar(faixaAtual);
  }catch(e){ alert(e.message); } }
async function acompanhar(){
  clearTimeout(timerLote);
  let d; try{ d=await apiLote('/api/triagem/lote/status'); }catch(e){ document.getElementById('l_st').textContent=e.message; return; }
  const b=d.banco||{};
  document.getElementById('l_st').innerHTML=(d.rodando?'⏳ Analisando: '+d.feitas+' de '+d.alvo+' nesta rodada<br>':'')+
    'Analisadas: '+(b.analisadas||0)+' de '+(b.amarelas||0)+' 🟡 · sugestão 🟢 '+(b.sugere_verde||0)+' · 🔴 '+(b.sugere_vermelho||0)+' · 🟡 '+(b.sugere_amarelo||0)+
    (d.erro?'<br>erro: '+escL(d.erro):'');
  if(d.rodando) timerLote=setTimeout(acompanhar,4000);
}
let modoLista='sug';
async function verConferir(){ modoLista='conf'; sugOff=0; document.getElementById('l_res').innerHTML=''; await maisSug(); }
async function arquivarConf(id,btn){ if(!confirm('Arquivar esta obra (sai do site, fica no banco)?')) return;
  const d=await post('/api/triagem/arquivar',{id}); if(d.ok){ btn.closest('div[data-id]').style.opacity=.3; btn.remove(); } }
async function verSug(f){ modoLista='sug'; sugFaixa=f; sugOff=0; document.getElementById('l_res').innerHTML=''; await maisSug(); }
async function maisSug(){
  try{ const conf=modoLista==='conf';
    const d=await apiLote(conf?'/api/triagem/lote/conferir?offset='+sugOff:'/api/triagem/lote/sugestoes?faixa='+sugFaixa+'&offset='+sugOff);
    if(conf && !sugOff && !(d.obras||[]).length) document.getElementById('l_res').innerHTML='<p style="color:#777;padding:6px 0">Nenhuma obra publicada pelo lote com data posterior à morte do artista.</p>';
    document.getElementById('l_res').insertAdjacentHTML('beforeend',(d.obras||[]).map(r=>
      '<div data-id="'+escL(r.id)+'" data-sel-id="'+escL(r.id)+'" style="display:flex;gap:8px;padding:5px 0 5px 40px;border-bottom:1px solid #1d1d1d"><img src="'+escL(r.image_url)+'" style="width:56px;height:42px;object-fit:cover;border-radius:4px;background:#222" onerror="this.style.opacity=.2">'+
      '<div><span style="color:'+(conf?'#e0a23a':corF[sugFaixa])+'">●</span> '+escL(r.titulo)+' — <span style="color:#999">'+escL(r.artista)+'</span>'+(r.data?' · '+escL(r.data):'')+
      '<br><span style="color:#777">'+escL(r.motivo)+'</span>'+(conf?' <button onclick="arquivarConf(\\''+escL(r.id).replace(/'/g,'')+'\\',this)" style="margin-left:6px;padding:2px 8px;border-radius:6px;border:1px solid #E24B4A55;background:#E24B4A22;color:#E24B4A;font-size:11px">Arquivar</button>':'')+'</div></div>').join(''));
    sugOff+=(d.obras||[]).length; document.getElementById('l_mais').style.display=(d.obras||[]).length>=100?'inline-block':'none';
  }catch(e){ alert(e.message); } }
let npOnde='entrada', npOff=0, npLote=null;
async function statusNP(){ try{ const d=await apiLote('/api/triagem/naopintura/contagem');
  npLote=d.ultimo_lote; document.getElementById('np_desf').style.display=npLote?'inline-block':'none';
  document.getElementById('np_st').textContent=(d.entrada||0)+' na Entrada · '+(d.site||0)+' já publicadas'+(npLote?' · último arquivamento: '+npLote.n+' obras':'');
}catch(e){ document.getElementById('np_st').textContent=e.message; } }
async function verNP(onde){ npOnde=onde; npOff=0; document.getElementById('np_res').innerHTML=''; await maisNP(); }
async function maisNP(){ try{ const d=await apiLote('/api/triagem/naopintura/lista?onde='+npOnde+'&offset='+npOff);
  if(!npOff && !(d.obras||[]).length) document.getElementById('np_res').innerHTML='<p style="color:#777">Nada aqui.</p>';
  document.getElementById('np_res').insertAdjacentHTML('beforeend',(d.obras||[]).map(r=>
    '<div data-np="'+escL(r.id)+'" data-sel-id="'+escL(r.id)+'" style="background:#111;border:1px solid #222;border-radius:6px;overflow:hidden;font-size:11px">'+
    '<a href="'+escL(r.image_url)+'" target="_blank" rel="noopener"><img src="'+escL(r.image_url)+'" loading="lazy" style="width:100%;aspect-ratio:1/1;object-fit:contain;background:#000;display:block" onerror="this.style.opacity=.2"></a>'+
    '<div style="padding:5px 6px;color:#bbb">'+escL(r.titulo).slice(0,70)+'<br><span style="color:#e0a23a">'+escL(r.motivo)+'</span>'+
    '<br><button onclick="arquivarNP(this)" style="margin-top:4px;padding:2px 8px;border-radius:6px;border:1px solid #E24B4A55;background:#E24B4A22;color:#E24B4A;font-size:11px">Arquivar</button></div></div>').join(''));
  npOff+=(d.obras||[]).length; document.getElementById('np_mais').style.display=(d.obras||[]).length>=100?'inline-block':'none';
}catch(e){ alert(e.message); } }
async function arquivarNP(btn){ const box=btn.closest('[data-np]');
  try{ const d=await apiLote('/api/triagem/naopintura/arquivar',{method:'POST',body:JSON.stringify({ids:[box.dataset.np]})});
    box.style.opacity=.25; btn.remove(); statusNP(); }catch(e){ alert(e.message); } }
async function arquivarNPTodas(){ const n=(document.getElementById('np_st').textContent.match(/^(\\d+)/)||[])[1]||'?';
  if(!confirm('Arquivar as '+n+' obras da Entrada que não parecem pintura?\\n\\nNada no site é tocado, nem obras de exposição. Dá para desfazer.')) return;
  try{ const d=await apiLote('/api/triagem/naopintura/arquivar',{method:'POST',body:JSON.stringify({todas:'entrada'})});
    alert(d.arquivadas+' obras arquivadas.'); document.getElementById('np_res').innerHTML=''; statusNP(); acompanhar(); }catch(e){ alert(e.message); } }
async function desfazerNP(){ if(!npLote||!confirm('Desfazer o último arquivamento ('+npLote.n+' obras)?')) return;
  try{ const d=await apiLote('/api/triagem/naopintura/desfazer',{method:'POST',body:JSON.stringify({lote:Number(npLote.lote)})});
    alert(d.restauradas+' obras restauradas.'); statusNP(); }catch(e){ alert(e.message); } }
try{ if(localStorage.getItem('germ_senha')){ acompanhar(); statusNP(); } }catch(e){}
carregar(null);
</script>
<script src="/admin/selecao.js"></script>
<script>
Selecao.iniciar({ acoes: [
  { rotulo: 'Publicar', classe: 'ouro',
    fazer: function(ids){
      return Selecao.emLotes(ids, 500, function(p){ return post('/api/triagem/publicar', { ids: p }); }).then(function(rs){
        var pub = 0, sem = 0;
        rs.forEach(function(r){ if (r.error) throw new Error(r.error); pub += r.publicadas || 0; sem += r.sem_ala || 0; });
        try { acompanhar(); statusNP(); } catch(e){}
        return { msg: pub + ' publicadas' + (sem ? ' · ' + sem + ' ficaram verdes na Entrada (sem ala ainda)' : '') };
      });
    } },
  { rotulo: 'Arquivar', classe: 'perigo',
    confirmar: function(n){ return 'Arquivar ' + n + ' obra(s)? Saem do site e ficam no banco (obras de exposição não são tocadas).'; },
    fazer: function(ids){
      return Selecao.emLotes(ids, 500, function(p){ return post('/api/triagem/arquivar', { ids: p }); }).then(function(rs){
        var n = 0; rs.forEach(function(r){ if (r.error) throw new Error(r.error); n += r.arquivadas || 0; });
        try { acompanhar(); statusNP(); } catch(e){}
        return { msg: n + ' arquivadas' };
      });
    } },
] });
</script>
</body></html>`);
  });

  console.log("⚖️  Triagem montada — /triagem");
}

module.exports = { montarTriagem };
