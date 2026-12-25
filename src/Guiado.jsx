import { useState, useEffect, useRef } from "react";

// ─── Acervo Guiado ───────────────────────────────────────────────────────────
// Uma obra de partida, a ficha pequena e quatro obras para seguir. A cada escolha,
// outras quatro se abrem: o visitante faz o próprio caminho pelo acervo.
// O cálculo é do servidor (server/guiado.js). O caminho fica só nesta aba do navegador.
const TX = {
  en: { sub:"Start from one work. Each choice opens four more.", seguir:"Where to next?", outras:"Show four others", ampliar:"Enlarge",
        ficha:"Catalogue entry", caminho:"Your path", voltar:"Back to this work", novo:"Start again", comecos:"Other starting points",
        so:x=>`Only ${x}`, epoca:(a,b)=>`Only ${a}–${b}`, tudo:"Whole collection", fim:"There are no more works in this selection.",
        erro:"This could not be loaded.", tentar:"Try again", carrega:"Loading…",
        nota:"Choices are counted without identifying you, to improve the suggestions." },
  fr: { sub:"Partez d’une œuvre. Chaque choix en ouvre quatre autres.", seguir:"Où aller ensuite\u00a0?", outras:"En voir quatre autres", ampliar:"Agrandir",
        ficha:"Notice", caminho:"Votre parcours", voltar:"Revenir à cette œuvre", novo:"Recommencer", comecos:"Autres points de départ",
        so:x=>`Seulement ${x}`, epoca:(a,b)=>`Seulement ${a}–${b}`, tudo:"Toute la collection", fim:"Il n’y a plus d’œuvres dans cette sélection.",
        erro:"Le chargement a échoué.", tentar:"Réessayer", carrega:"Chargement…",
        nota:"Les choix sont comptés sans vous identifier, pour améliorer les suggestions." },
  es: { sub:"Empiece por una obra. Cada elección abre otras cuatro.", seguir:"¿Hacia dónde seguir?", outras:"Mostrar otras cuatro", ampliar:"Ampliar",
        ficha:"Ficha", caminho:"Su recorrido", voltar:"Volver a esta obra", novo:"Empezar de nuevo", comecos:"Otros comienzos",
        so:x=>`Solo ${x}`, epoca:(a,b)=>`Solo ${a}–${b}`, tudo:"Toda la colección", fim:"No hay más obras en esta selección.",
        erro:"No se pudo cargar.", tentar:"Intentar de nuevo", carrega:"Cargando…",
        nota:"Las elecciones se cuentan sin identificarle, para mejorar las sugerencias." },
  pt: { sub:"Comece por uma obra. Cada escolha abre outras quatro.", seguir:"Para onde seguir?", outras:"Mostrar outras quatro", ampliar:"Ampliar",
        ficha:"Ficha da obra", caminho:"Seu caminho", voltar:"Voltar a esta obra", novo:"Recomeçar", comecos:"Outros começos",
        so:x=>`Só ${x}`, epoca:(a,b)=>`Só ${a}–${b}`, tudo:"Todo o acervo", fim:"Não há mais obras neste recorte.",
        erro:"Não foi possível carregar.", tentar:"Tentar de novo", carrega:"Carregando…",
        nota:"As escolhas são contadas sem identificar você, para melhorar as sugestões." },
  it: { sub:"Parti da un’opera. Ogni scelta ne apre altre quattro.", seguir:"Dove proseguire?", outras:"Mostra altre quattro", ampliar:"Ingrandisci",
        ficha:"Scheda dell’opera", caminho:"Il tuo percorso", voltar:"Torna a quest’opera", novo:"Ricomincia", comecos:"Altri inizi",
        so:x=>`Solo ${x}`, epoca:(a,b)=>`Solo ${a}–${b}`, tudo:"Tutta la collezione", fim:"Non ci sono altre opere in questa selezione.",
        erro:"Impossibile caricare.", tentar:"Riprova", carrega:"Caricamento…",
        nota:"Le scelte vengono contate senza identificarti, per migliorare i suggerimenti." },
  de: { sub:"Beginnen Sie mit einem Werk. Jede Wahl öffnet vier weitere.", seguir:"Wohin als Nächstes?", outras:"Vier andere zeigen", ampliar:"Vergrößern",
        ficha:"Werkangaben", caminho:"Ihr Weg", voltar:"Zurück zu diesem Werk", novo:"Neu beginnen", comecos:"Andere Ausgangspunkte",
        so:x=>`Nur ${x}`, epoca:(a,b)=>`Nur ${a}–${b}`, tudo:"Gesamte Sammlung", fim:"In dieser Auswahl gibt es keine weiteren Werke.",
        erro:"Das konnte nicht geladen werden.", tentar:"Erneut versuchen", carrega:"Wird geladen…",
        nota:"Die Auswahl wird gezählt, ohne Sie zu identifizieren, um die Vorschläge zu verbessern." },
};

