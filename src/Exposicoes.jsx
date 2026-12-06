// src/Exposicoes.jsx — Aba Exposições · GERMANUS.Art
//
// Duas vistas num componente só:
//   · lista das exposições publicadas
//   · a sala: obras lado a lado numa parede, na ordem definida em /colecoes
//
// Ao clicar numa obra, a sala vira percurso: tela cheia, setas para a obra
// seguinte e anterior, teclado, e ampliação com roda do rato, duplo clique
// ou os botões. A ordem é o argumento da exposição.
//
// Uso em App.jsx:  <Exposicoes lang={lang} />

import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";

const TX = {
  en: { titulo:"Exhibitions", sub:"Curated sequences drawn from across the 18 galleries. The order is the point.",
        obras:n=>`${n} ${n===1?"work":"works"}`, entrar:"Enter →", voltar:"← All exhibitions",
        vazio:"No exhibitions yet.", dica:"Walk the room →",
        ant:"Previous work", prox:"Next work", fechar:"Close",
        mais:"Zoom in", menos:"Zoom out", reset:"Actual size",
        curador:"Curator", share:"Share", nativo:"Share…", copiar:"Copy link", copiado:"Link copied", email:"Email",
        stories:"Image for Stories", gerando:"Preparing the image…", falhou:"Couldn't create the image",
        fichas:"Catalogue entries",
        de:"an exhibition at GERMANUS.Art" },
  fr: { titulo:"Expositions", sub:"Des parcours composés à travers les 18 galeries\u00a0: l’ordre fait sens.",
        obras:n=>`${n} œuvre${n>1?"s":""}`, entrar:"Entrer →", voltar:"← Toutes les expositions",
        vazio:"Aucune exposition pour le moment.", dica:"Parcourez la salle →",
        ant:"Œuvre précédente", prox:"Œuvre suivante", fechar:"Fermer",
        mais:"Agrandir", menos:"Réduire", reset:"Taille d'origine",
        curador:"Commissaire", share:"Partager", nativo:"Partager…", copiar:"Copier le lien", copiado:"Lien copié", email:"E-mail",
        stories:"Image pour les stories", gerando:"Préparation de l’image…", falhou:"Impossible de créer l’image",
        fichas:"Notices des œuvres",
        de:"une exposition GERMANUS.Art" },
  es: { titulo:"Exposiciones", sub:"Recorridos compuestos a través de las 18 galerías: el orden es parte del sentido.",
        obras:n=>`${n} obra${n>1?"s":""}`, entrar:"Entrar →", voltar:"← Todas las exposiciones",
        vazio:"Aún no hay exposiciones.", dica:"Recorre la sala →",
        ant:"Obra anterior", prox:"Obra siguiente", fechar:"Cerrar",
        mais:"Ampliar", menos:"Reducir", reset:"Tamaño original",
        curador:"Curador", share:"Compartir", nativo:"Compartir…", copiar:"Copiar enlace", copiado:"Enlace copiado", email:"Correo",
        stories:"Imagen para historias", gerando:"Preparando la imagen…", falhou:"No se pudo crear la imagen",
        fichas:"Fichas de las obras",
        de:"una exposición de GERMANUS.Art" },
  pt: { titulo:"Exposições", sub:"Percursos ordenados através das 18 galerias — a ordem é o argumento.",
        obras:n=>`${n} obra${n>1?"s":""}`, entrar:"Entrar →", voltar:"← Todas as exposições",
        vazio:"Ainda não há exposições.", dica:"Percorra a sala →",
        ant:"Obra anterior", prox:"Próxima obra", fechar:"Fechar",
        mais:"Ampliar", menos:"Reduzir", reset:"Tamanho original",
        curador:"Curador", share:"Compartilhar", nativo:"Compartilhar…", copiar:"Copiar link", copiado:"Link copiado", email:"E-mail",
        stories:"Imagem para Stories", gerando:"Preparando a imagem…", falhou:"Não foi possível gerar a imagem",
        fichas:"Fichas das obras",
        de:"uma exposição GERMANUS.Art" },
  it: { titulo:"Mostre", sub:"Percorsi composti attraverso le 18 gallerie: l’ordine fa parte del senso.",
        obras:n=>`${n} ${n===1?"opera":"opere"}`, entrar:"Entra →", voltar:"← Tutte le mostre",
        vazio:"Nessuna mostra, per ora.", dica:"Percorri la sala →",
        ant:"Opera precedente", prox:"Opera successiva", fechar:"Chiudi",
        mais:"Ingrandisci", menos:"Riduci", reset:"Dimensione originale",
        curador:"Curatore", share:"Condividi", nativo:"Condividi…", copiar:"Copia link", copiado:"Link copiato", email:"E-mail",
        stories:"Immagine per le storie", gerando:"Preparazione dell’immagine…", falhou:"Impossibile creare l’immagine",
        fichas:"Schede delle opere",
        de:"una mostra di GERMANUS.Art" },
  de: { titulo:"Ausstellungen", sub:"Kuratierte Rundgänge durch die 18 Galerien – die Reihenfolge gehört zur Aussage.",
        obras:n=>`${n} ${n===1?"Werk":"Werke"}`, entrar:"Eintreten →", voltar:"← Alle Ausstellungen",
        vazio:"Noch keine Ausstellungen.", dica:"Durch den Saal gehen →",
        ant:"Vorheriges Werk", prox:"Nächstes Werk", fechar:"Schließen",
        mais:"Vergrößern", menos:"Verkleinern", reset:"Originalgröße",
        curador:"Kurator", share:"Teilen", nativo:"Teilen…", copiar:"Link kopieren", copiado:"Link kopiert", email:"E-Mail",
        stories:"Bild für Storys", gerando:"Bild wird vorbereitet…", falhou:"Bild konnte nicht erstellt werden",
        fichas:"Angaben zu den Werken",
        de:"eine Ausstellung von GERMANUS.Art" },
};

