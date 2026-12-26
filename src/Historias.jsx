import { useState, useEffect, useRef } from "react";

// ─── Histórias do Acervo ─────────────────────────────────────────────────────
// Lista (/historias) e história (/historia/<slug>): 12 obras numa ordem fixa, com começo e
// fim. A abertura mostra as primeiras frases e o resto se abre ali mesmo; o texto de cada obra vem
// ao ampliá-la (Visor). No final, o visitante escolhe uma delas e segue pelo Acervo Guiado.
// Os dados vêm de server/historias.js; os textos, dos painéis /historias-textos e /textos.
const TX = {
  en: { sub:"Twelve works in sequence, with a beginning and an end.", ler:"Read the full story", menos:"Show less", ver:n=>`See the ${n} works`, toque:"Tap a work to enlarge it and learn more.", clique:"Click a work to enlarge it and learn more.", texto:"Read the text", todas:"All stories", de:(a,b)=>`${a} of ${b}`, ampliar:"Enlarge",
        seguir:"Where to next?", convite:"Choose one of these works to continue along the Guided Path.", prox:"Next story", carrega:"Loading…", erro:"This could not be loaded.", tentar:"Try again" },
  fr: { sub:"Douze œuvres qui se suivent, avec un début et une fin.", ler:"Lire toute l’histoire", menos:"Réduire", ver:n=>`Voir les ${n} œuvres`, toque:"Touchez une œuvre pour l’agrandir et en savoir plus.", clique:"Cliquez sur une œuvre pour l’agrandir et en savoir plus.", texto:"Lire le texte", todas:"Toutes les histoires", de:(a,b)=>`${a} sur ${b}`, ampliar:"Agrandir",
        seguir:"Où aller ensuite\u00a0?", convite:"Choisissez l’une de ces œuvres pour continuer dans le Parcours guidé.", prox:"Histoire suivante", carrega:"Chargement…", erro:"Le chargement a échoué.", tentar:"Réessayer" },
  es: { sub:"Doce obras en secuencia, con principio y fin.", ler:"Leer la historia completa", menos:"Mostrar menos", ver:n=>`Ver las ${n} obras`, toque:"Toque una obra para ampliarla y saber más.", clique:"Haga clic en una obra para ampliarla y saber más.", texto:"Leer el texto", todas:"Todas las historias", de:(a,b)=>`${a} de ${b}`, ampliar:"Ampliar",
        seguir:"¿Hacia dónde seguir?", convite:"Elija una de estas obras para continuar en el Recorrido guiado.", prox:"Siguiente historia", carrega:"Cargando…", erro:"No se pudo cargar.", tentar:"Intentar de nuevo" },
  pt: { sub:"Doze obras em sequência, com começo e fim.", ler:"Ler a história toda", menos:"Mostrar menos", ver:n=>`Ver as ${n} obras`, toque:"Toque numa obra para ampliar e saber mais.", clique:"Clique numa obra para ampliar e saber mais.", texto:"Ler o texto", todas:"Todas as histórias", de:(a,b)=>`${a} de ${b}`, ampliar:"Ampliar",
        seguir:"Para onde seguir?", convite:"Escolha uma destas obras para continuar no Acervo Guiado.", prox:"Próxima história", carrega:"Carregando…", erro:"Não foi possível carregar.", tentar:"Tentar de novo" },
  it: { sub:"Dodici opere in sequenza, con un inizio e una fine.", ler:"Leggi tutta la storia", menos:"Mostra meno", ver:n=>`Vedi le ${n} opere`, toque:"Tocca un’opera per ingrandirla e saperne di più.", clique:"Clicca su un’opera per ingrandirla e saperne di più.", texto:"Leggi il testo", todas:"Tutte le storie", de:(a,b)=>`${a} di ${b}`, ampliar:"Ingrandisci",
        seguir:"Dove proseguire?", convite:"Scegli una di queste opere per continuare nel Percorso guidato.", prox:"Storia successiva", carrega:"Caricamento…", erro:"Impossibile caricare.", tentar:"Riprova" },
  de: { sub:"Zwölf Werke in Folge, mit Anfang und Ende.", ler:"Ganze Geschichte lesen", menos:"Weniger anzeigen", ver:n=>`Die ${n} Werke ansehen`, toque:"Tippen Sie auf ein Werk, um es zu vergrößern und mehr zu erfahren.", clique:"Klicken Sie auf ein Werk, um es zu vergrößern und mehr zu erfahren.", texto:"Text lesen", todas:"Alle Geschichten", de:(a,b)=>`${a} von ${b}`, ampliar:"Vergrößern",
        seguir:"Wohin als Nächstes?", convite:"Wählen Sie eines dieser Werke, um im Geführten Rundgang weiterzugehen.", prox:"Nächste Geschichte", carrega:"Wird geladen…", erro:"Das konnte nicht geladen werden.", tentar:"Erneut versuchen" },
};