const CHAVE = "germ_guiado";
const novaSessao = () => { try { return crypto.randomUUID(); } catch { return ""; } };
const guardar = v => { try { sessionStorage.setItem(CHAVE, JSON.stringify(v)); } catch {} };
const lerGuardado = () => { try { const v = JSON.parse(sessionStorage.getItem(CHAVE)); return v && v.caminho && v.caminho.length ? v : null; } catch { return null; } };
const nomePintor = a => String(a || "").split("(")[0].trim();
const legenda = o => [nomePintor(o.artist), o.date].filter(Boolean).join(", ");

export default function Guiado({ lang = "en", Visor, titulo, onAdd, noAcervo, rotulos }) {
  const x = TX[lang] || TX.en;
  const [comecos, setComecos] = useState([]);
  const [caminho, setCaminho] = useState([]);   // obras já percorridas; a última é a que está na tela
  const [opcoes, setOpcoes]   = useState(null); // null = carregando
  const [lentes, setLentes]   = useState({});
  const [lente, setLente]     = useState(null); // null | "pintor" | { de, ate }
  const [erro, setErro]       = useState(false);
  const [zoom, setZoom]       = useState(false);
  const mem = useRef({ sessao:"", vistas:[], recusadas:[], nulos:0, rodada:null, desde:0, pedido:0 });
  const palco = useRef(null);

  // Pede as quatro seguintes e conta ao servidor o que foi feito com as quatro anteriores
  async function pedir(cam, lt, escolha) {
    const m = mem.current, n = ++m.pedido;
    const resposta = m.rodada && escolha !== undefined
      ? { rodada:m.rodada, escolha, segundos:Math.round((Date.now() - m.desde) / 1000) } : null;
    m.rodada = null; setOpcoes(null); setErro(false);
    try {
      const r = await fetch("/api/guiado/seguir", { method:"POST", headers:{ "Content-Type":"application/json" },
        body: JSON.stringify({ sessao:m.sessao, caminho:cam.map(o => o.id), vistas:m.vistas.slice(-500), recusadas:m.recusadas.slice(-40),
          nulos:m.nulos, lente:lt, resposta, idioma:lang, w:navigator.webdriver ? "1" : "0" }) });
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      if (n !== m.pedido) return;               // a pessoa já seguiu adiante
      m.rodada = d.rodada; m.desde = Date.now(); m.vistas.push(...d.obras.map(o => o.id));
      setOpcoes(d.obras); setLentes(d.lentes || {});
      guardar({ caminho:cam, lente:lt, sessao:m.sessao, vistas:m.vistas.slice(-500), recusadas:m.recusadas.slice(-40) });
    } catch { if (n === m.pedido) { setOpcoes([]); setErro(true); } }
  }

  function comecar(obra) {
    mem.current = { ...mem.current, sessao:novaSessao(), vistas:[], recusadas:[], nulos:0, rodada:null };
    setCaminho([obra]); setLente(null); pedir([obra], null);
  }
  // Volta ao topo da obra quando a pessoa escolheu lá embaixo, descontando o cabeçalho que fica preso
  const subir = () => {
    const el = palco.current; if (!el) return;
    const cab = document.querySelector(".germ-header"), livre = cab ? Math.max(0, cab.getBoundingClientRect().bottom) : 0;
    const y = el.getBoundingClientRect().top;
    if (y < livre) window.scrollBy(0, y - livre);
  };

  useEffect(() => {
    let vivo = true;
    const g = lerGuardado();
    if (g) {
      Object.assign(mem.current, { sessao:g.sessao, vistas:g.vistas || [], recusadas:g.recusadas || [] });
      setCaminho(g.caminho); setLente(g.lente || null); pedir(g.caminho, g.lente || null);
    }
    fetch("/api/guiado/aberturas").then(r => r.ok ? r.json() : Promise.reject()).then(d => {
      if (!vivo) return;
      setComecos(d.obras);
      if (!g && d.obras.length) comecar(d.obras[Math.floor(Math.random() * d.obras.length)]);
    }).catch(() => { if (vivo && !g) setErro(true); });
    return () => { vivo = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function escolher(o) {
    const m = mem.current;
    m.recusadas.push(...(opcoes || []).filter(y => y.id !== o.id).map(y => y.id)); m.nulos = 0;
    const cam = [...caminho, o]; setCaminho(cam); pedir(cam, lente, o.id); subir();
  }
  function outras() {
    const m = mem.current; m.recusadas.push(...(opcoes || []).map(y => y.id)); m.nulos++;
    pedir(caminho, lente, null);
  }
  function voltar(i) {
    if (i === caminho.length - 1) return;
    const cam = caminho.slice(0, i + 1); mem.current.nulos = 0; mem.current.rodada = null; setCaminho(cam); pedir(cam, lente);
  }
  function filtrar(l) { mem.current.nulos = 0; mem.current.rodada = null; setLente(l); pedir(caminho, l); }

  const atual = caminho[caminho.length - 1];
  const pintor = atual ? nomePintor(atual.artist) : "";
  const botao = { background:"none", border:"1px solid #cfc8bb", borderRadius:2, color:"#0a0a0a", padding:"0 14px", minHeight:44, cursor:"pointer",
    fontFamily:"Verdana,sans-serif", fontSize:11, letterSpacing:.3 };

  return (
    <div className="guiado">
      <style>{`
        .guiado h2{margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-weight:600;font-size:clamp(26px,4vw,36px);line-height:1.1}
        .guiado h3{margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-weight:600;font-size:24px;line-height:1.15}
        .guiado .g-sub{margin:4px 0 0;font-size:17px;color:#55504a}
        .guiado .g-trilha{display:flex;gap:6px;overflow-x:auto;padding:14px 2px 4px;scrollbar-width:thin}
        .guiado .g-trilha button{flex:none;border:0;background:none;padding:0;cursor:pointer;height:56px}
        .guiado .g-trilha img{height:56px;width:auto;display:block;opacity:.72}
        .guiado .g-trilha button[aria-current]{outline:2px solid #0a0a0a;outline-offset:1px}.guiado .g-trilha button[aria-current] img{opacity:1}
        .guiado .g-palco{display:grid;gap:22px 40px;padding-top:16px}
        .guiado .g-obra{border:0;background:none;padding:0;cursor:zoom-in;display:block;justify-self:center}
        .guiado .g-obra img{display:block;max-width:100%;max-height:52vh;width:auto;height:auto}
        .guiado .g-ficha{margin-top:12px}.guiado .g-ficha p{margin:3px 0 0;font-size:16.5px;line-height:1.35;color:#3a352f;overflow-wrap:anywhere}
        .guiado .g-link{background:none;border:0;padding:0 18px 0 0;min-height:44px;cursor:pointer;color:#7a2430;font-family:Verdana,sans-serif;font-size:11.5px}
        .guiado .g-quatro{display:grid;grid-template-columns:1fr 1fr;gap:16px 14px;margin:12px 0 16px}
        .guiado .g-op{border:0;background:none;padding:0;cursor:pointer;text-align:left;display:grid;align-content:start;gap:7px;color:inherit;min-width:0}
        .guiado .g-op span.i{display:flex;align-items:center;justify-content:center;height:clamp(140px,24vh,220px);background:rgba(60,45,20,.045)}
        .guiado .g-op img{max-width:100%;max-height:100%;width:auto;height:auto;display:block}
        .guiado .g-op strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font:600 17px/1.2 'Cormorant Garamond',Georgia,serif}
        .guiado .g-op em{font:400 11px/1.4 Verdana,sans-serif;color:#6b655c;font-style:normal;margin-top:-3px;overflow-wrap:anywhere}
        .guiado .g-acoes{display:flex;flex-wrap:wrap;gap:8px}
        .guiado .g-comecos{display:flex;gap:12px;overflow-x:auto;padding:12px 2px 8px;scrollbar-width:thin}
        .guiado .g-comecos button{flex:none;border:0;background:none;padding:0;cursor:pointer}.guiado .g-comecos img{height:120px;width:auto;display:block}
        .guiado .g-nota{margin:18px 0 0;font:400 11px/1.5 Verdana,sans-serif;color:#6b655c}
        .guiado button:focus-visible{outline:2px solid #7a2430;outline-offset:3px}
        @media (hover:hover){.guiado .g-op:hover strong{text-decoration:underline;text-underline-offset:3px}}
        @media (min-width:900px){.guiado .g-palco{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);align-items:start}.guiado .g-obra img{max-height:66vh}}
      `}</style>

      <h2>{titulo}</h2>
      <p className="g-sub">{x.sub}</p>

      {caminho.length > 1 && (
        <nav className="g-trilha" aria-label={x.caminho}>
          {caminho.map((o, i) => (
            <button key={o.id + i} onClick={() => voltar(i)} aria-current={i === caminho.length - 1 ? "step" : undefined}
              aria-label={`${i + 1}. ${o.title}. ${x.voltar}`} title={o.title}><img src={o.imageUrl} alt=""/></button>
          ))}
        </nav>
      )}

      {atual && (
        <div className="g-palco" ref={palco}>
          <div>
            <button className="g-obra" style={{ margin:"0 auto" }} onClick={() => setZoom(true)} aria-label={`${x.ampliar}: ${atual.title}`}>
              <img key={atual.id} src={atual.imageUrl} alt={[atual.title, legenda(atual)].filter(Boolean).join(", ")}/>
            </button>
            <div className="g-ficha">
              <h3>{atual.title}</h3>
              <p>{legenda(atual)}</p>
              {[atual.medium, atual.museum].filter(Boolean).map(v => <p key={v} style={{ color:"#6b655c" }}>{v}</p>)}
              <button className="g-link" onClick={() => setZoom(true)}>{x.ampliar} · {x.ficha}</button>
              {onAdd && <button className="g-link" onClick={() => onAdd(atual)} disabled={noAcervo(atual.id)}>{noAcervo(atual.id) ? rotulos.saved : rotulos.add}</button>}
            </div>
          </div>
          <section aria-label={x.seguir} aria-busy={opcoes === null}>
            <h3>{x.seguir}</h3>
            {opcoes === null
              ? <div className="g-quatro" role="status" aria-label={x.carrega}>{[0, 1, 2, 3].map(i => <span key={i} className="g-op"><span className="i"/></span>)}</div>
              : opcoes.length > 0
                ? <div className="g-quatro">{opcoes.map(o => (
                    <button key={o.id} className="g-op" onClick={() => escolher(o)}>
                      <span className="i"><img src={o.imageUrl} alt=""/></span><strong>{o.title}</strong><em>{legenda(o)}</em>
                    </button>))}</div>
                : <p className="g-sub" role="status" style={{ margin:"12px 0 16px" }}>{erro ? x.erro : x.fim}</p>}
            <div className="g-acoes">
              {erro ? <button style={botao} onClick={() => pedir(caminho, lente)}>{x.tentar}</button>
                : opcoes && opcoes.length > 0 && <button style={botao} onClick={outras}>{x.outras}</button>}
              {lente && <button style={{ ...botao, background:"#0a0a0a", color:"#fff", borderColor:"#0a0a0a" }} onClick={() => filtrar(null)}>{x.tudo}</button>}
              {!lente && lentes.pintor > 0 && pintor && <button style={botao} onClick={() => filtrar("pintor")}>{x.so(pintor)}</button>}
              {!lente && lentes.epoca && <button style={botao} onClick={() => filtrar(lentes.epoca)}>{x.epoca(lentes.epoca.de, lentes.epoca.ate)}</button>}
            </div>
            <p className="g-nota">{x.nota}</p>
          </section>
        </div>
      )}
      {!atual && <p className="g-sub" role="status" style={{ marginTop:24 }}>{erro ? x.erro : x.carrega}</p>}

      {comecos.length > 0 && (
        <section style={{ marginTop:40, paddingTop:22, borderTop:"1px solid #e8e4dc" }}>
          <h3>{x.comecos}</h3>
          <div className="g-comecos">
            {comecos.filter(o => !caminho.length || o.id !== caminho[0].id).map(o => (
              <button key={o.id} onClick={() => { comecar(o); subir(); }} aria-label={[o.title, legenda(o)].join(", ")} title={o.title}><img src={o.imageUrl} alt="" loading="lazy"/></button>
            ))}
          </div>
        </section>
      )}

      {zoom && atual && <Visor art={atual} lang={lang} onClose={() => setZoom(false)}/>}
    </div>
  );
}
