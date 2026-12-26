// server/admin.js — ADMINISTRAÇÃO: porta única das páginas de gestão
// ─────────────────────────────────────────────────────────────────────────────
// /admin
//   • abre com a senha do painel (a mesma das fichas);
//   • mostra o Painel com os números do site (acervo, filas, visitas);
//   • o botão "Administração", acima do Painel, abre as abas com todas as
//     páginas de gestão (Curadoria 2, Fichas, Triagem, Agente, Banco, Censo…).
//
// Trava: as páginas e rotas de gestão só respondem a quem entrou pelo /admin
// (cookie germ_admin, HttpOnly, 30 dias) ou a quem manda a senha no cabeçalho
// x-senha. Sem isso: página → redireciona para /admin; API → 401.
// As rotas públicas do site (galeria, busca, exposições, atendente, contador de
// visitas, aviso de imagem morta) continuam abertas.
//
// Senha: FICHAS_SENHA (ou NOTICIAS_SENHA / CONSULTA_SENHA, nessa ordem).
// Provisório: depois migramos para login de verdade.
//
// COMO LIGAR (1 linha no server.js, LOGO DEPOIS de app.use(express.json(...)),
// antes de qualquer rota):
//     require("./admin").montarAdmin(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const crypto = require("crypto");

const COOKIE = "germ_admin";
const DURACAO_S = 30 * 24 * 3600;

