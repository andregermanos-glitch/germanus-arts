// server/selecao.js — SELEÇÃO EM BLOCO, igual à da Curadoria 2, para todas as páginas de gestão
// ─────────────────────────────────────────────────────────────────────────────
// Cada quadro ganha uma caixa de seleção no canto. Ao marcar, aparece embaixo uma
// barra fixa com a contagem ("12 selecionadas") e os botões da página (Publicar,
// Arquivar…). Os botões agem em bloco sobre o que foi marcado; os quadros tratados
// ficam esmaecidos. A seleção sobrevive ao "carregar mais".
//
// Uso numa página (HTML do servidor):
//   <script src="/admin/selecao.js"></script>
//   <script>
//     Selecao.iniciar({
//       acoes: [
//         { rotulo: "Publicar", classe: "ouro", fazer: async (ids, barra) => { …; return "3 publicadas"; } },
//         { rotulo: "Arquivar", classe: "perigo", confirmar: n => "Arquivar " + n + "?", fazer: async ids => {…} },
//       ],
//       extra: '<select data-sel-ala>…</select>',   // opcional: campos na barra (lidos via barra)
//     });
//   </script>
// Os quadros precisam do atributo data-sel-id="<id da obra>".
// ─────────────────────────────────────────────────────────────────────────────