export const naHistoria = () => /^\/historias?(\/|$)/.test(window.location.pathname);
const slugDaUrl = () => { const m = window.location.pathname.match(/^\/historia\/([^/?#]+)/); return m ? decodeURIComponent(m[1]) : null; };
const endereco = (slug, lang) => (slug ? `/historia/${encodeURIComponent(slug)}` : "/historias") + (lang === "pt" ? "" : `?lang=${lang}`);
const nomePintor = a => String(a || "").split("(")[0].trim();
const legenda = o => [nomePintor(o.artist), o.date].filter(Boolean).join(", ");

const MOUSE = typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(hover:hover) and (pointer:fine)").matches;

// abertura = [[à vista, recolhido], …]. O recolhido fica na página, só escondido, para o Google também ler.
function Abertura({ pares, x }) {
  const [tudo, setTudo] = useState(false);
  if (!pares || !pares.length) return null;
  const resto = pares.some(p => p[1]);
  return (
    <div className="h-abre">
      {pares.map(([a, b], i) => <p key={i} className="justificado" hidden={!a && !tudo}>{a}{b && <span hidden={!tudo}>{b}</span>}</p>)}
      {resto && <button className="h-lk" aria-expanded={tudo} onClick={() => setTudo(!tudo)}>{tudo ? x.menos : x.ler}</button>}
    </div>
  );
}

export default function Historias({ lang = "en", Visor, titulo, onSeguir }) {
  const x = TX[lang] || TX.en;
  const [lista, setLista] = useState(null);
  const [slug, setSlug]   = useState(slugDaUrl);
  const [h, setH]         = useState(null);      // a história aberta
  const [erro, setErro]   = useState(false);
  const [vez, setVez]     = useState(0);         // "tentar de novo"
  const [zoom, setZoom]   = useState(-1);
  const [noTexto, setNoTexto] = useState(false); // ampliar já no texto da obra
  const ampliar = (i, texto = false) => { setNoTexto(texto); setZoom(i); };
  const langRef = useRef(lang); langRef.current = lang;

  useEffect(() => {
    let vivo = true;
    fetch(`/api/historias?lang=${lang}`).then(r => r.ok ? r.json() : Promise.reject())
      .then(d => { if (vivo) setLista(d.historias); }).catch(() => { if (vivo && !slugDaUrl()) setErro(true); });
    return () => { vivo = false; };
  }, [lang, vez]);

  useEffect(() => {
    setErro(false); setZoom(-1);
    if (!slug) { setH(null); return; }
    let vivo = true;
    setH(v => v && v.slug === slug ? v : null);
    fetch(`/api/historia/${encodeURIComponent(slug)}?lang=${lang}`).then(r => r.ok ? r.json() : Promise.reject())
      .then(d => { if (vivo) setH(d); }).catch(() => { if (vivo) { setH(null); setErro(true); } });
    return () => { vivo = false; };
  }, [slug, lang, vez]);

  // Endereço próprio: abrir uma história entra no histórico; trocar de idioma só acerta o endereço
  useEffect(() => { const u = endereco(slug, lang); if (window.location.pathname + window.location.search !== u) window.history.replaceState(window.history.state, "", u); }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const f = () => { if (naHistoria()) setSlug(slugDaUrl()); };
    window.addEventListener("popstate", f);
    return () => { window.removeEventListener("popstate", f); if (naHistoria()) window.history.replaceState(null, "", "/"); };
  }, []);
  const abrir = (e, s) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;   // abrir em outra aba continua funcionando
    e.preventDefault(); window.history.pushState(null, "", endereco(s, langRef.current)); setSlug(s); window.scrollTo(0, 0);
  };

  useEffect(() => {
    const antes = document.title;
    document.title = `${h ? h.titulo[lang] || h.titulo.en : titulo} · GERMANUS.Art`;
    return () => { document.title = antes; };
  }, [h, lang, titulo]);

  const css = <style>{`
    .hist h2,.hist h3{margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-weight:600;line-height:1.12;text-wrap:balance}
    .hist h2{font-size:clamp(30px,5vw,46px)}.hist h3{font-size:clamp(23px,3vw,29px)}
    .hist a{color:inherit;text-decoration:none}
    .hist .h-sub{margin:4px 0 0;font-size:19px;line-height:1.35;color:#55504a}
    .hist .h-lk{display:inline-flex;align-items:center;min-height:44px;color:#7a2430;font:400 12px/1.3 Verdana,sans-serif}
    .hist .h-lista{display:grid;gap:44px;margin-top:28px}
    .hist .h-item>a:first-child{display:block}
    .hist .h-item img{display:block;width:100%;height:clamp(118px,17vw,196px);object-fit:cover;object-position:left center;margin-bottom:12px}
    .hist button.h-lk{border:0;background:none;padding:0;cursor:pointer;text-align:left}
    .hist .h-abre{max-width:66ch;margin:20px 0 0}.hist .h-item .h-abre{margin-top:12px}.hist .h-abre .h-lk{margin-top:-10px}.hist .h-item>.h-abre+.h-lk{margin-top:-6px}.hist .h-abre p{margin:0 0 .9em;font-size:19px;line-height:1.6;color:#2a2622}
    .hist .h-obra{margin-top:56px;display:grid;justify-items:center}
    .hist .h-obra>button{border:0;background:none;padding:0;cursor:zoom-in;display:block}
    .hist .h-obra img{display:block;max-width:100%;max-height:78vh;max-height:78svh;width:auto;height:auto}
    .hist .h-ficha{width:100%;max-width:66ch;margin-top:14px}
    .hist .h-ficha p.m{margin:3px 0 0;font-size:17px;line-height:1.35;color:#55504a;overflow-wrap:anywhere}
    .hist .h-ficha small{display:block;margin-bottom:4px;font:400 11px/1.4 Verdana,sans-serif;color:#7a2430}
    .hist .h-fim{margin-top:72px;padding-top:26px;border-top:1px solid #ddd6c9}
    .hist .h-tira{display:flex;gap:10px;overflow-x:auto;padding:16px 2px 12px;scrollbar-width:thin}
    .hist .h-tira button{flex:none;border:0;background:none;padding:0;cursor:pointer}.hist .h-tira img{height:132px;width:auto;display:block}
    .hist .h-bt{background:none;border:1px solid #cfc8bb;border-radius:2px;color:#0a0a0a;padding:0 16px;min-height:44px;cursor:pointer;font:400 12px Verdana,sans-serif}
    .hist :focus-visible{outline:2px solid #7a2430;outline-offset:3px}
    @media (hover:hover){.hist .h-item>a:first-child:hover h3{text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1px}.hist .h-lk:hover{text-decoration:underline;text-underline-offset:4px}}
  `}</style>;

  const aviso = <div style={{ marginTop:24 }}><p className="h-sub" role="status">{erro ? x.erro : x.carrega}</p>
    {erro && <button className="h-bt" style={{ marginTop:12 }} onClick={() => { setErro(false); setVez(v => v + 1); }}>{x.tentar}</button>}</div>;

  if (!slug) return (
    <div className="hist">{css}
      <h2>{titulo}</h2>
      <p className="h-sub">{x.sub}</p>
      {!lista ? aviso : (
        <div className="h-lista">{lista.map((c, i) => (
          <article key={c.slug} className="h-item">
            <a href={endereco(c.slug, lang)} onClick={e => abrir(e, c.slug)}>
              <img src={`/historias/${c.slug}.jpg`} alt="" loading={i > 1 ? "lazy" : undefined}/>
              <h3>{c.titulo[lang] || c.titulo.en}</h3>
              <p className="h-sub">{c.sub[lang] || c.sub.en}</p>
            </a>
            <Abertura key={lang} pares={c.abertura} x={x}/>
            <a className="h-lk" href={endereco(c.slug, lang)} onClick={e => abrir(e, c.slug)} aria-label={`${x.ver(c.n)}: ${c.titulo[lang] || c.titulo.en}`}>{x.ver(c.n)}</a>
          </article>))}
        </div>)}
    </div>
  );

  const obras = h ? h.obras : [];
  const pos = lista ? lista.findIndex(c => c.slug === slug) : -1;
  const prox = pos >= 0 && lista.length > 1 ? lista[(pos + 1) % lista.length] : null;
  return (
    <div className="hist">{css}
      <a className="h-lk" href={endereco(null, lang)} onClick={e => abrir(e, null)}>{x.todas}</a>
      {!h ? aviso : <>
        <h2>{h.titulo[lang] || h.titulo.en}</h2>
        <p className="h-sub">{h.sub[lang] || h.sub.en}</p>
        <Abertura key={h.slug + lang} pares={h.abertura} x={x}/>
        <p className="h-sub" style={{ marginTop:18, fontSize:17 }}>{MOUSE ? x.clique : x.toque}</p>

        {obras.map((o, i) => (
          <article key={o.id} className="h-obra" style={i ? undefined : { marginTop:14 }}>
            <button onClick={() => ampliar(i)} aria-label={`${x.ampliar}: ${o.title}`}>
              <img src={o.imageUrl} alt={[o.title, legenda(o)].filter(Boolean).join(", ")} loading={i > 1 ? "lazy" : undefined}/>
            </button>
            <div className="h-ficha">
              <small>{x.de(i + 1, obras.length)}</small>
              <h3>{o.title}</h3>
              <p className="m">{legenda(o)}</p>
              {o.museum && <p className="m" style={{ color:"#6b655c" }}>{o.museum}</p>}
              {o.temTexto && <button className="h-lk" onClick={() => ampliar(i, true)} aria-label={`${x.texto}: ${o.title}`}>{x.texto}</button>}
            </div>
          </article>))}

        {obras.length > 0 && (
          <section className="h-fim">
            <h3>{x.seguir}</h3>
            <p className="h-sub">{x.convite}</p>
            <div className="h-tira">{[...obras].reverse().map(o => (
              <button key={o.id} onClick={() => onSeguir(o)} aria-label={[o.title, legenda(o)].join(", ")} title={o.title}><img src={o.imageUrl} alt="" loading="lazy"/></button>))}
            </div>
          </section>)}
        {prox && <p style={{ margin:"18px 0 0" }}><a className="h-lk" href={endereco(prox.slug, lang)} onClick={e => abrir(e, prox.slug)}>{x.prox}: {prox.titulo[lang] || prox.titulo.en}</a></p>}
      </>}

      {zoom >= 0 && obras[zoom] && (
        <Visor art={obras[zoom]} lang={lang} noTexto={noTexto} onClose={() => setZoom(-1)} pos={zoom + 1} total={obras.length}
          onPrev={zoom > 0 ? () => ampliar(zoom - 1) : null} onNext={zoom < obras.length - 1 ? () => ampliar(zoom + 1) : null}
          neighbors={[obras[zoom + 1], obras[zoom - 1]]}/>)}
    </div>
  );
}