function senhaAdmin() {
  return (process.env.FICHAS_SENHA || process.env.NOTICIAS_SENHA || process.env.CONSULTA_SENHA || "").trim();
}
function token(senha) {
  return crypto.createHmac("sha256", senha).update("germanus-admin-v1").digest("hex");
}
function iguais(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function lerCookie(req, nome) {
  const m = String(req.headers.cookie || "").match(new RegExp("(?:^|;\\s*)" + nome + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : null;
}
function autenticado(req) {
  const s = senhaAdmin();
  if (!s) return true; // sem senha configurada: não tranca (evita trancar você fora)
  const c = lerCookie(req, COOKIE);
  if (c && iguais(c, token(s))) return true;
  const h = String(req.get("x-senha") || "").trim();
  return !!h && iguais(h, s);
}

// ─── O que fica trancado ─────────────────────────────────────────────────────
// Páginas de gestão (e suas subrotas)
const PAGINAS = ["/banco", "/censo", "/agente", "/atendente", "/curadoria", "/curadoria2", "/fichas",
                 "/triagem", "/enriquecimento", "/europeana", "/museus", "/medidor", "/consulta",
                 "/noticias-admin", "/colecoes", "/aplicar-curadoria", "/textos", "/historias-textos", "/guiado-uso"];
// APIs de gestão: prefixos (tudo abaixo deles) e caminhos exatos
const API_PREFIXOS = ["/api/admin/", "/api/agente/", "/api/curadoria/", "/api/curadoria2/", "/api/fichas/",
  "/api/triagem/", "/api/enriquecer/", "/api/europeana/", "/api/museus/", "/api/medidor/",
  "/api/consulta/", "/api/hd/", "/api/importar/", "/api/carregar/", "/api/cache/", "/api/semeador/",
  "/api/commons/", "/api/r2/", "/api/noticias/", "/api/paginas/", "/api/colecoes/",
  "/api/atendente/verbete", "/api/atendente/perguntas"];
const API_EXATAS = new Set(["/api/censo", "/api/visitas", "/api/obra/mortas"]);
// exceções dentro dos prefixos acima (públicas ou de entrada)
const LIVRES = new Set(["/api/admin/entrar", "/api/admin/sair", "/api/admin/estado"]);

function precisaSenha(p) {
  if (LIVRES.has(p)) return false;
  if (API_EXATAS.has(p)) return true;
  if (API_PREFIXOS.some(x => p.startsWith(x))) return true;
  return PAGINAS.some(x => p === x || p.startsWith(x + "/"));
}

// ─── Tentativas de senha (memória; por IP, 10 a cada 15 min) ─────────────────
const tentativas = new Map();
function ipDe(req) {
  // o proxy do Railway acrescenta o IP real no FIM da lista (o começo pode ser forjado)
  const l = String(req.headers["x-forwarded-for"] || "").split(",").map(x => x.trim()).filter(Boolean);
  return l.length ? l[l.length - 1] : String(req.socket.remoteAddress || "");
}
function bloqueado(ip) {
  const t = tentativas.get(ip), agora = Date.now();
  if (!t || agora - t.inicio > 15 * 60 * 1000) return false;
  return t.n >= 10;
}
function falhou(ip) {
  const t = tentativas.get(ip), agora = Date.now();
  if (!t || agora - t.inicio > 15 * 60 * 1000) tentativas.set(ip, { inicio: agora, n: 1 });
  else t.n++;
}

// ─── Abas ────────────────────────────────────────────────────────────────────
const ABAS = [
  ["Acervo", [["curadoria2", "Curadoria 2", "/curadoria2"], ["curadoria", "Curadoria", "/curadoria"],
              ["agente", "Agente de alas", "/agente"], ["fichas", "Fichas", "/fichas"],
              ["triagem", "Triagem", "/triagem"], ["colecoes", "Exposições", "/colecoes"], ["textos", "Textos das obras", "/textos"],
              ["historias", "Histórias do Acervo", "/historias-textos"],
              ["enriquecimento", "Enriquecimento", "/enriquecimento"],
              ["aplicar", "Aplicar curadoria", "/aplicar-curadoria"]]],
  ["Importação", [["europeana", "Europeana", "/europeana"], ["museus", "Museus", "/museus"]]],
  ["Dados", [["banco", "Banco e visitas", "/banco"], ["censo", "Censo", "/censo"],
             ["guiado", "Acervo Guiado", "/guiado-uso"], ["medidor", "Medidor", "/medidor"], ["consulta", "Consulta", "/consulta"]]],
  ["Conteúdo", [["atendente", "Emmanuel Rio", "/atendente"], ["noticias", "Páginas e editorial", "/noticias-admin"]]],
];

const ALAS = {
  retratos: "Retratos", pessoas_reais: "Pessoas Conhecidas", historico: "História",
  perspectiva: "Perspectiva", objetos: "Objetos", lugares: "Lugares Conhecidos",
  natureza: "Natureza", familiar: "Ambiente Familiar", nudes: "Nu Feminino",
  esoterico: "Esotérico", sacro: "Sacro", arquitetura: "Arquitetura",
  povo: "Pessoas do Povo", luz_sol: "Luz do Sol", cores: "Cores",
  cidades: "Emoção", fase: "Psiquê", femininas: "Artistas Femininas",
};

// ─── Números do Painel ───────────────────────────────────────────────────────
async function painel(pool) {
  const ST = `COALESCE(status,'publicada')`;
  const NO_SITE = `(${ST}='publicada' AND image_url IS NOT NULL AND image_url<>'' AND ala_id = ANY($1::text[]))`;
  const ids = Object.keys(ALAS);
  const um = async (sql, p = []) => { try { return (await pool.query(sql, p)).rows; } catch { return null; } };
  const DIA = `(NOW() AT TIME ZONE 'America/Sao_Paulo')::date`;

  const [acervo, alas, fontes, filaAgente, fichas, triagem, c2, vis, visDia, paises, cel, expos, tam] = await Promise.all([
    um(`SELECT COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE ${NO_SITE})::int AS site,
               COUNT(*) FILTER (WHERE ${ST}='rascunho')::int AS entrada,
               COUNT(*) FILTER (WHERE ${ST}='arquivada')::int AS arquivada
          FROM artworks`, [ids]),
    um(`SELECT ala_id, COUNT(*)::int AS n FROM artworks WHERE ${NO_SITE} GROUP BY ala_id`, [ids]),
    um(`SELECT COALESCE(source,'?') AS fonte, COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE ${NO_SITE})::int AS site
          FROM artworks GROUP BY 1 ORDER BY site DESC, total DESC LIMIT 10`, [ids]),
    um(`SELECT COUNT(*)::int AS n FROM artworks
         WHERE ${ST}='rascunho' AND ala_sugerida IS NOT NULL AND ala_decisao IS NULL`),
    um(`SELECT COUNT(*) FILTER (WHERE ficha_estado='proposta')::int AS propostas,
               COUNT(*) FILTER (WHERE ficha_estado='aceita')::int AS aceitas
          FROM artworks`),
    um(`SELECT COUNT(*) FILTER (WHERE ${NO_SITE} AND COALESCE(triagem,'')<>'verde')::int AS site_nao_verde,
               COUNT(*) FILTER (WHERE ${ST}='rascunho' AND COALESCE(triagem,'') IN ('','amarelo'))::int AS entrada_amarela
          FROM artworks`, [ids]),
    um(`SELECT COUNT(*) FILTER (WHERE status='pendente')::int AS pendentes,
               COUNT(*) FILTER (WHERE status='pendente' AND ala_sugerida IS NOT NULL AND ala_tipo='pintura'
                                  AND triagem='verde' AND ala_confianca >= 0.6)::int AS prontas
          FROM curadoria2`),
    um(`SELECT COALESCE(SUM(n) FILTER (WHERE dia = ${DIA}),0)::int AS hoje,
               COALESCE(SUM(n) FILTER (WHERE dia > ${DIA} - 7),0)::int AS d7,
               COALESCE(SUM(n) FILTER (WHERE dia > ${DIA} - 30),0)::int AS d30
          FROM visitas_dia WHERE classe='pessoa'`),
    um(`SELECT to_char(dia,'DD/MM') AS d, SUM(n)::int AS n FROM visitas_dia
         WHERE classe='pessoa' AND dia > ${DIA} - 30 GROUP BY dia ORDER BY dia`),
    um(`SELECT pais, SUM(n)::int AS n FROM visitas_dia
         WHERE classe='pessoa' AND dia > ${DIA} - 30 GROUP BY pais ORDER BY n DESC LIMIT 8`),
    um(`SELECT COALESCE(SUM(n) FILTER (WHERE dispositivo='celular'),0)::int AS cel, COALESCE(SUM(n),0)::int AS tot
          FROM visitas_dia WHERE classe='pessoa' AND dia > ${DIA} - 30`),
    um(`SELECT COUNT(*)::int AS n FROM colecoes`),
    um(`SELECT pg_size_pretty(pg_database_size(current_database())) AS s`),
  ]);

  const pegar = (rows, k = 0) => (rows && rows[k]) || {};
  return {
    gerado_em: Date.now(),
    acervo: pegar(acervo),
    alas: ids.map(id => ({ id, nome: ALAS[id], n: ((alas || []).find(a => a.ala_id === id) || {}).n || 0 })),
    fontes: fontes || [],
    filas: {
      agente_aguardando: pegar(filaAgente).n ?? null,
      fichas_propostas: pegar(fichas).propostas ?? null,
      fichas_aceitas: pegar(fichas).aceitas ?? null,
      site_nao_verde: pegar(triagem).site_nao_verde ?? null,
      entrada_amarela: pegar(triagem).entrada_amarela ?? null,
      c2_pendentes: pegar(c2).pendentes ?? null,
      c2_prontas: pegar(c2).prontas ?? null,
    },
    visitas: { ...pegar(vis), dias: visDia || [], paises: paises || [],
               pct_celular: pegar(cel).tot ? Math.round(pegar(cel).cel / pegar(cel).tot * 100) : null },
    exposicoes: pegar(expos).n ?? null,
    banco_tamanho: pegar(tam).s || null,
  };
}

// ─── Montagem ────────────────────────────────────────────────────────────────
function montarAdmin(app, pool) {
  // Aprovação: primeira aba do Acervo, atrás da senha
  PAGINAS.push("/aprovacao");
  API_PREFIXOS.push("/api/aprovacao/");
  ABAS[0][1].unshift(["aprovacao", "Aprovação", "/aprovacao"]);
  if (!senhaAdmin()) console.log("🔐 Administração: SEM senha configurada (FICHAS_SENHA) — páginas de gestão abertas");

  // trava (vem antes de todas as rotas)
  app.use((req, res, next) => {
    if (!precisaSenha(req.path) || autenticado(req)) return next();
    if (req.path.startsWith("/api/")) return res.status(401).json({ error: "entre pela Administração (/admin)" });
    return res.redirect(302, "/admin?ir=" + encodeURIComponent(req.originalUrl));
  });

  app.get("/api/admin/estado", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ entrou: autenticado(req), tem_senha: !!senhaAdmin() });
  });

  app.post("/api/admin/entrar", (req, res) => {
    const ip = ipDe(req), s = senhaAdmin();
    if (!s) return res.status(400).json({ error: "Falta configurar FICHAS_SENHA no Railway" });
    if (bloqueado(ip)) return res.status(429).json({ error: "Muitas tentativas. Espere 15 minutos." });
    const dada = String(req.body?.senha || "").trim();
    if (!dada || !iguais(dada, s)) { falhou(ip); return res.status(401).json({ error: "Senha incorreta" }); }
    tentativas.delete(ip);
    res.append("Set-Cookie", `${COOKIE}=${token(s)}; Max-Age=${DURACAO_S}; Path=/; HttpOnly; Secure; SameSite=Lax`);
    res.json({ ok: true });
  });

  app.post("/api/admin/sair", (req, res) => {
    res.append("Set-Cookie", `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`);
    res.json({ ok: true });
  });

  app.get("/api/admin/painel", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try { res.json(await painel(pool)); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/admin", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.send(PAGINA());
  });

  console.log("🔐 Administração montada — /admin");
}