const SCRIPT = String.raw`(function(){
  if (window.Selecao) return;
  var CSS = '[data-sel-id]{position:relative}'
    + '[data-sel-id].sel-on{outline:2px solid #c9a96e;outline-offset:-2px}'
    + '[data-sel-id].sel-feito{opacity:.28;transition:opacity .3s}'
    + '.sel-chk{position:absolute;top:6px;left:6px;z-index:5;background:#000b;border-radius:6px;padding:3px;line-height:0;cursor:pointer}'
    + '.sel-chk input{width:22px;height:22px;margin:0;accent-color:#c9a96e;cursor:pointer}'
    + '#sel-barra{position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#111;border-top:1px solid #c9a96e66;'
    + 'padding:10px 14px;display:none;gap:8px;align-items:center;flex-wrap:wrap;font:13px -apple-system,"Segoe UI",sans-serif;color:#e6e1d6}'
    + '#sel-barra .n{font-weight:600;color:#c9a96e;margin-right:4px}'
    + '#sel-barra button,#sel-barra select{background:#1a1a1a;color:#e6e1d6;border:1px solid #333;border-radius:6px;padding:8px 12px;font:inherit;cursor:pointer}'
    + '#sel-barra button.ouro{background:#c9a96e;color:#111;border-color:#c9a96e;font-weight:600}'
    + '#sel-barra button.perigo{border-color:#E24B4A88;color:#f08a8a}'
    + '#sel-barra button:disabled{opacity:.45;cursor:default}'
    + '#sel-barra .msg{color:#8a8478;font-size:12px}';
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  var sel = {}, op = null, barra = null;
  function ids(){ return Object.keys(sel); }
  function cartoes(){ return document.querySelectorAll('[data-sel-id]'); }
  function marcar(c, on){
    var id = c.getAttribute('data-sel-id');
    if (on) sel[id] = 1; else delete sel[id];
    c.classList.toggle('sel-on', !!on);
    var i = c.querySelector(':scope > .sel-chk input'); if (i) i.checked = !!on;
  }
  function preparar(c){
    if (c.querySelector(':scope > .sel-chk')) return;
    var id = c.getAttribute('data-sel-id');
    var l = document.createElement('label'); l.className = 'sel-chk'; l.title = 'selecionar';
    l.innerHTML = '<input type="checkbox">';
    l.addEventListener('click', function(e){ e.stopPropagation(); });
    l.querySelector('input').addEventListener('change', function(e){
      if (c.classList.contains('sel-feito')) { e.target.checked = false; return; }
      marcar(c, e.target.checked); atualizar();
    });
    c.insertBefore(l, c.firstChild);
    if (sel[id]) marcar(c, true);
  }
  function varrer(){ Array.prototype.forEach.call(cartoes(), preparar); atualizar(); }
  function atualizar(){
    if (!barra) return;
    var n = ids().length;
    barra.style.display = n ? 'flex' : 'none';
    document.body.style.paddingBottom = n ? (barra.offsetHeight + 12) + 'px' : '';
    var t = n + (n === 1 ? ' selecionada' : ' selecionadas'), el = barra.querySelector('.n');
    if (el.textContent !== t) el.textContent = t;
  }
  function montarBarra(){
    barra = document.createElement('div'); barra.id = 'sel-barra';
    var h = '<span class="n"></span>' + (op.extra || '');
    op.acoes.forEach(function(a, k){ h += '<button data-k="' + k + '" class="' + (a.classe || '') + '">' + a.rotulo + '</button>'; });
    h += '<button data-todas>Selecionar todas da página</button><button data-limpar>Limpar</button><span class="msg"></span>';
    barra.innerHTML = h;
    document.body.appendChild(barra);
    barra.addEventListener('click', function(e){
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-limpar')) { Array.prototype.forEach.call(cartoes(), function(c){ marcar(c, false); }); sel = {}; atualizar(); return; }
      if (b.hasAttribute('data-todas')) { Array.prototype.forEach.call(cartoes(), function(c){ if (!c.classList.contains('sel-feito')) marcar(c, true); }); atualizar(); return; }
      if (b.hasAttribute('data-k')) executar(op.acoes[+b.getAttribute('data-k')], b);
    });
  }
  function executar(a, botao){
    var lista = ids(); if (!lista.length) return;
    if (a.confirmar) { var t = a.confirmar(lista.length, barra); if (t && !confirm(t)) return; }
    var bts = barra.querySelectorAll('button'); Array.prototype.forEach.call(bts, function(x){ x.disabled = true; });
    var msg = barra.querySelector('.msg'); msg.textContent = 'trabalhando…';
    Promise.resolve().then(function(){ return a.fazer(lista, barra); }).then(function(r){
      var feitos = (r && r.ids) ? r.ids : lista;
      feitos.forEach(function(id){
        var c = document.querySelector('[data-sel-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
        if (c) { marcar(c, false); if (a.esmaecer !== false) c.classList.add('sel-feito'); }
        delete sel[id];
      });
      msg.textContent = (r && r.msg) || (typeof r === 'string' ? r : 'feito');
    }).catch(function(e){ msg.textContent = ''; alert('Erro: ' + (e && e.message || e)); })
      .then(function(){ Array.prototype.forEach.call(bts, function(x){ x.disabled = false; }); atualizar(); });
  }
  window.Selecao = {
    iniciar: function(o){
      op = o; montarBarra(); varrer();
      // só reage a quadros novos (ex.: "carregar mais"); ignora as mudanças da própria barra
      new MutationObserver(function(ms){
        for (var i = 0; i < ms.length; i++) {
          if (barra.contains(ms[i].target)) continue;
          var add = ms[i].addedNodes;
          for (var k = 0; k < add.length; k++) {
            var nd = add[k];
            if (nd.nodeType === 1 && !(nd.classList && nd.classList.contains('sel-chk')) &&
                (nd.hasAttribute('data-sel-id') || nd.querySelector('[data-sel-id]'))) { varrer(); return; }
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    },
    // divide em blocos (as rotas aceitam até 200–500 por chamada)
    emLotes: function(lista, tam, fn){
      var p = Promise.resolve(), res = [];
      for (var i = 0; i < lista.length; i += tam) (function(parte){ p = p.then(function(){ return fn(parte); }).then(function(x){ res.push(x); }); })(lista.slice(i, i + tam));
      return p.then(function(){ return res; });
    },
    selecionadas: ids,
  };
})();`;

function montarSelecao(app) {
  app.get("/admin/selecao.js", (req, res) => {
    res.set("Content-Type", "application/javascript; charset=utf-8");
    res.set("Cache-Control", "no-cache");
    res.send(SCRIPT);
  });
}

module.exports = { montarSelecao, SCRIPT };