// ─── Endereço próprio de cada exposição: /exposicao/<slug> ──────────────────
// O servidor (server/compartilhar.js) entrega nesse endereço as etiquetas que o
// WhatsApp e as redes leem para montar a pré-visualização.
const slugDaUrl = () => {
  const m = window.location.pathname.match(/^\/exposicao\/([^/?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
};
// Prévia: uma exposição em rascunho só abre pelo link com ?previa=1 (não aparece na lista)
const naPrevia = () => new URLSearchParams(window.location.search).get("previa") === "1";

// ─── Botão Compartilhar ─────────────────────────────────────────────────────
function Compartilhar({ c, lang, x, titulo, texto }) {
  const [aberto, setAberto] = useState(false);
  const [aviso, setAviso]   = useState("");
  const caixa  = useRef(null);
  const imgRef = useRef(null);   // { blob } ou Promise — imagem vertical já baixada

  const url      = `${window.location.origin}/exposicao/${encodeURIComponent(c.slug)}?lang=${lang}`;
  const cabeca   = `${titulo} — ${x.de}`;
  const assinatura = c.curador ? `\n${x.curador} ${c.curador}` : "";
  // WhatsApp e menu do celular: mensagem curta — o cartão (obras, título e abertura)
  // apresenta a exposição; o texto entra só com a frase final, se for curta.
  // E-mail: texto completo, para ler com calma.
  const pars     = String(texto || "").split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const fecho    = pars.length > 1 && pars[pars.length - 1].length <= 120 ? pars[pars.length - 1] : "";
  const curta    = `${cabeca}${assinatura}${fecho ? `\n\n${fecho}` : ""}`;
  const mensagem = texto ? `${cabeca}${assinatura}\n\n${texto}` : `${cabeca}${assinatura}`;
  const nativo   = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const srcImg   = `/og/exposicao/${encodeURIComponent(c.slug)}/vertical.jpg?lang=${lang}`;
  const nomeImg  = `${c.slug}-germanus-art.jpg`;
  const enc      = encodeURIComponent;

  useEffect(() => {
    if (!aberto) return;
    // A imagem vertical começa a baixar quando o menu abre: no iPhone, o
    // compartilhamento de arquivo precisa sair logo depois do toque.
    if (!imgRef.current) {
      imgRef.current = fetch(srcImg).then(r => (r.ok ? r.blob() : Promise.reject()))
        .then(b => (imgRef.current = { blob: b }))
        .catch(() => (imgRef.current = null));
    }
    const fora = e => { if (caixa.current && !caixa.current.contains(e.target)) setAberto(false); };
    const tecla = e => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("touchstart", fora);
    window.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("touchstart", fora);
      window.removeEventListener("keydown", tecla);
    };
  }, [aberto, srcImg]);

  useEffect(() => { imgRef.current = null; }, [srcImg]);

  const avisar = (t, ms = 2600) => { setAviso(t); if (ms) setTimeout(() => setAviso(a => (a === t ? "" : a)), ms); };
  const abrir  = href => { window.open(href, "_blank", "noopener,noreferrer"); setAberto(false); };

  async function compartilharNativo() {
    try { await navigator.share({ title: cabeca, text: curta, url }); setAberto(false); } catch {}
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(url); }
    catch {
      const t = document.createElement("textarea");
      t.value = url; document.body.appendChild(t); t.select();
      try { document.execCommand("copy"); } catch {}
      t.remove();
    }
    avisar(x.copiado);
  }

  function baixar(blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = nomeImg;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function imagem() {
    try {
      let pronto = imgRef.current;
      if (!pronto?.blob) {
        avisar(x.gerando, 0);
        pronto = await (pronto || fetch(srcImg).then(r => (r.ok ? r.blob() : Promise.reject())).then(b => ({ blob: b })));
      }
      if (!pronto?.blob) throw new Error();
      const arq = new File([pronto.blob], nomeImg, { type: "image/jpeg" });
      if (navigator.canShare && navigator.canShare({ files: [arq] })) {
        try { await navigator.share({ files: [arq], title: cabeca }); }
        catch (e) {
          if (e?.name === "AbortError") { setAviso(""); return; }
          window.open(srcImg, "_blank", "noopener");     // sem permissão: abre a imagem para salvar
        }
      } else baixar(pronto.blob);
      setAviso(""); setAberto(false);
    } catch { avisar(x.falhou); }
  }

  const itens = [
    nativo && { r: x.nativo, f: compartilharNativo, forte: true },
    { r: "WhatsApp", f: () => abrir(`https://wa.me/?text=${enc(`${curta}\n\n${url}`)}`) },
    { r: "Facebook", f: () => abrir(`https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`) },
    { r: "LinkedIn", f: () => abrir(`https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`) },
    { r: "X",        f: () => abrir(`https://x.com/intent/post?text=${enc(cabeca)}&url=${enc(url)}`) },
    { r: x.email,    f: () => { window.location.href = `mailto:?subject=${enc(cabeca)}&body=${enc(`${mensagem}\n\n${url}`)}`; setAberto(false); } },
    { r: x.copiar,   f: copiar, linha: true },
    { r: x.stories,  f: imagem },
  ].filter(Boolean);

  return (
    <div ref={caixa} style={{ position:"relative", flex:"0 0 auto" }}>
      <style>{`
        .cp-btn { display:inline-flex; align-items:center; gap:8px; background:#fff; cursor:pointer;
          border:1px solid #d9d3c7; border-radius:2px; padding:8px 13px; color:#0a0a0a;
          font:10px Verdana,sans-serif; letter-spacing:1.2px; text-transform:uppercase; transition:all .16s; }
        .cp-btn:hover, .cp-btn[aria-expanded="true"] { background:#0a0a0a; color:#fff; border-color:#0a0a0a }
        .cp-menu { position:absolute; right:0; top:calc(100% + 8px); z-index:50; min-width:236px;
          background:#fff; border:1px solid #e8e4dc; box-shadow:0 10px 32px rgba(0,0,0,.12); padding:6px 0; }
        .cp-item { display:block; width:100%; text-align:left; background:none; border:none; cursor:pointer;
          padding:10px 18px; font:11px Verdana,sans-serif; letter-spacing:.4px; color:#2a2a2a; }
        .cp-item:hover { background:#f4f1ea; color:#0a0a0a }
        .cp-forte { font-weight:600; color:#0a0a0a }
        .cp-linha { border-top:1px solid #efebe4; margin-top:5px; padding-top:13px }
        .cp-aviso { padding:9px 18px 6px; font:italic 14px 'Cormorant Garamond',Georgia,serif; color:#6b655b }
        @media (max-width:600px){
          .cp-menu { position:fixed; left:12px; right:12px; bottom:12px; top:auto; min-width:0;
            border-radius:4px; padding:8px 0; box-shadow:0 -6px 40px rgba(0,0,0,.18) }
          .cp-item { padding:14px 20px; font-size:13px }
        }
      `}</style>
      <button className="cp-btn" aria-haspopup="menu" aria-expanded={aberto}
              onClick={() => setAberto(a => !a)}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>
        </svg>
        {x.share}
      </button>
      {aberto && (
        <div className="cp-menu" role="menu">
          {itens.map(i => (
            <button key={i.r} role="menuitem" onClick={i.f}
                    className={`cp-item${i.forte ? " cp-forte" : ""}${i.linha ? " cp-linha" : ""}`}>{i.r}</button>
          ))}
          {aviso && <p className="cp-aviso" role="status" style={{ margin:0 }}>{aviso}</p>}
        </div>
      )}
      {!aberto && aviso && (
        <p className="cp-aviso" role="status"
           style={{ position:"absolute", right:0, top:"calc(100% + 4px)", margin:0, padding:"4px 0",
                    whiteSpace:"nowrap" }}>{aviso}</p>
      )}
    </div>
  );
}

// ─── Sala em tela cheia: percurso + ampliação ───────────────────────────────
function Percurso({ obras, indice, setIndice, onFechar, x }) {
  const o = obras[indice];
  const [escala, setEscala] = useState(1);
  const [pos, setPos]       = useState({ x: 0, y: 0 });
  const [arrasto, setArr]   = useState(null);
  const [carregou, setCarregou] = useState(false);

  const temAnt  = indice > 0;
  const temProx = indice < obras.length - 1;

  const zerar = useCallback(() => { setEscala(1); setPos({ x: 0, y: 0 }); }, []);

  const ir = useCallback(n => {
    if (n < 0 || n >= obras.length) return;
    setCarregou(false);
    zerar();
    setIndice(n);
  }, [obras.length, setIndice, zerar]);

  useEffect(() => {
    const tecla = e => {
      if (e.key === "Escape")     onFechar();
      if (e.key === "ArrowRight") ir(indice + 1);
      if (e.key === "ArrowLeft")  ir(indice - 1);
      if (e.key === "+" || e.key === "=") setEscala(s => Math.min(s + 0.5, 8));
      if (e.key === "-")          setEscala(s => Math.max(s - 0.5, 1));
      if (e.key === "0")          zerar();
    };
    window.addEventListener("keydown", tecla);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", tecla); document.body.style.overflow = ""; };
  }, [indice, ir, onFechar, zerar]);

  const naRoda = e => {
    e.preventDefault();
    setEscala(s => Math.min(Math.max(s + (e.deltaY > 0 ? -0.3 : 0.3), 1), 8));
  };

  if (!o) return null;

  return createPortal(
    <div style={{ position:"fixed", inset:0, zIndex:99999, background:"rgba(10,10,10,.96)",
                  display:"flex", flexDirection:"column" }}>
      <style>{`
        .pc-btn { border:1px solid rgba(255,255,255,.34); background:rgba(255,255,255,.12);
          color:#fff; cursor:pointer; border-radius:50%; display:flex; align-items:center;
          justify-content:center; transition:all .16s; padding:0; }
        .pc-btn:hover { background:#fff; color:#0a0a0a }
        .pc-btn:disabled { opacity:.18; cursor:default }
        .pc-btn:disabled:hover { background:rgba(255,255,255,.12); color:#fff }
        .pc-lado { position:absolute; top:50%; transform:translateY(-50%);
          width:54px; height:54px; font-size:28px; z-index:3 }
        .pc-esq { left:18px } .pc-dir { right:18px }
        .pc-topo { position:absolute; top:18px; right:18px; display:flex; gap:8px; z-index:3 }
        .pc-topo .pc-btn { width:40px; height:40px; font-size:17px }
        /* Palco: a obra ocupa toda a área livre já ao abrir */
        .pc-palco { flex:1; min-height:0; overflow:hidden; display:flex; align-items:center;
          justify-content:center; padding:64px 84px 6px; position:relative }
        .pc-palco img { width:100%; height:100%; object-fit:contain; display:block }
        .pc-legenda { padding:8px 84px 22px; text-align:center; max-height:30vh; overflow-y:auto;
          flex-shrink:0 }
        @media (max-width:820px){
          .pc-lado { width:38px; height:38px; font-size:20px; background:rgba(0,0,0,.38);
            border-color:rgba(255,255,255,.22) }
          .pc-esq { left:4px } .pc-dir { right:4px }
          .pc-topo { top:10px; right:10px }
          .pc-topo .pc-btn { width:36px; height:36px; font-size:15px }
          .pc-palco { padding:54px 0 4px }
          .pc-legenda { padding:6px 18px 16px; max-height:26vh }
        }
      `}</style>

      <div className="pc-topo">
        <button className="pc-btn" title={x.mais}  onClick={() => setEscala(s => Math.min(s + 0.5, 8))}>+</button>
        <button className="pc-btn" title={x.menos} onClick={() => setEscala(s => Math.max(s - 0.5, 1))}>−</button>
        <button className="pc-btn" title={x.reset} onClick={zerar}>⟲</button>
        <button className="pc-btn" title={x.fechar} onClick={onFechar}>✕</button>
      </div>

      <button className="pc-btn pc-lado pc-esq" disabled={!temAnt}
              title={x.ant} onClick={() => ir(indice - 1)}>‹</button>
      <button className="pc-btn pc-lado pc-dir" disabled={!temProx}
              title={x.prox} onClick={() => ir(indice + 1)}>›</button>

      <div onWheel={naRoda}
           onMouseDown={e => { if (escala > 1) setArr({ x: e.clientX - pos.x, y: e.clientY - pos.y }); }}
           onMouseMove={e => { if (arrasto) setPos({ x: e.clientX - arrasto.x, y: e.clientY - arrasto.y }); }}
           onMouseUp={() => setArr(null)}
           onMouseLeave={() => setArr(null)}
           onDoubleClick={() => (escala > 1 ? zerar() : setEscala(2.5))}
           className="pc-palco"
           style={{ cursor: escala > 1 ? (arrasto ? "grabbing" : "grab") : "zoom-in" }}>
        {!carregou && (
          <span style={{ position:"absolute", color:"#777", fontFamily:"Verdana,sans-serif",
                         fontSize:11, letterSpacing:2 }}>· · ·</span>
        )}
        <img src={o.imageHd || o.imageUrl} alt={o.title} draggable={false}
             onLoad={() => setCarregou(true)}
             style={{ transform:`translate(${pos.x}px, ${pos.y}px) scale(${escala})`,
                      transition: arrasto ? "none" : "transform .18s ease-out",
                      opacity: carregou ? 1 : 0, userSelect:"none" }}/>
      </div>

      <div className="pc-legenda">
        <p style={{ margin:0, fontSize:9, color:"#6d6d6d", fontFamily:"Verdana,sans-serif",
                    letterSpacing:2 }}>
          {String(indice + 1).padStart(2, "0")} / {String(obras.length).padStart(2, "0")}
        </p>
        <p style={{ margin:"7px 0 0", color:"#f0f0f0", fontSize:17, lineHeight:1.35,
                    fontFamily:"'Cormorant Garamond',Georgia,serif" }}>{o.title}</p>
        <p style={{ margin:"3px 0 0", color:"#9a9a9a", fontSize:14,
                    fontFamily:"'Cormorant Garamond',Georgia,serif" }}>
          {o.artist}{o.date ? `, ${o.date}` : ""}
        </p>
        {o.nota && (
          <p style={{ margin:"10px auto 0", maxWidth:"62ch", color:"#b8b8b8", fontSize:14,
                      lineHeight:1.6, fontStyle:"italic",
                      fontFamily:"'Cormorant Garamond',Georgia,serif" }}>{o.nota}</p>
        )}
        {o.museum && (
          <p style={{ margin:"9px 0 0", color:"#5e5e5e", fontSize:9,
                      fontFamily:"Verdana,sans-serif", letterSpacing:1 }}>{o.museum}</p>
        )}
      </div>
    </div>, document.body);
}

export default function Exposicoes({ lang = "en" }) {
  const x = TX[lang] || TX.en;

  const [lista, setLista]   = useState([]);
  const [aberta, setAberta] = useState(null);   // { colecao, results }
  const [carregando, setCarregando] = useState(true);
  const [indice, setIndice] = useState(null);   // null = percurso fechado
  const empurrou = useRef(false);               // a entrada na sala criou um passo no histórico

  // ─── Navegação da parede ───────────────────────────────────────────────────
  const parede = useRef(null);
  const [podeEsq, setPodeEsq] = useState(false);
  const [podeDir, setPodeDir] = useState(false);

  function medir() {
    const el = parede.current;
    if (!el) return;
    setPodeEsq(el.scrollLeft > 8);
    setPodeDir(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }

  function deslizar(dir) {
    const el = parede.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.round(el.clientWidth * 0.8), behavior: "smooth" });
  }

  useEffect(() => {
    fetch("/api/colecoes").then(r => r.json())
      .then(d => { setLista(d.colecoes || []); setCarregando(false); })
      .catch(() => setCarregando(false));
  }, []);

  useEffect(() => {
    if (!aberta) return;
    const t = setTimeout(medir, 120);
    window.addEventListener("resize", medir);
    return () => { clearTimeout(t); window.removeEventListener("resize", medir); };
  }, [aberta]);

  // Setas do teclado percorrem a parede — só quando o percurso está fechado
  useEffect(() => {
    if (!aberta || indice !== null) return;
    const tecla = e => {
      if (e.key === "ArrowRight") deslizar(1);
      if (e.key === "ArrowLeft")  deslizar(-1);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aberta, indice]);

  // historico: "empurrar" (clique na lista) · "substituir" (chegou pelo link) · "nenhum" (voltar/avançar)
  async function entrar(slug, historico = "empurrar") {
    setCarregando(true);
    try {
      const d = await (await fetch(`/api/colecao/${encodeURIComponent(slug)}`)).json();
      const rascunho = d?.colecao?.publicada === false;
      if (!d?.colecao || (rascunho && !naPrevia())) {
        if (slugDaUrl()) window.history.replaceState(null, "", "/");
        setAberta(null);
      } else {
        setIndice(null);
        setAberta(d);
        const alvo = `/exposicao/${encodeURIComponent(d.colecao.slug)}${rascunho ? "?previa=1" : ""}`;
        if (historico === "empurrar" && window.location.pathname !== alvo) {
          window.history.pushState({ exposicao: d.colecao.slug }, "", alvo);
          empurrou.current = true;
        } else if (historico === "substituir") {
          window.history.replaceState({ exposicao: d.colecao.slug }, "", alvo);
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch {}
    setCarregando(false);
  }

  function sair() {
    if (empurrou.current && window.history.state?.exposicao) {
      empurrou.current = false;
      window.history.back();          // o popstate fecha a sala
      return;
    }
    setIndice(null);
    setAberta(null);
    if (slugDaUrl()) window.history.replaceState(null, "", "/");
  }

  // Link direto (/exposicao/olhares) e botões voltar/avançar do navegador
  useEffect(() => {
    const s = slugDaUrl();
    if (s) entrar(s, "substituir");
    const navegar = () => {
      const s2 = slugDaUrl();
      if (s2) entrar(s2, "nenhum");
      else { empurrou.current = false; setIndice(null); setAberta(null); }
    };
    window.addEventListener("popstate", navegar);
    return () => {
      window.removeEventListener("popstate", navegar);
      if (slugDaUrl()) window.history.replaceState(null, "", "/");   // saiu da aba Exposições
    };
  }, []);

  // Sem tradução no idioma do visitante: inglês (idioma principal) e, por fim, português.
  const tit = c => c?.[`titulo_${lang}`] || c?.titulo_en || c?.titulo_pt || "";
  const txt = c => c?.[`texto_${lang}`] || c?.texto_en || c?.texto_pt || "";

  // ─── Fichas técnicas e textos de sala (public/fichas/<slug>/<lang>.json) ──
  // Chave: id da obra. Sem arquivo no idioma escolhido: inglês e, por fim, português.
  // Exposição sem arquivo de fichas não mostra a seção.
  const [fichas, setFichas] = useState({});
  const slugAberto = aberta?.colecao?.slug;
  useEffect(() => {
    setFichas({});
    if (!slugAberto) return;
    let vivo = true;
    const base = `/fichas/${encodeURIComponent(slugAberto)}/`;
    (async () => {
      for (const l of [...new Set([lang, "en", "pt"])]) {
        try {
          const r = await fetch(`${base}${l}.json`);
          if (r.ok && (r.headers.get("content-type") || "").includes("json")) {
            const d = await r.json();
            if (vivo) setFichas({ ...d, _lang: l });
            return;
          }
        } catch {}
      }
    })();
    return () => { vivo = false; };
  }, [slugAberto, lang]);

  // Título da aba do navegador acompanha a sala aberta
  useEffect(() => {
    if (!aberta?.colecao) return;
    const antes = document.title;
    document.title = `${tit(aberta.colecao)} · GERMANUS.Art`;
    return () => { document.title = antes; };
  }, [aberta, lang]);

  // ─── A sala ────────────────────────────────────────────────────────────────
  if (aberta) {
    const c = aberta.colecao;
    // Título da obra no idioma do visitante (fichas revisadas trazem os seis)
    const obras = (aberta.results || []).map(o => ({
      ...o, title: o.titulos?.[lang] || o.titulos?.en || o.title,
    }));
    return (
      <div>
        <style>{`
          .exp-parede { display:flex; gap:38px; align-items:flex-end;
            overflow-x:auto; padding:0 4px 28px; scroll-snap-type:x proximity;
            scroll-behavior:smooth; }
          .exp-parede::-webkit-scrollbar { height:6px }
          .exp-parede::-webkit-scrollbar-thumb { background:#ddd7cc; border-radius:3px }
          .exp-obra { flex:0 0 auto; scroll-snap-align:center; max-width:78vw; }
          .exp-obra img { height:340px; width:auto; display:block; cursor:zoom-in;
            border:1px solid #e8e4dc; background:#f2f0eb; transition:box-shadow .2s; }
          .exp-obra img:hover { box-shadow:0 6px 24px rgba(0,0,0,.16) }

          .exp-seta { position:absolute; top:150px; z-index:5; width:42px; height:42px;
            border-radius:50%; border:1px solid #e0dbd0; background:rgba(255,255,255,.94);
            color:#0a0a0a; font-size:22px; line-height:1; cursor:pointer; padding:0;
            display:flex; align-items:center; justify-content:center;
            box-shadow:0 2px 12px rgba(0,0,0,.12); transition:all .18s; }
          .exp-seta:hover { background:#0a0a0a; color:#fff; border-color:#0a0a0a }
          .exp-esq { left:-14px } .exp-dir { right:-14px }

          .exp-fichas { margin:46px 0 0; padding-top:26px; border-top:1px solid #e8e4dc; max-width:760px; }
          .exp-ficha { padding:26px 0 30px; border-bottom:1px solid #eee9e0; overflow-wrap:anywhere; }
          .exp-ficha:last-child { border-bottom:none }
          .exp-ficha dl { margin:14px 0 0; display:grid; grid-template-columns:150px 1fr; gap:7px 18px; }
          .exp-ficha dt { font-size:8.5px; letter-spacing:1.4px; text-transform:uppercase; color:#a9a296;
            font-family:Verdana,sans-serif; padding-top:4px; }
          .exp-ficha dd { margin:0; font-size:15px; line-height:1.45; color:#2a2a2a;
            font-family:'Cormorant Garamond',Georgia,serif; }
          .exp-ficha .exp-texto { margin:18px 0 0; max-width:68ch; font-size:16px; line-height:1.68;
            color:#3a3a3a; font-family:'Cormorant Garamond',Georgia,serif;
            text-align:justify; text-justify:inter-word; hyphens:auto; -webkit-hyphens:auto; }
          .exp-ficha a { color:#2a2a2a; text-decoration:underline; text-decoration-color:#cfc8bb;
            text-underline-offset:2px; }
          .exp-ficha a:hover { text-decoration-color:#0a0a0a }

          @media (max-width:820px){
            .exp-ficha dl { grid-template-columns:1fr; gap:0; }
            .exp-ficha dt { padding-top:9px } .exp-ficha dt:first-child { padding-top:0 }
            .exp-obra img { height:230px } .exp-parede { gap:24px }
            .exp-seta { top:95px; width:36px; height:36px; font-size:18px }
            .exp-esq { left:-4px } .exp-dir { right:-4px }
          }
          @media (prefers-reduced-motion: reduce){ .exp-parede { scroll-behavior:auto } }
        `}</style>

        <button onClick={sair}
          style={{ background:"none", border:"none", cursor:"pointer", padding:0, marginBottom:16,
                   fontSize:10, color:"#aaa", fontFamily:"Verdana,sans-serif",
                   letterSpacing:1, textTransform:"uppercase" }}>{x.voltar}</button>

        <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between",
                      gap:"10px 18px", flexWrap:"wrap", margin:"0 0 6px", maxWidth:820 }}>
          <h2 style={{ margin:0, fontSize:22, fontWeight:700,
                       fontFamily:"Verdana,sans-serif", color:"#0a0a0a" }}>{tit(c)}</h2>
          <Compartilhar c={c} lang={lang} x={x} titulo={tit(c)} texto={txt(c)}/>
        </div>

        {c.curador && (
          <p style={{ margin:"4px 0 18px", display:"flex", alignItems:"baseline", gap:8 }}>
            <span style={{ fontSize:9, letterSpacing:2, textTransform:"uppercase", color:"#999",
                           fontFamily:"Verdana,sans-serif" }}>{x.curador}</span>
            <span style={{ fontSize:17, color:"#1a1a1a", fontFamily:"'Cormorant Garamond',Georgia,serif",
                           fontStyle:"italic" }}>{c.curador}</span>
          </p>
        )}

        {txt(c) && (
          <p className="justificado" style={{ margin:"0 0 6px", maxWidth:"68ch", fontSize:16, lineHeight:1.68,
                      color:"#3a3a3a", fontFamily:"'Cormorant Garamond',Georgia,serif",
                      whiteSpace:"pre-wrap" }}>{txt(c)}</p>
        )}

        <p style={{ margin:"0 0 26px", fontSize:9, color:"#ccc", fontFamily:"Verdana,sans-serif",
                    letterSpacing:1, textTransform:"uppercase" }}>
          {x.obras(obras.length)}{obras.length > 1 ? ` · ${x.dica}` : ""}
        </p>

        <div style={{ position:"relative" }}>
          {podeEsq && (
            <button className="exp-seta exp-esq" onClick={() => deslizar(-1)}
                    aria-label={x.ant}>‹</button>
          )}
          {podeDir && (
            <button className="exp-seta exp-dir" onClick={() => deslizar(1)}
                    aria-label={x.prox}>›</button>
          )}

          <div className="exp-parede" ref={parede} onScroll={medir}>
            {obras.map((o, i) => (
              <figure key={o.id} className="exp-obra" style={{ margin:0 }}>
                <img src={o.imageUrl} alt={o.title} loading="lazy"
                     onLoad={medir} onClick={() => setIndice(i)}/>
                <figcaption style={{ paddingTop:10, maxWidth:420 }}>
                  <p style={{ margin:0, fontSize:9, color:"#c4bdb2", fontFamily:"Verdana,sans-serif",
                              letterSpacing:1 }}>{String(i + 1).padStart(2, "0")}</p>
                  <p style={{ margin:"3px 0 0", fontSize:14.5, color:"#0a0a0a", lineHeight:1.3,
                              fontFamily:"'Cormorant Garamond',Georgia,serif" }}>{o.title}</p>
                  <p style={{ margin:"2px 0 0", fontSize:12, color:"#777",
                              fontFamily:"'Cormorant Garamond',Georgia,serif" }}>
                    {o.artist}{o.date ? `, ${o.date}` : ""}
                  </p>
                  {o.nota && (
                    <p className="justificado" style={{ margin:"7px 0 0", fontSize:13, color:"#555", lineHeight:1.6,
                                fontStyle:"italic", borderLeft:"2px solid #e0dbd0", paddingLeft:9,
                                fontFamily:"'Cormorant Garamond',Georgia,serif" }}>{o.nota}</p>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>

        {obras.some(o => fichas[o.id]) && (
          <section className="exp-fichas" lang={fichas._lang}>
            <h3 style={{ margin:0, fontSize:9.5, fontWeight:400, letterSpacing:2, textTransform:"uppercase",
                         color:"#999", fontFamily:"Verdana,sans-serif" }}>{x.fichas}</h3>
            {obras.map((o, i) => {
              const f = fichas[o.id];
              if (!f) return null;
              return (
                <article key={o.id} className="exp-ficha">
                  <p style={{ margin:0, fontSize:9, color:"#c4bdb2", fontFamily:"Verdana,sans-serif",
                              letterSpacing:1 }}>{String(i + 1).padStart(2, "0")}</p>
                  <h4 style={{ margin:"3px 0 0", fontSize:20, fontWeight:400, color:"#0a0a0a", lineHeight:1.25,
                               fontFamily:"'Cormorant Garamond',Georgia,serif" }}>{o.title}</h4>
                  <dl>
                    {f.campos.map(([rotulo, valor]) => (
                      <div key={rotulo} style={{ display:"contents" }}><dt>{rotulo}</dt><dd>{valor}</dd></div>
                    ))}
                    {f.fontes && (
                      <div style={{ display:"contents" }}>
                        <dt>{f.fontes.rotulo}</dt>
                        <dd>{f.fontes.links.map(([nome, url], k) => (
                          <span key={url}>{k > 0 ? " · " : ""}
                            <a href={url} target="_blank" rel="noopener noreferrer">{nome}</a></span>
                        ))}</dd>
                      </div>
                    )}
                  </dl>
                  {f.texto && <p className="exp-texto">{f.texto}</p>}
                </article>
              );
            })}
          </section>
        )}

        {obras.length === 0 && (
          <p style={{ fontSize:11, color:"#ccc", fontFamily:"Verdana,sans-serif" }}>—</p>
        )}

        {indice !== null && (
          <Percurso obras={obras} indice={indice} setIndice={setIndice}
                    onFechar={() => setIndice(null)} x={x}/>
        )}
      </div>
    );
  }

  // ─── A lista ───────────────────────────────────────────────────────────────
  return (
    <div>
      <h2 style={{ margin:"0 0 4px", fontSize:20, fontWeight:700,
                   fontFamily:"Verdana,sans-serif", color:"#0a0a0a" }}>{x.titulo}</h2>
      <p style={{ margin:"0 0 22px", fontSize:12, color:"#aaa",
                  fontFamily:"Verdana,sans-serif", lineHeight:1.6 }} className="justificado">{x.sub}</p>

      {carregando && <p style={{ fontSize:11, color:"#ccc", fontFamily:"Verdana,sans-serif" }}>···</p>}
      {!carregando && lista.length === 0 &&
        <p style={{ fontSize:11, color:"#ccc", fontFamily:"Verdana,sans-serif" }}>{x.vazio}</p>}

      <div style={{ display:"grid",
                    gridTemplateColumns:"repeat(auto-fill, minmax(min(100%, 320px), 1fr))", gap:16 }}>
        {lista.map(c => (
          <button key={c.slug} onClick={() => entrar(c.slug)}
            style={{ display:"flex", flexDirection:"column", background:"#fff",
                     border:"1px solid #e8e4dc", borderRadius:3, cursor:"pointer",
                     textAlign:"left", padding:0, overflow:"hidden", transition:"all .18s" }}
            onMouseEnter={e => { e.currentTarget.style.borderColor="#aaa";
                                 e.currentTarget.style.boxShadow="3px 3px 0 #0a0a0a20"; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor="#e8e4dc";
                                 e.currentTarget.style.boxShadow="none"; }}>
            {c.capa && (
              <div style={{ height:150, overflow:"hidden", borderBottom:"1px solid #ece9e2" }}>
                <img src={c.capa} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }}/>
              </div>
            )}
            <div style={{ padding:"13px 15px 15px" }}>
              <p style={{ margin:0, fontSize:13, fontFamily:"Verdana,sans-serif",
                          fontWeight:600, color:"#0a0a0a" }}>{tit(c)}</p>
              <p className="justificado" style={{ margin:"6px 0 0", fontSize:13.5, color:"#555", lineHeight:1.55,
                          fontFamily:"'Cormorant Garamond',Georgia,serif" }}>
                {txt(c).length > 150 ? txt(c).slice(0, 150) + "…" : txt(c)}
              </p>
              <p style={{ margin:"9px 0 0", fontSize:9.5, color:"#bbb",
                          fontFamily:"Verdana,sans-serif", letterSpacing:1,
                          textTransform:"uppercase" }}>{x.obras(c.n)} · {x.entrar}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