// ─── Página ──────────────────────────────────────────────────────────────────
// (o JavaScript da página usa só concatenação de strings, sem template literals)
function PAGINA() {
  const abas = ABAS.map(([grupo, itens]) =>
    `<div class="grupo"><span class="gt">${grupo}</span>` +
    itens.map(([id, nome, url]) => `<button class="aba" data-aba="${id}" data-url="${url}">${nome}</button>`).join("") +
    `</div>`).join("");
  return `<!DOCTYPE html>
<html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Administração — Germanus.Art</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;600&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;background:#0b0b0b;color:#e6e1d6;font-family:-apple-system,"Segoe UI",sans-serif;font-size:14px;display:flex;flex-direction:column}
a{color:#c9a96e}
.serif{font-family:"Cormorant Garamond",serif}
button,input{font-family:inherit;font-size:14px}
button{background:#161616;color:#e6e1d6;border:1px solid #333;border-radius:6px;padding:8px 12px;cursor:pointer}
button.ouro{background:#c9a96e;color:#111;border-color:#c9a96e;font-weight:600}
/* entrada */
#porta{flex:1;display:flex;align-items:center;justify-content:center;padding:24px}
#porta form{width:100%;max-width:320px;display:flex;flex-direction:column;gap:12px;text-align:center}
#porta h1{font-weight:600;font-size:34px;margin:0;letter-spacing:.5px}
#porta .marca{color:#8a8478;font-size:12px;letter-spacing:2px;text-transform:uppercase}
#porta input{background:#121212;border:1px solid #333;border-radius:6px;color:#e6e1d6;padding:11px;text-align:center}
#erro{color:#f08a8a;font-size:12.5px;min-height:16px}
/* topo */
#app{display:none;flex:1;flex-direction:column;min-height:0}
header{border-bottom:1px solid #222;padding:10px 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header .marca{font-family:"Cormorant Garamond",serif;font-size:20px;font-weight:600;margin-right:auto}
#btAdm{background:#c9a96e;color:#111;border-color:#c9a96e;font-weight:600;letter-spacing:.3px}
#btAdm.aberto{background:#161616;color:#c9a96e}
#abas{display:none;border-bottom:1px solid #222;padding:8px 14px 10px;gap:6px 14px;flex-wrap:wrap;background:#0e0e0e}
#abas.aberto{display:flex}
.grupo{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.gt{color:#6f6a60;font-size:10.5px;letter-spacing:1.5px;text-transform:uppercase;margin-right:2px}
.aba{padding:6px 10px;font-size:13px}
.aba.ativa{border-color:#c9a96e;color:#c9a96e}
#voltaPainel{display:none}
/* painel */
#painel{flex:1;overflow:auto;padding:16px 14px 40px}
#painel h2{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:22px;margin:22px 0 10px}
#painel h2:first-child{margin-top:2px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.card{background:#121212;border:1px solid #222;border-radius:8px;padding:12px}
.card[data-ir]{cursor:pointer}
.card[data-ir]:hover{border-color:#c9a96e}
.v{font-size:26px;font-family:"Cormorant Garamond",serif;font-weight:600;line-height:1}
.l{color:#8a8478;font-size:12px;margin-top:6px;line-height:1.35}
.alerta .v{color:#e3c55a}
.linhas{background:#121212;border:1px solid #222;border-radius:8px;padding:6px 12px}
.ln{display:flex;align-items:center;gap:10px;padding:5px 0;font-size:13px}
.ln .nm{width:150px;flex-shrink:0;color:#cfc8b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ln .br{flex:1;height:8px;background:#1b1b1b;border-radius:4px;overflow:hidden}
.ln .br i{display:block;height:100%;background:#c9a96e}
.ln .nn{width:64px;text-align:right;color:#aaa;font-variant-numeric:tabular-nums}
.duas{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px}
.dias{display:flex;align-items:flex-end;gap:2px;height:70px;background:#121212;border:1px solid #222;border-radius:8px;padding:8px}
.dias div{flex:1;background:#c9a96e;border-radius:2px 2px 0 0;min-height:2px}
.sub{color:#6f6a60;font-size:11.5px;margin-top:6px}
/* abas abertas */
#quadro{flex:1;border:0;width:100%;display:none;background:#0b0b0b}
</style></head><body>

<div id="porta">
  <form id="fEntrar">
    <div class="marca">Germanus.Art</div>
    <h1 class="serif">Administração</h1>
    <input id="senha" type="password" placeholder="senha" autocomplete="current-password" autofocus>
    <button class="ouro" type="submit">Entrar</button>
    <div id="erro"></div>
  </form>
</div>

<div id="app">
  <header>
    <span class="marca">Germanus.Art</span>
    <button id="voltaPainel">← Painel</button>
    <button id="btAdm">Administração</button>
    <button id="btSair" title="Sair deste navegador">Sair</button>
  </header>
  <nav id="abas">${abas}</nav>
  <div id="painel"><div class="sub">carregando…</div></div>
  <iframe id="quadro" title="página de administração"></iframe>
</div>

<script>
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
function fmt(n){ return n==null ? '—' : Number(n).toLocaleString('pt-BR'); }
function bandeira(c){ if(!c||c.length!==2||c==='??') return '🌐'; return String.fromCodePoint(0x1F1E6+c.charCodeAt(0)-65,0x1F1E6+c.charCodeAt(1)-65); }
var NOME_PAIS={BR:'Brasil',US:'Estados Unidos',PT:'Portugal',FR:'França',IT:'Itália',DE:'Alemanha',ES:'Espanha',GB:'Reino Unido',NL:'Países Baixos',CA:'Canadá',MX:'México',AR:'Argentina',JP:'Japão',IN:'Índia',CN:'China'};
var URL_ABA={}; Array.prototype.forEach.call(document.querySelectorAll('.aba'),function(b){ URL_ABA[b.dataset.aba]=b.dataset.url; });

function entrar(){
  $('porta').style.display='none'; $('app').style.display='flex';
  var p=new URLSearchParams(location.search).get('ir');
  var alvo=null;
  if(p){ for(var k in URL_ABA){ if(p===URL_ABA[k] || p.indexOf(URL_ABA[k]+'?')===0 || p.indexOf(URL_ABA[k]+'/')===0){ alvo=k; } } }
  if(!alvo && location.hash.length>1 && URL_ABA[location.hash.slice(1)]) alvo=location.hash.slice(1);
  if(alvo) abrir(alvo, p && p.indexOf(URL_ABA[alvo])===0 ? p : null); else mostrarPainel();
}
function mostrarPainel(){
  $('quadro').style.display='none'; $('quadro').src='about:blank'; $('painel').style.display='block';
  $('voltaPainel').style.display='none';
  Array.prototype.forEach.call(document.querySelectorAll('.aba'),function(b){ b.classList.remove('ativa'); });
  history.replaceState(null,'','/admin'); carregarPainel();
}
function abrir(id, url){
  $('painel').style.display='none'; $('quadro').style.display='block'; $('quadro').src=url||URL_ABA[id];
  $('voltaPainel').style.display='';
  $('abas').classList.add('aberto'); $('btAdm').classList.add('aberto');
  Array.prototype.forEach.call(document.querySelectorAll('.aba'),function(b){ b.classList.toggle('ativa', b.dataset.aba===id); });
  history.replaceState(null,'','/admin#'+id);
}

function card(v,l,ir,alerta){ return '<div class="card'+(alerta?' alerta':'')+'"'+(ir?' data-ir="'+ir+'"':'')+'><div class="v">'+v+'</div><div class="l">'+l+'</div></div>'; }
function barras(lista,nome,valor){
  var max=1; lista.forEach(function(x){ if(valor(x)>max) max=valor(x); });
  return '<div class="linhas">'+lista.map(function(x){ return '<div class="ln"><span class="nm">'+nome(x)+'</span><span class="br"><i style="width:'+Math.round(valor(x)/max*100)+'%"></i></span><span class="nn">'+fmt(valor(x))+'</span></div>'; }).join('')+'</div>';
}
function carregarPainel(){
  fetch('/api/admin/painel',{credentials:'same-origin'}).then(function(r){ if(r.status===401){ location.reload(); throw new Error('saiu'); } return r.json(); }).then(function(d){
    var a=d.acervo||{}, f=d.filas||{}, v=d.visitas||{};
    var h='<h2>Acervo</h2><div class="cards">'
      +card(fmt(a.site),'obras no site','curadoria')
      +card(fmt(a.entrada),'na Entrada','agente')
      +card(fmt(a.arquivada),'arquivadas','censo')
      +card(fmt(a.total),'no banco · '+esc(d.banco_tamanho||'—'),'censo')
      +card(fmt(d.exposicoes),'exposições','colecoes')
      +'</div>';
    h+='<h2>Filas</h2><div class="cards">'
      +card(fmt(f.c2_pendentes),'pendentes na Curadoria 2'+(f.c2_prontas?' · '+fmt(f.c2_prontas)+' sugestões seguras':''),'curadoria2',f.c2_prontas>0)
      +card(fmt(f.agente_aguardando),'com ala sugerida, aguardando você','agente',f.agente_aguardando>0)
      +card(fmt(f.fichas_propostas),'fichas com correção proposta','fichas',f.fichas_propostas>0)
      +card(fmt(f.entrada_amarela),'na Entrada com direitos 🟡','triagem',f.entrada_amarela>0)
      +card(fmt(f.site_nao_verde),'no site sem triagem 🟢','triagem',f.site_nao_verde>0)
      +'</div>';
    h+='<h2>Visitas <span class="sub">(pessoas; robôs e você fora)</span></h2><div class="cards">'
      +card(fmt(v.hoje),'hoje','banco')+card(fmt(v.d7),'últimos 7 dias','banco')+card(fmt(v.d30),'últimos 30 dias','banco')
      +card(v.pct_celular==null?'—':v.pct_celular+'%','pelo celular (30 dias)','banco')+'</div>';
    if(v.dias&&v.dias.length){ var mx=1; v.dias.forEach(function(x){ if(x.n>mx) mx=x.n; });
      h+='<div style="margin-top:10px" class="dias" title="pessoas por dia, 30 dias">'+v.dias.map(function(x){ return '<div title="'+esc(x.d)+': '+x.n+'" style="height:'+Math.max(3,Math.round(x.n/mx*100))+'%"></div>'; }).join('')+'</div>'
        +'<div class="sub">'+esc(v.dias[0].d)+' → '+esc(v.dias[v.dias.length-1].d)+' · máx. '+mx+' por dia</div>'; }
    h+='<div class="duas"><div><h2>Países · 30 dias</h2>'+(v.paises&&v.paises.length?barras(v.paises,function(x){ return bandeira(x.pais)+' '+esc(NOME_PAIS[x.pais]||x.pais); },function(x){ return x.n; }):'<div class="sub">sem visitas</div>')+'</div>'
      +'<div><h2>Fontes no site</h2>'+barras(d.fontes||[],function(x){ return esc(x.fonte); },function(x){ return x.site; })+'</div></div>';
    h+='<h2>Alas no site</h2>'+barras((d.alas||[]).slice().sort(function(x,y){ return y.n-x.n; }),function(x){ return esc(x.nome); },function(x){ return x.n; });
    h+='<div class="sub" style="margin-top:14px">Atualizado às '+new Date(d.gerado_em).toLocaleTimeString('pt-BR')+' · <a href="#" id="recarregar">atualizar</a></div>';
    $('painel').innerHTML=h;
    $('recarregar').onclick=function(e){ e.preventDefault(); carregarPainel(); };
  }).catch(function(e){ if(e.message!=='saiu') $('painel').innerHTML='<div class="sub">Erro: '+esc(e.message)+'</div>'; });
}

document.addEventListener('click',function(e){
  var t=e.target;
  var c=t.closest&&t.closest('[data-ir]'); if(c && URL_ABA[c.dataset.ir]){ abrir(c.dataset.ir); return; }
  if(t.classList.contains('aba')){ abrir(t.dataset.aba); return; }
});
$('btAdm').onclick=function(){ var ab=$('abas').classList.toggle('aberto'); this.classList.toggle('aberto',ab); };
$('voltaPainel').onclick=mostrarPainel;
$('btSair').onclick=function(){ fetch('/api/admin/sair',{method:'POST'}).then(function(){ location.href='/admin'; }); };
$('fEntrar').onsubmit=function(e){
  e.preventDefault(); $('erro').textContent='';
  var s=$('senha').value;
  fetch('/api/admin/entrar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({senha:s}),credentials:'same-origin'})
    .then(function(r){ return r.json().then(function(j){ if(!r.ok) throw new Error(j.error||'erro'); return j; }); })
    .then(function(){ try{ localStorage.setItem('germ_senha',s); }catch(_){} entrar(); })
    .catch(function(err){ $('erro').textContent=err.message; });
};
fetch('/api/admin/estado',{credentials:'same-origin'}).then(function(r){ return r.json(); }).then(function(j){
  if(!j.tem_senha) $('erro').textContent='Atenção: FICHAS_SENHA não está configurada no Railway.';
  if(j.entrou) entrar();
});
</script></body></html>`;
}

module.exports = { montarAdmin, precisaSenha };
