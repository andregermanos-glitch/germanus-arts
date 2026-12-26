import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import "./germanus.css";
import Atendente from "./Atendente";
import Exposicoes from "./Exposicoes";
import Guiado, { partirDe } from "./Guiado";
import Historias, { naHistoria } from "./Historias";
import MenuRodape from "./MenuRodape";
import ALAS_NOMES from "./alas_nomes.json";
// ─── Persistência ─────────────────────────────────────────────────────────────
const loadCol  = () => { try { return JSON.parse(localStorage.getItem("germ_col")||"[]"); } catch { return []; } };
const saveCol  = col => { try { localStorage.setItem("germ_col", JSON.stringify(col)); } catch {} };
// Idiomas do site: inglês, francês, espanhol, português, italiano e alemão.
// O inglês é a primeira opção do seletor. O site abre no idioma do navegador do visitante,
// se for um dos seis; em qualquer outro idioma, abre em inglês.
// Quem escolher outro idioma na bandeira fica com ele nas próximas visitas (chave "germ_idioma_v2").
export const IDIOMAS = ["en", "fr", "es", "pt", "it", "de"];
export const IDIOMA_PADRAO = "en";
// Variante de cada idioma para o navegador (corretor, leitor de tela)
export const LANG_HTML = { en:"en-US", fr:"fr-FR", es:"es", pt:"pt-BR", it:"it-IT", de:"de-DE" };
// Idioma principal do navegador, sem a variante regional (pt-PT → pt, es-MX → es, en-GB → en…).
// Se não for um dos seis, o site abre em inglês.
const idiomaDoNavegador = () => {
  try {
    const principal = (navigator.languages && navigator.languages[0]) || navigator.language;
    const base = String(principal || "").toLowerCase().split(/[-_]/)[0];
    if (IDIOMAS.includes(base)) return base;
  } catch {}
  return null;
};
// Ordem: idioma escolhido antes na bandeira → link compartilhado (?lang=en) → navegador → inglês.
export const loadLang = () => {
  try { const l = localStorage.getItem("germ_idioma_v2"); if (IDIOMAS.includes(l)) return l; } catch {}
  try { const p = new URLSearchParams(window.location.search).get("lang"); if (IDIOMAS.includes(p)) return p; } catch {}
  return idiomaDoNavegador() || IDIOMA_PADRAO;
};
const naExposicao = () => /^\/exposicao\//.test(window.location.pathname);
const noGuiado = () => /^\/guiado\/?$/.test(window.location.pathname); // /guiado abre o Acervo Guiado
export const saveLang = l => { try { localStorage.setItem("germ_idioma_v2", l); } catch {} };

// ─── Rotatividade — rastreia obras vistas (30 min) ───────────────────────────
const SEEN_KEY = "germ_seen";
const SEEN_TTL = 30 * 60 * 1000;
const PAGE = 18; // obras por página / por clique em "carregar mais"

function getSeenIds() {
  try {
    const s = sessionStorage.getItem(SEEN_KEY);
    if (!s) return [];
    const { ids, ts } = JSON.parse(s);
    if (Date.now() - ts > SEEN_TTL) { sessionStorage.removeItem(SEEN_KEY); return []; }
    return ids || [];
  } catch { return []; }
}

function addSeenIds(newIds) {
  try {
    const ids = [...new Set([...getSeenIds(), ...newIds])];
    sessionStorage.setItem(SEEN_KEY, JSON.stringify({ ids, ts: Date.now() }));
  } catch {}
}

function clearSeen() {
  try { sessionStorage.removeItem(SEEN_KEY); } catch {}
}

// ─── Traduções ────────────────────────────────────────────────────────────────
// Inglês é o idioma principal; os outros seguem a mesma ordem de chaves.
// Os nomes das 18 galerias vêm de alas_nomes.json (o atendente usa o mesmo arquivo).
const NBSP = " "; // espaço que não quebra (pontuação francesa)
const T = {
  en: {
    tabs: ["Search", "Personal Collection", "Exhibitions", "Add Artwork"],
    guiado: "Guided Path", historias: "Stories from the Collection",
    buscarBtn: "SEARCH",
    searchDirect: "Search artworks, artists, styles, periods…",
    searchRefine: n => `Search within ${n}… (optional)`,
    from: "FROM", to: "TO",
    searching: n => n ? `Searching ${n}…` : "Searching the collection…",
    found: n => `${n.toLocaleString("en-US")} ${n===1?"work":"works"}`,
    select: "Choose a gallery, or search the collection",
    noImg: "image unavailable",
    explore: "Explore from this work",
    moreAla: "More from this gallery",
    showMore: (n, tot) => `Show more · ${n} of ${tot.toLocaleString("en-US")}`,
    samePeriod: "+ Same period",
    add: "+ COLLECTION", saved: "✓ SAVED",
    details: "▼ DETAILS", close: "▲ CLOSE",
    remove: "✕",
    wikiLink: "View on Wikipedia ↗",
    wikiFonte: L => `SOURCE: WIKIPEDIA (${L}) · CC BY-SA`,
    empty: "Your collection is empty — explore the galleries",
    browse: "EXPLORE THE GALLERIES",
    filter: "Filter your collection…",
    allGalleries: "All galleries",
    artworks: n => `${n} ${n===1?"work":"works"}`,
    curationTitle: "The Galleries",
    curationSub: "18 galleries, arranged by what the eye sees first. Choose one to begin.",
    addTitle: "Add Artwork",
    addSub: "For works from artist collectives, galleries, and museums that don’t offer an open API.",
    addBtn: "Add to Collection",
    titleReq: "A title is required.",
    fields: {
      title:"Title *", artist:"Artist", date:"Date / Period", medium:"Medium",
      dim:"Dimensions", origin:"Origin / Country", style:"Style / Movement",
      museum:"Museum / Collection", credit:"Credit line", imgUrl:"Image URL",
      extUrl:"Reference link", desc:"Description", gallery:"Gallery"
    },
    noGallery: "— no gallery —",
    footer: "18 GALLERIES · PUBLIC-DOMAIN ART FROM MUSEUMS WORLDWIDE",
    erro: "Error",
    hd: "Loading high resolution…",
    ant: "Previous work", prox: "Next work", lerTexto: "Read the text", verFicha: "Catalogue entry", ficha: "Catalogue entry",
    zoomMais: "Zoom in", zoomMenos: "Zoom out", zoomReset: "Actual size", fechar: "Close",
    recarregar: "Home", topo: "Back to top",
    alas: ALAS_NOMES.en,
  },
  fr: {
    tabs: ["Rechercher", "Collection personnelle", "Expositions", "Ajouter une œuvre"],
    guiado: "Parcours guidé", historias: "Histoires de la collection",
    buscarBtn: "RECHERCHER",
    searchDirect: "Rechercher une œuvre, un artiste, un style, une période…",
    searchRefine: n => `Affiner dans ${n}… (facultatif)`,
    from: "DE", to: "À",
    searching: n => n ? `Recherche dans ${n}…` : "Recherche dans la collection…",
    found: n => `${n.toLocaleString("fr-FR")} œuvre${n>1?"s":""}`,
    select: "Choisissez une galerie ou lancez une recherche",
    noImg: "image indisponible",
    explore: "Explorer à partir de cette œuvre",
    moreAla: "Autres œuvres de cette galerie",
    showMore: (n, tot) => `Voir plus · ${n} sur ${tot.toLocaleString("fr-FR")}`,
    samePeriod: "+ Même période",
    add: "+ COLLECTION", saved: "✓ AJOUTÉE",
    details: "▼ DÉTAILS", close: "▲ FERMER",
    remove: "✕",
    wikiLink: "Voir sur Wikipédia ↗",
    wikiFonte: L => `SOURCE${NBSP}: WIKIPÉDIA (${L}) · CC BY-SA`,
    empty: "Votre collection est vide — explorez les galeries",
    browse: "EXPLORER LES GALERIES",
    filter: "Filtrer votre collection…",
    allGalleries: "Toutes les galeries",
    artworks: n => `${n} œuvre${n>1?"s":""}`,
    curationTitle: "Les galeries",
    curationSub: "18 galeries, ordonnées selon ce que l’œil voit d’abord. Choisissez-en une pour commencer.",
    addTitle: "Ajouter une œuvre",
    addSub: "Pour les œuvres de collectifs, de galeries et de musées sans API ouverte.",
    addBtn: "Ajouter à la collection",
    titleReq: "Le titre est obligatoire.",
    fields: {
      title:"Titre *", artist:"Artiste", date:"Date / Période", medium:"Technique",
      dim:"Dimensions", origin:"Origine / Pays", style:"Style / Mouvement",
      museum:"Musée / Collection", credit:"Mention de crédit", imgUrl:"URL de l'image",
      extUrl:"Lien de référence", desc:"Description", gallery:"Galerie"
    },
    noGallery: "— sans galerie —",
    footer: "18 GALERIES · ART DU DOMAINE PUBLIC DES MUSÉES DU MONDE ENTIER",
    erro: "Erreur",
    hd: "Chargement en haute résolution…",
    ant: "Œuvre précédente", prox: "Œuvre suivante", lerTexto: "Lire le texte", verFicha: "Notice de l’œuvre", ficha: "Notice de l’œuvre",
    zoomMais: "Agrandir", zoomMenos: "Réduire", zoomReset: "Taille d'origine", fechar: "Fermer",
    recarregar: "Accueil", topo: "Haut de page",
    alas: ALAS_NOMES.fr,
  },
  es: {
    tabs: ["Buscar", "Colección personal", "Exposiciones", "Agregar obra"],
    guiado: "Recorrido guiado", historias: "Historias de la colección",
    buscarBtn: "BUSCAR",
    searchDirect: "Busca obras, artistas, estilos, períodos…",
    searchRefine: n => `Afinar en ${n}… (opcional)`,
    from: "DESDE", to: "HASTA",
    searching: n => n ? `Buscando en ${n}…` : "Buscando en la colección…",
    found: n => `${n.toLocaleString("es-ES")} obra${n>1?"s":""}`,
    select: "Elige una galería o busca en la colección",
    noImg: "imagen no disponible",
    explore: "Explorar a partir de esta obra",
    moreAla: "Más obras de esta galería",
    showMore: (n, tot) => `Ver más · ${n} de ${tot.toLocaleString("es-ES")}`,
    samePeriod: "+ Mismo período",
    add: "+ COLECCIÓN", saved: "✓ GUARDADA",
    details: "▼ DETALLES", close: "▲ CERRAR",
    remove: "✕",
    wikiLink: "Ver en Wikipedia ↗",
    wikiFonte: L => `FUENTE: WIKIPEDIA (${L}) · CC BY-SA`,
    empty: "Tu colección está vacía — explora las galerías",
    browse: "EXPLORAR LAS GALERÍAS",
    filter: "Filtrar tu colección…",
    allGalleries: "Todas las galerías",
    artworks: n => `${n} obra${n>1?"s":""}`,
    curationTitle: "Las galerías",
    curationSub: "18 galerías, ordenadas según lo que el ojo ve primero. Elige una para empezar.",
    addTitle: "Agregar obra",
    addSub: "Para obras de colectivos, galerías y museos que no ofrecen una API abierta.",
    addBtn: "Agregar a la colección",
    titleReq: "El título es obligatorio.",
    fields: {
      title:"Título *", artist:"Artista", date:"Fecha / Período", medium:"Técnica",
      dim:"Dimensiones", origin:"Origen / País", style:"Estilo / Movimiento",
      museum:"Museo / Colección", credit:"Línea de crédito", imgUrl:"URL de la imagen",
      extUrl:"Enlace de referencia", desc:"Descripción", gallery:"Galería"
    },
    noGallery: "— sin galería —",
    footer: "18 GALERÍAS · ARTE DE DOMINIO PÚBLICO DE MUSEOS DE TODO EL MUNDO",
    erro: "Error",
    hd: "Cargando en alta resolución…",
    ant: "Obra anterior", prox: "Obra siguiente", lerTexto: "Leer el texto", verFicha: "Ficha de la obra", ficha: "Ficha de la obra",
    zoomMais: "Ampliar", zoomMenos: "Reducir", zoomReset: "Tamaño original", fechar: "Cerrar",
    recarregar: "Inicio", topo: "Volver arriba",
    alas: ALAS_NOMES.es,
  },
  pt: {
    tabs: ["Buscar", "Coleção Pessoal", "Exposições", "Adicionar Obra"],
    guiado: "Acervo Guiado", historias: "Histórias do Acervo",
    buscarBtn: "BUSCAR",
    searchDirect: "Busca direta — obra, artista, estilo, período...",
    searchRefine: n => `Refinar em ${n}... (opcional)`,
    from: "DE", to: "ATÉ",
    searching: n => n ? `Buscando em ${n}...` : "Consultando o acervo de arte mundial...",
    found: n => `${n.toLocaleString("pt-BR")} obra${n>1?"s":""}`,
    select: "Selecione uma galeria ou busque diretamente",
    noImg: "imagem não disponível",
    explore: "Explorar a partir desta obra",
    moreAla: "Mais nesta galeria",
    showMore: (n, tot) => `Mostrar mais · ${n} de ${tot.toLocaleString("pt-BR")}`,
    samePeriod: "+ Mesmo período",
    add: "+ COLEÇÃO", saved: "✓ SALVO",
    details: "▼ DETALHES", close: "▲ FECHAR",
    remove: "✕",
    wikiLink: "Ver na Wikipédia ↗",
    wikiFonte: L => `FONTE: WIKIPÉDIA (${L}) · CC BY-SA`,
    empty: "Coleção vazia — explore as galerias",
    browse: "EXPLORAR AS GALERIAS",
    filter: "Filtrar a coleção...",
    allGalleries: "Todas as galerias",
    artworks: n => `${n} obra${n>1?"s":""}`,
    curationTitle: "Curadoria",
    curationSub: "18 galerias temáticas por experiência visual — clique para explorar.",
    addTitle: "Adicionar Obra",
    addSub: "Para obras de grupos, galerias e museus sem API aberta.",
    addBtn: "Adicionar à Coleção",
    titleReq: "Título obrigatório.",
    fields: {
      title:"Título *", artist:"Artista", date:"Data / Período", medium:"Técnica",
      dim:"Dimensões", origin:"Origem / País", style:"Estilo / Movimento",
      museum:"Museu / Coleção", credit:"Créditos", imgUrl:"URL da imagem",
      extUrl:"Link de referência", desc:"Descrição", gallery:"Galeria"
    },
    noGallery: "— sem galeria —",
    footer: "18 GALERIAS · MUSEUS MUNDIAIS · COLEÇÃO PESSOAL",
    erro: "Erro",
    hd: "Carregando alta resolução…",
    ant: "Obra anterior", prox: "Próxima obra", lerTexto: "Ler o texto", verFicha: "Ficha da obra", ficha: "Ficha da obra",
    zoomMais: "Ampliar", zoomMenos: "Reduzir", zoomReset: "Tamanho original", fechar: "Fechar",
    recarregar: "Página inicial", topo: "Voltar ao topo",
    alas: ALAS_NOMES.pt,
  },
  it: {
    tabs: ["Cerca", "Collezione personale", "Mostre", "Aggiungi opera"],
    guiado: "Percorso guidato", historias: "Storie dalla collezione",
    buscarBtn: "CERCA",
    searchDirect: "Cerca opere, artisti, stili, periodi…",
    searchRefine: n => `Affina in ${n}… (facoltativo)`,
    from: "DAL", to: "AL",
    searching: n => n ? `Ricerca in ${n}…` : "Ricerca nella collezione…",
    found: n => `${n.toLocaleString("it-IT")} ${n===1?"opera":"opere"}`,
    select: "Scegli una galleria o cerca nella collezione",
    noImg: "immagine non disponibile",
    explore: "Esplora a partire da quest'opera",
    moreAla: "Altre opere di questa galleria",
    showMore: (n, tot) => `Mostra altre · ${n} di ${tot.toLocaleString("it-IT")}`,
    samePeriod: "+ Stesso periodo",
    add: "+ COLLEZIONE", saved: "✓ SALVATA",
    details: "▼ DETTAGLI", close: "▲ CHIUDI",
    remove: "✕",
    wikiLink: "Vedi su Wikipedia ↗",
    wikiFonte: L => `FONTE: WIKIPEDIA (${L}) · CC BY-SA`,
    empty: "La tua collezione è vuota — esplora le gallerie",
    browse: "ESPLORA LE GALLERIE",
    filter: "Filtra la tua collezione…",
    allGalleries: "Tutte le gallerie",
    artworks: n => `${n} ${n===1?"opera":"opere"}`,
    curationTitle: "Le gallerie",
    curationSub: "18 gallerie, ordinate secondo ciò che l’occhio vede per primo. Scegline una per cominciare.",
    addTitle: "Aggiungi un'opera",
    addSub: "Per opere di collettivi, gallerie e musei che non offrono un’API aperta.",
    addBtn: "Aggiungi alla collezione",
    titleReq: "Il titolo è obbligatorio.",
    fields: {
      title:"Titolo *", artist:"Artista", date:"Data / Periodo", medium:"Tecnica",
      dim:"Dimensioni", origin:"Origine / Paese", style:"Stile / Movimento",
      museum:"Museo / Collezione", credit:"Crediti", imgUrl:"URL dell'immagine",
      extUrl:"Link di riferimento", desc:"Descrizione", gallery:"Galleria"
    },
    noGallery: "— nessuna galleria —",
    footer: "18 GALLERIE · ARTE DI PUBBLICO DOMINIO DAI MUSEI DI TUTTO IL MONDO",
    erro: "Errore",
    hd: "Caricamento in alta risoluzione…",
    ant: "Opera precedente", prox: "Opera successiva", lerTexto: "Leggi il testo", verFicha: "Scheda dell’opera", ficha: "Scheda dell’opera",
    zoomMais: "Ingrandisci", zoomMenos: "Riduci", zoomReset: "Dimensione originale", fechar: "Chiudi",
    recarregar: "Pagina iniziale", topo: "Torna su",
    alas: ALAS_NOMES.it,
  },
  de: {
    tabs: ["Suche", "Persönliche Sammlung", "Ausstellungen", "Werk hinzufügen"],
    guiado: "Geführter Rundgang", historias: "Geschichten aus der Sammlung",
    buscarBtn: "SUCHEN",
    searchDirect: "Werke, Künstler, Stile, Epochen suchen …",
    searchRefine: n => `In „${n}“ eingrenzen … (optional)`,
    from: "VON", to: "BIS",
    searching: n => n ? `Suche in „${n}“ …` : "Suche in der Sammlung …",
    found: n => `${n.toLocaleString("de-DE")} ${n===1?"Werk":"Werke"}`,
    select: "Wählen Sie eine Galerie oder durchsuchen Sie die Sammlung",
    noImg: "Bild nicht verfügbar",
    explore: "Von diesem Werk aus entdecken",
    moreAla: "Mehr aus dieser Galerie",
    showMore: (n, tot) => `Mehr anzeigen · ${n} von ${tot.toLocaleString("de-DE")}`,
    samePeriod: "+ Aus derselben Epoche",
    add: "+ SAMMLUNG", saved: "✓ GESPEICHERT",
    details: "▼ DETAILS", close: "▲ SCHLIESSEN",
    remove: "✕",
    wikiLink: "Auf Wikipedia ansehen ↗",
    wikiFonte: L => `QUELLE: WIKIPEDIA (${L}) · CC BY-SA`,
    empty: "Ihre Sammlung ist noch leer – entdecken Sie die Galerien",
    browse: "GALERIEN ENTDECKEN",
    filter: "Sammlung filtern …",
    allGalleries: "Alle Galerien",
    artworks: n => `${n} ${n===1?"Werk":"Werke"}`,
    curationTitle: "Die Galerien",
    curationSub: "18 Galerien, geordnet nach dem, was das Auge zuerst sieht. Wählen Sie eine aus, um zu beginnen.",
    addTitle: "Werk hinzufügen",
    addSub: "Für Werke von Kollektiven, Galerien und Museen, die keine offene API anbieten.",
    addBtn: "Zur Sammlung hinzufügen",
    titleReq: "Bitte geben Sie einen Titel ein.",
    fields: {
      title:"Titel *", artist:"Künstler", date:"Datum / Epoche", medium:"Technik",
      dim:"Maße", origin:"Herkunft / Land", style:"Stil / Strömung",
      museum:"Museum / Sammlung", credit:"Bildnachweis", imgUrl:"Bild-URL",
      extUrl:"Weblink", desc:"Beschreibung", gallery:"Galerie"
    },
    noGallery: "– keine Galerie –",
    footer: "18 GALERIEN · GEMEINFREIE KUNST AUS MUSEEN IN ALLER WELT",
    erro: "Fehler",
    hd: "Hohe Auflösung wird geladen …",
    ant: "Vorheriges Werk", prox: "Nächstes Werk", lerTexto: "Text lesen", verFicha: "Angaben zum Werk", ficha: "Angaben zum Werk",
    zoomMais: "Vergrößern", zoomMenos: "Verkleinern", zoomReset: "Originalgröße", fechar: "Schließen",
    recarregar: "Startseite", topo: "Nach oben",
    alas: ALAS_NOMES.de,
  },
};

// ─── 18 Alas ──────────────────────────────────────────────────────────────────
const ALAS = [
  { id:"retratos",     icon:"👤", color:"#7A5C4A", desc:{fr:"Le portrait dans la tradition classique\u00a0: bustes, visages et figures",en:"Portraits in the classical tradition: busts, faces, and figures",es:"El retrato en la tradición clásica: bustos, rostros y figuras",it:"Il ritratto nella tradizione classica: busti, volti e figure",de:"Das Porträt in der klassischen Tradition: Büsten, Gesichter und Figuren"},            hint:"portrait bust figure man woman classical painting face" },
  { id:"pessoas_reais",icon:"🎭", color:"#8B4A4A", desc:{fr:"Figures historiques connues, saisies en action ou en pied",en:"Known historical figures, shown in action or at full length",es:"Figuras históricas conocidas, en acción o de cuerpo entero",it:"Figure storiche note, colte in azione o a figura intera",de:"Bekannte historische Persönlichkeiten, in Aktion oder in ganzer Figur"},              hint:"known figure identified person celebrity full body action portrait" },
  { id:"historico",    icon:"⚔️", color:"#6B4A4A", desc:{fr:"Les moments de l'histoire qui ont changé le monde",en:"Moments in history: the events that changed the world",es:"Los momentos de la historia que cambiaron el mundo",it:"I momenti della storia che hanno cambiato il mondo",de:"Die Momente der Geschichte, die die Welt verändert haben"},    hint:"historical event battle independence revolution war famous moment" },
  { id:"perspectiva",  icon:"📐", color:"#5B6B8B", desc:{fr:"Des lieux anonymes vus en profondeur\u00a0: la perspective comme langage",en:"Unnamed places seen in depth, with perspective as a language",es:"Lugares anónimos vistos en profundidad: la perspectiva como lenguaje",it:"Luoghi senza nome visti in profondità: la prospettiva come linguaggio",de:"Namenlose Orte, in die Tiefe gesehen: Perspektive als Sprache"},hint:"unknown place street interior depth perspective viewpoint urban" },
  { id:"objetos",      icon:"🏺", color:"#A08B5B", desc:{fr:"Natures mortes et compositions d'objets",en:"Still lifes and arrangements of objects",es:"Naturalezas muertas y composiciones de objetos",it:"Nature morte e composizioni di oggetti",de:"Stillleben und Kompositionen aus Gegenständen"},    hint:"still life objects vanitas flowers fruit natura morta composition" },
  { id:"lugares",      icon:"🗺", color:"#5B8B8B", desc:{fr:"Des lieux célèbres, reconnaissables au premier coup d'œil",en:"Famous places you'll know at a glance",es:"Lugares célebres que reconocerás a primera vista",it:"Luoghi celebri che riconoscerai al primo sguardo",de:"Berühmte Orte, die Sie auf den ersten Blick erkennen"},        hint:"famous recognizable place landmark known city building landscape monument" },
  { id:"natureza",     icon:"🌿", color:"#5B8B5B", desc:{fr:"Paysages et nature",en:"Landscapes and the natural world",es:"Paisajes y naturaleza",it:"Paesaggi e natura",de:"Landschaften und Natur"},            hint:"landscape nature wilderness countryside forest pastoral sea mountain" },
  { id:"familiar",     icon:"🏠", color:"#8B7A5B", desc:{fr:"Scènes d'intérieur et vie de tous les jours au foyer",en:"Domestic everyday life — interior scenes",es:"Escenas de interior y vida cotidiana en el hogar",it:"Scene d'interno e vita quotidiana in famiglia",de:"Interieurs und häuslicher Alltag"},                    hint:"domestic interior family everyday life home genre room" },
  { id:"nudes",        icon:"🌸", color:"#9B7A7A", desc:{fr:"Le nu féminin dans la tradition classique",en:"The female nude in the classical tradition",es:"El desnudo femenino en la tradición clásica",it:"Il nudo femminile nella tradizione classica",de:"Der weibliche Akt in der klassischen Tradition"},  hint:"nude female Venus goddess classical mythology figure woman" },
  { id:"esoterico",    icon:"🔮", color:"#5B5B8B", desc:{fr:"Alchimie, Rose-Croix et autres traditions ésotériques",en:"Alchemy, Rosicrucianism, and other esoteric traditions",es:"Alquimia, rosacrucismo y otras tradiciones esotéricas",it:"Alchimia, Rosacroce e altre tradizioni esoteriche",de:"Alchemie, Rosenkreuzertum und andere esoterische Traditionen"},hint:"esoteric occult alchemy Rosicrucian mysticism symbolic hidden knowledge Varo" },
  { id:"sacro",        icon:"⛪", color:"#8B7A4A", desc:{fr:"L'art sacré et le baroque\u00a0: la foi, les saints, les anges",en:"Sacred art and the Baroque: faith, saints, and angels",es:"El arte sacro y el barroco: la fe, los santos, los ángeles",it:"L'arte sacra e il Barocco: la fede, i santi, gli angeli",de:"Sakrale Kunst und Barock: Glaube, Heilige, Engel"},          hint:"religious baroque sacred faith saints angels Madonna Christ altarpiece" },
  { id:"arquitetura",  icon:"🏛", color:"#6B6B5B", desc:{fr:"L'architecture comme sujet\u00a0: édifices, ponts et ouvrages d'art",en:"Architecture as the subject: buildings, bridges, and other structures",es:"La arquitectura como tema: edificios, puentes y otras obras",it:"L'architettura come soggetto: edifici, ponti e altre opere",de:"Architektur als Bildgegenstand: Gebäude, Brücken und andere Bauwerke"},hint:"architecture building bridge church cathedral palace construction exterior" },
  { id:"povo",         icon:"👥", color:"#7A6B5B", desc:{fr:"Les gens du peuple, au travail et dans la vie de tous les jours",en:"Ordinary people at work and in daily life",es:"La gente del pueblo, en el trabajo y en la vida diaria",it:"La gente del popolo, al lavoro e nella vita di ogni giorno",de:"Einfache Leute bei der Arbeit und im Alltag"},      hint:"peasant workers people folk context activity scene labor market crowd" },
  { id:"luz_sol",      icon:"☀️", color:"#A08B4A", desc:{fr:"La lumière du soleil dans le ciel, sur les êtres, les paysages et les édifices",en:"Sunlight in the sky and on people, landscapes, and buildings",es:"La luz del sol en el cielo, sobre las personas, los paisajes y los edificios",it:"La luce del sole nel cielo, sulle persone, sui paesaggi e sugli edifici",de:"Sonnenlicht am Himmel, auf Menschen, Landschaften und Gebäuden"},hint:"sunlight sunshine luminism golden light sky landscape people" },
  { id:"cores",        icon:"🌈", color:"#7B5B9B", desc:{fr:"La couleur comme langage, de l'impressionnisme au fauvisme",en:"Color as a language, from Impressionism to Fauvism",es:"El color como lenguaje, del impresionismo al fauvismo",it:"Il colore come linguaggio, dall'Impressionismo al Fauvismo",de:"Farbe als Sprache, vom Impressionismus bis zum Fauvismus"},hint:"fauvism impressionism pop art color language Matisse Monet Warhol Basquiat vibrant" },
  { id:"cidades",      icon:"🌊", color:"#3A3A6E", desc:{fr:"L'abstraction, où la couleur porte l'émotion",en:"Abstraction, where color carries the feeling",es:"La abstracción, donde el color lleva la emoción",it:"L'astrazione, dove è il colore a portare l'emozione",de:"Abstraktion, in der die Farbe das Gefühl trägt"},                    hint:"abstract expressionism Kandinsky Pollock Rothko Malevich color form reality" },
  { id:"fase",         icon:"🧠", color:"#5B8B7B", desc:{fr:"Rêves, visions et regard intérieur",en:"Dreams, visions, and the inner eye",es:"Sueños, visiones y la mirada interior",it:"Sogni, visioni e sguardo interiore",de:"Träume, Visionen und der innere Blick"},    hint:"surrealism dream optical illusion Dalí Magritte De Chirico Vasarely 20th century" },
  { id:"femininas",    icon:"🎨", color:"#9B5B7B", desc:{fr:"Des femmes qui ont peint leur temps avec leur propre regard",en:"Women who painted their own time through their own eyes",es:"Mujeres que pintaron su tiempo con su propia mirada",it:"Donne che hanno dipinto il loro tempo con il proprio sguardo",de:"Frauen, die ihre Zeit mit dem eigenen Blick malten"},        hint:"female woman artist painter Frida Kahlo Tarsila Amaral Cassatt Morisot" },
];

// ─── Lua ──────────────────────────────────────────────────────────────────────
// O dia do calendário lunar começa em 1 no instante da lua nova verdadeira (calculada
// pelo algoritmo de Meeus, com erro de poucos minutos). A fase é a mais próxima da
// fração do ciclo, para que "Lua cheia" fique centrada e não comece dias antes.
const LUA = {
  fr: { rotulo:"Calendrier lunaire", dia:"jour",   fases:["Nouvelle lune","Premier croissant","Premier quartier","Gibbeuse croissante","Pleine lune","Gibbeuse décroissante","Dernier quartier","Dernier croissant"] },
  en: { rotulo:"Lunar calendar",     dia:"day",    fases:["New moon","Waxing crescent","First quarter","Waxing gibbous","Full moon","Waning gibbous","Last quarter","Waning crescent"] },
  es: { rotulo:"Calendario lunar",   dia:"día",    fases:["Luna nueva","Luna creciente","Cuarto creciente","Gibosa creciente","Luna llena","Gibosa menguante","Cuarto menguante","Luna menguante"] },
  pt: { rotulo:"Calendário lunar",   dia:"dia",    fases:["Lua nova","Lua crescente","Quarto crescente","Crescente gibosa","Lua cheia","Minguante gibosa","Quarto minguante","Lua minguante"] },
  it: { rotulo:"Calendario lunare",  dia:"giorno", fases:["Luna nuova","Luna crescente","Primo quarto","Gibbosa crescente","Luna piena","Gibbosa calante","Ultimo quarto","Luna calante"] },
  de: { rotulo:"Mondkalender",       dia:"Tag",    fases:["Neumond","Zunehmende Sichel","Erstes Viertel","Zunehmender Mond","Vollmond","Abnehmender Mond","Letztes Viertel","Abnehmende Sichel"] },
};
// Lua nova verdadeira (Meeus, Astronomical Algorithms, cap. 49) — erro de poucos minutos
function luaNovaJDE(k) {
  const T = k / 1236.85, r = Math.PI / 180;
  let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T - 0.00000015 * T ** 3 + 0.00000000073 * T ** 4;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const M  = (2.5534 + 29.10535670 * k - 0.0000014 * T * T) * r;
  const Mp = (201.5643 + 385.81693528 * k + 0.0107582 * T * T + 0.00001238 * T ** 3) * r;
  const F  = (160.7108 + 390.67050284 * k - 0.0016118 * T * T - 0.00000227 * T ** 3) * r;
  const Om = (124.7746 - 1.56375588 * k + 0.0020672 * T * T) * r;
  jde += -0.40720 * Math.sin(Mp) + 0.17241 * E * Math.sin(M) + 0.01608 * Math.sin(2 * Mp)
       + 0.01039 * Math.sin(2 * F) + 0.00739 * E * Math.sin(Mp - M) - 0.00514 * E * Math.sin(Mp + M)
       + 0.00208 * E * E * Math.sin(2 * M) - 0.00111 * Math.sin(Mp - 2 * F) - 0.00057 * Math.sin(Mp + 2 * F)
       + 0.00056 * E * Math.sin(2 * Mp + M) - 0.00042 * Math.sin(3 * Mp) + 0.00042 * E * Math.sin(M + 2 * F)
       + 0.00038 * E * Math.sin(M - 2 * F) - 0.00024 * E * Math.sin(2 * Mp - M) - 0.00017 * Math.sin(Om)
       - 0.00007 * Math.sin(Mp + 2 * M);
  return jde;
}
const jdParaMs = jd => (jd - 2440587.5) * 86400000;   // TT ≈ UTC (diferença ~1 min)
function ultimaLuaNova(agora) {
  let k = Math.floor((agora / 86400000 + 2440587.5 - 2451550.09766) / 29.530588861) + 1;
  let t; while ((t = jdParaMs(luaNovaJDE(k))) > agora) k--;
  return { inicio: t, fim: jdParaMs(luaNovaJDE(k + 1)) };
}
function getMoonPhase() {
  const agora = Date.now();
  const { inicio, fim } = ultimaLuaNova(agora);
  const frac = (agora - inicio) / (fim - inicio);           // 0 = lua nova, 0,5 = lua cheia
  const idx  = Math.round(frac * 8) % 8;
  const p = ["🌑","🌒","🌓","🌔","🌕","🌖","🌗","🌘"];
  return { emoji:p[idx], idx, dia: Math.floor((agora - inicio) / 86400000) + 1 };
}

// ─── Temperatura ─────────────────────────────────────────────────────────────
async function getWeather() {
  return new Promise(resolve => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(async ({ coords: { latitude: lat, longitude: lon } }) => {
      try {
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current_weather=true&timezone=auto`);
        const d = await r.json();
        const cw = d.current_weather;
        let city = "";
        try {
          const gr = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`);
          const gd = await gr.json();
          city = gd.address?.city || gd.address?.town || gd.address?.village || "";
        } catch {}
        const code = cw?.weathercode ?? 0;
        const icon = code===0?"☀️":code<=3?"🌤":code<=49?"🌫":code<=69?"🌧":"⛈";
        resolve({ temp: cw?.temperature ?? 0, icon, city });   // °C; a barra converte para °F em inglês
      } catch { resolve(null); }
    }, () => resolve(null), { timeout: 6000, maximumAge: 300000 });
  });
}

// ─── Busca ────────────────────────────────────────────────────────────────────
async function searchArt(query, ala, fromYear, toYear, lang, limit = PAGE, offset = 0) {
  const p = new URLSearchParams({ q: query, lang: lang || "en", limit: String(limit), offset: String(offset) });
  if (ala) { p.append("ala", ala.nameEn||ala.id); p.append("alaHint", ala.hint||""); p.append("alaId", ala.id); }
  if (fromYear) p.append("fromYear", fromYear);
  if (toYear)   p.append("toYear", toYear);
  const seen = getSeenIds();
  if (seen.length > 0) p.append("exclude", seen.slice(0, 200).join(","));
  const res = await fetch(`/api/search?${p}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  const results = (data.results || []).map((o, i) => ({ ...o, id: o.id || `art_${Date.now()}_${i}` }));
  addSeenIds(results.map(r => r.id));
  const total = Number.isFinite(data.total) ? data.total : results.length;
  const hasMore = typeof data.hasMore === "boolean" ? data.hasMore : results.length >= limit;
  return { results, hasMore, total };
}

// ─── Galeria: sequência curada e fixa da ala, em blocos de 18 ──────────────
async function fetchGaleria(alaId, page) {
  const res = await fetch(`/api/galeria/${encodeURIComponent(alaId)}?page=${page}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return { results: data.results || [], hasMore: !!data.hasMore, total: data.total || 0 };
}

// ─── Logo ─────────────────────────────────────────────────────────────────────
export function Logo({ small }) {
  const n=small?16:40, d=small?26:68, a=small?16:44;
  return (
    <div style={{ display:"flex", alignItems:"baseline", lineHeight:1, userSelect:"none" }}>
      <span style={{ fontFamily:"Verdana,Geneva,sans-serif", fontSize:n, fontWeight:700, color:"#111", letterSpacing:small?"0.04em":"0.04em", textTransform:"uppercase" }}>Germanus</span>
      <span style={{ fontFamily:"'Cormorant Garamond',Georgia,serif", fontSize:d, fontWeight:700, color:"#1545c7", margin:"0 1px" }}>.</span>
      <span style={{ fontFamily:"'Cormorant Garamond',Georgia,serif", fontSize:a, fontWeight:700, color:"#d41515", letterSpacing:"-0.02em" }}>Art</span>
    </div>
  );
}

// ─── Seletor de idioma — como antes: quatro bandeiras e "outros idiomas" ─────
// Inglês americano é a primeira opção (o site abre em português). Italiano e alemão ficam no menu "outros idiomas";
// quando um deles está ativo, o menu mostra qual é.
const IDIOMAS_PRINCIPAIS = [
  { code:"en", flag:"🇺🇸", nome:"English" },
  { code:"fr", flag:"🇫🇷", nome:"Français" },
  { code:"es", flag:"🇪🇸", nome:"Español" },
  { code:"pt", flag:"🇵🇹", nome:"Português" },
];
const IDIOMAS_OUTROS = [
  { code:"it", flag:"🇮🇹", nome:"Italiano" },
  { code:"de", flag:"🇩🇪", nome:"Deutsch" },
];
const ROT_OUTROS = {
  en:"other languages", fr:"autres langues", es:"otros idiomas",
  pt:"outros idiomas", it:"altre lingue", de:"weitere Sprachen",
};
export function LangSwitcher({ lang, setLang }) {
  const [abrir, setAbrir] = useState(false);
  const escolher = code => { setLang(code); saveLang(code); setAbrir(false); };
  const ativoOutro = IDIOMAS_OUTROS.find(l => l.code === lang);
  const btn = (l) => (
    <button key={l.code} onClick={() => escolher(l.code)} title={l.nome} aria-label={l.nome}
      aria-pressed={lang===l.code}
      style={{
        background:"none", border:"none", cursor:"pointer",
        fontSize:20, lineHeight:1, padding:"2px 3px",
        opacity: lang===l.code ? 1 : 0.35,
        borderBottom: lang===l.code ? "2px solid #0a0a0a" : "2px solid transparent",
        transition:"all .2s"
      }}>
      {l.flag}
    </button>
  );
  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems:"flex-end", gap:3 }}>
      <div className="lang-switcher">{IDIOMAS_PRINCIPAIS.map(btn)}</div>
      <div style={{ position:"relative" }}>
        <button onClick={() => setAbrir(a => !a)} aria-expanded={abrir}
          style={{ background:"none", border:"none", padding:0, fontSize:11, color:"#0a0a0a",
                   cursor:"pointer", letterSpacing:0.3, opacity: ativoOutro ? 0.9 : 0.65,
                   fontFamily:"'Cormorant Garamond',Georgia,serif", userSelect:"none" }}>
          {ativoOutro ? `${ativoOutro.flag} ${ativoOutro.nome}` : (ROT_OUTROS[lang] || ROT_OUTROS.en)} ▾
        </button>
        {abrir && (
          <div style={{ position:"absolute", right:0, top:"18px", background:"#fff",
                        border:"1px solid #e0e0e0", borderRadius:6, boxShadow:"0 2px 8px rgba(0,0,0,.12)",
                        padding:4, zIndex:50, display:"flex", flexDirection:"column", gap:2 }}>
            {IDIOMAS_OUTROS.map(l => (
              <button key={l.code} onClick={() => escolher(l.code)}
                style={{ background: lang===l.code?"#f0f0f0":"none", border:"none", cursor:"pointer",
                         fontSize:12, padding:"4px 10px", whiteSpace:"nowrap", textAlign:"left",
                         display:"flex", alignItems:"center", gap:6, borderRadius:4 }}>
                <span style={{ fontSize:16 }}>{l.flag}</span> {l.nome}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Rodapé: "X obras · Acervo: <museu>" ao lado do logo pequeno
// Total e rótulo fixos; só o nome do museu troca, um por vez, por esmaecimento.
const ROT_ACERVO = { en:"Collections:", fr:"Collections\u00a0:", es:"Colecciones:", pt:"Acervo:", it:"Collezioni:", de:"Sammlungen:" };
const ROT_OBRAS  = { en:"works", fr:"œuvres", es:"obras", pt:"obras", it:"opere", de:"Werke" };
const LOCALE     = { fr:"fr-FR", en:"en-US", es:"es-ES", pt:"pt-BR", it:"it-IT", de:"de-DE" };
function AcervoRodape({ lang = "en" }) {
  const [lista, setLista]     = useState([]);
  const [total, setTotal]     = useState(null);
  const [i, setI]             = useState(0);
  const [visivel, setVisivel] = useState(true);
  const PAUSA = 3400, FADE = 650;
  useEffect(() => {
    fetch("/api/acervo/instituicoes").then(r => r.ok ? r.json() : null)
      .then(d => { setLista((d?.instituicoes || []).map(x => x.nome)); if (d?.total) setTotal(d.total); })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (lista.length <= 1) return;
    const quieto = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let t2;
    const t = setInterval(() => {
      if (quieto) { setI(x => x + 1); return; }
      setVisivel(false);
      t2 = setTimeout(() => { setI(x => x + 1); setVisivel(true); }, FADE);
    }, PAUSA + FADE);
    return () => { clearInterval(t); clearTimeout(t2); };
  }, [lista.length]);
  if (!lista.length && !total) return null;
  const caps = { fontFamily:"Verdana,sans-serif", fontSize:9, letterSpacing:2, textTransform:"uppercase", color:"#aaa", whiteSpace:"nowrap" };
  const nome = lista.length ? lista[i % lista.length] : "";
  return (
    <div className="germ-acervo-rodape" style={{ display:"flex", alignItems:"baseline", flexWrap:"wrap", gap:"6px 0" }}>
      {total ? (
        <span style={caps}>{total.toLocaleString(LOCALE[lang] || "pt-BR")} {ROT_OBRAS[lang] || ROT_OBRAS.en}</span>
      ) : null}
      {total && lista.length ? <span className="germ-acervo-sep" style={{ ...caps, color:"#d6d1c7", margin:"0 10px" }}>·</span> : null}
      {lista.length ? (
        <span style={{ display:"inline-flex", alignItems:"baseline", whiteSpace:"nowrap" }}
              aria-label={`${ROT_ACERVO[lang] || ROT_ACERVO.en} ${lista.join(", ")}`}>
          <span style={caps} aria-hidden="true">{ROT_ACERVO[lang] || ROT_ACERVO.en}</span>
          <span aria-hidden="true" style={{
            marginLeft:8, fontFamily:"'Cormorant Garamond',Georgia,serif", fontStyle:"italic", fontSize:13.5,
            letterSpacing:"0.01em", color:"#8a8478", display:"inline-block",
            maxWidth:"min(280px, 62vw)", overflow:"hidden", textOverflow:"ellipsis", verticalAlign:"baseline",
            opacity: visivel ? 1 : 0, transform:`translateY(${visivel ? 0 : 3}px)`,
            transition:`opacity ${FADE}ms ease, transform ${FADE}ms ease` }}>
            {nome}
          </span>
        </span>
      ) : null}
    </div>
  );
}

// ─── Barra ambiente ───────────────────────────────────────────────────────────
function AmbientBar({ lang = "en" }) {
  const [moon, setMoon]       = useState(null);
  const [weather, setWeather] = useState(null);
  const [wL, setWL]           = useState(true);
  useEffect(() => {
    setMoon(getMoonPhase());
    getWeather().then(w => { setWeather(w); setWL(false); });
  }, []);
  const s = { fontSize:10, color:"#999", fontFamily:"Verdana,sans-serif", letterSpacing:.3 };
  return (
    <div className="germ-ambient" style={{ background:"#f5f4f0", borderBottom:"1px solid #ece9e2", padding:"5px 36px", display:"flex", justifyContent:"space-between", alignItems:"center", gap:"2px 12px", flexWrap:"wrap" }}>
      <span style={s}>{moon && (() => { const L = LUA[lang] || LUA.en;
        return `${moon.emoji} ${L.rotulo} · ${L.dia} ${moon.dia} · ${L.fases[moon.idx]}`; })()}</span>
      <span style={s}>{wL?"···":weather?`${weather.icon} ${lang==="en" ? `${Math.round(weather.temp*9/5+32)}°F` : `${Math.round(weather.temp)}°C`}${weather.city?` · ${weather.city}`:""}` : "—"}</span>
    </div>
  );
}

// ─── Botão de ala — texto, padding 3mm (≈11px) ───────────────────────────────
function AlaBtn({ name, ala, active, onClick }) {
  const [h,setH] = useState(false);
  const hot = active || h;
  return (
    <button className={`ala-btn${active?" ala-btn--active":""}`} onClick={onClick} onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)}
      style={{
        display:"flex", alignItems:"center",
        padding:"7px 14px",
        background: hot
          ? `linear-gradient(90deg, ${ala.color}45 0%, ${ala.color}12 50%, #faf9f7 100%)`
          : `linear-gradient(90deg, ${ala.color}18 0%, ${ala.color}05 50%, #faf9f7 100%)`,
        border:"1px solid",
        borderColor: hot ? `${ala.color}66` : "#e8e4dc",
        borderLeft: `3px solid ${active ? ala.color : hot ? ala.color+"aa" : "#e0dbd0"}`,
        borderRadius:3, cursor:"pointer", transition:"all .18s",
        textAlign:"left", width:"100%",
        boxShadow: active ? `0 2px 8px ${ala.color}22` : "none",
      }}>
      <span style={{
        margin:0, fontSize:12, lineHeight:"1",
        fontFamily:"Verdana,sans-serif",
        fontWeight: active ? 700 : 500,
        color: active ? "#0a0a0a" : "#2a2a2a",
        letterSpacing:".3px", display:"block",
      }}>{name}</span>
    </button>
  );
}

// ─── Página da obra: o texto no idioma do site (se houver) e a ficha ────────
const cachePaginas = new Map();
function buscarPagina(id, lang) {
  const k = `${id}|${lang}`;
  if (!cachePaginas.has(k)) {
    cachePaginas.set(k, fetch(`/api/obra/${encodeURIComponent(id)}/pagina?lang=${lang}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!d) return null;
        const texto = d.texto && d.texto.paragrafos && d.texto.paragrafos.length ? d.texto : null;
        const ficha = d.ficha && d.ficha.campos && d.ficha.campos.length ? d.ficha : null;
        return (texto || ficha) ? { texto, ficha } : null;
      })
      .catch(() => { cachePaginas.delete(k); return null; }));
  }
  return cachePaginas.get(k);
}
// Endereço próprio da obra aberta no visor (o mesmo que o Google indexa)
export const urlObra = (id, lang) => `/obra/${encodeURIComponent(id)}${lang && lang !== "pt" ? `?lang=${lang}` : ""}`;

// ─── Visor de zoom em alta resolução (com setas: anterior / próxima) ─────────
// onPrev/onNext opcionais: quando presentes, mostra setas, aceita ← → do teclado
// e o gesto de deslizar no celular. pos/total exibem "37 / 1.240".
// O visor é a página da obra: a imagem ocupa a primeira tela e, rolando para baixo,
// vem o texto no idioma do site (quando houver) e a ficha da obra.
// As setas trocam imagem, texto e ficha juntos.
function ZoomViewer({ art, onClose, onPrev, onNext, pos, total, neighbors = [], lang = "en", noTexto = false }) {
  const t = T[lang] || T.en;
  const [pagina, setPagina] = useState(null);  // { texto, ficha } — null enquanto carrega
  const [lendo, setLendo]   = useState(false); // rolou até o texto → setas laterais somem
  const rolagem = useRef(null);
  const textoRef = useRef(null);

  useEffect(() => {
    let vivo = true;
    setPagina(null); setLendo(false);
    if (rolagem.current) rolagem.current.scrollTop = 0;
    buscarPagina(art.id, lang).then(d => { if (vivo) setPagina(d); });
    neighbors.forEach(n => { if (n) buscarPagina(n.id, lang); });
    return () => { vivo = false; };
  }, [art.id, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  // noTexto: abre direto no texto da obra (Histórias do Acervo → "Ler o texto")
  useEffect(() => {
    if (noTexto && pagina && pagina.texto && textoRef.current && rolagem.current) rolagem.current.scrollTop = textoRef.current.offsetTop;
  }, [pagina, noTexto]);
  const [scale, setScale]   = useState(1);
  const [pos2, setPos]      = useState({ x: 0, y: 0 });
  const [drag, setDrag]     = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [touch, setTouch]   = useState(null);
  const [baixa, setBaixa]   = useState(false); // HD falhou → usa a imagem normal

  const src = baixa ? art.imageUrl : (art.imageHd || art.imageUrl);

  // nova obra → volta ao enquadramento inicial
  useEffect(() => { setScale(1); setPos({ x: 0, y: 0 }); setLoaded(false); setBaixa(false); }, [art.id]);

  // pré-carrega as vizinhas para a troca pelas setas ser imediata
  useEffect(() => {
    neighbors.forEach(n => { if (n) { const im = new Image(); im.src = n.imageHd || n.imageUrl; } });
  }, [art.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = e => {
      if (e.key === "Escape") onClose();
      if (e.key === "+" || e.key === "=") setScale(s => Math.min(s + 0.4, 8));
      if (e.key === "-") setScale(s => Math.max(s - 0.4, 1));
      if (e.key === "ArrowRight" && onNext) onNext();
      if (e.key === "ArrowLeft"  && onPrev) onPrev();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose, onPrev, onNext]);

  const onWheel = e => {
    // a rodinha rola a página até o texto e a ficha; o zoom fica no Ctrl+rodinha e nos botões
    if (pagina && !e.ctrlKey && scale <= 1) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.3 : 0.3;
    setScale(s => Math.min(Math.max(s + delta, 1), 8));
  };
  const onMouseDown = e => { if (scale <= 1) return; setDrag({ x: e.clientX - pos2.x, y: e.clientY - pos2.y }); };
  const onMouseMove = e => { if (!drag) return; setPos({ x: e.clientX - drag.x, y: e.clientY - drag.y }); };
  const onMouseUp = () => setDrag(null);
  const reset = () => { setScale(1); setPos({ x: 0, y: 0 }); };

  // deslizar no celular (só sem zoom, para não brigar com o arrasto)
  const onTouchStart = e => { if (scale > 1) return; const t0 = e.touches[0]; setTouch({ x: t0.clientX, y: t0.clientY }); };
  const onTouchEnd = e => {
    if (!touch) return;
    const t1 = e.changedTouches[0];
    const dx = t1.clientX - touch.x, dy = t1.clientY - touch.y;
    setTouch(null);
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0 && onNext) onNext();
      if (dx > 0 && onPrev) onPrev();
    }
  };

  const navTexto = { background:"none", border:"none", padding:"6px 0", cursor:"pointer", color:"#7a2430",
    fontFamily:"Verdana,sans-serif", fontSize:11, letterSpacing:1, textTransform:"uppercase" };
  const arrow = side => ({
    position:"fixed", top:"50%", [side]:12, transform:"translateY(-50%)", zIndex:100000,
    width:48, height:64, borderRadius:6, border:"1px solid rgba(255,255,255,0.3)",
    background:"rgba(255,255,255,0.10)", color:"#fff", fontSize:28, lineHeight:"1",
    cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center",
  });

  const irAoTexto = e => {
    e.stopPropagation();
    if (textoRef.current && rolagem.current) rolagem.current.scrollTo({ top: textoRef.current.offsetTop, behavior: "smooth" });
  };
  const onRolar = e => {
    const el = e.currentTarget;
    setLendo(el.scrollTop > el.clientHeight * 0.45);
  };
  const texto = pagina && pagina.texto;
  const ficha = pagina && pagina.ficha;
  const tituloPagina = (texto && texto.titulo) || (ficha && ficha.titulo) || art.title;

  return createPortal(
    <div ref={rolagem} onClick={onClose} onScroll={pagina ? onRolar : undefined}
      style={{ position:"fixed", top:0, left:0, right:0, bottom:0, width:"100vw", height:"100vh",
        zIndex:99999, background:"rgba(10,10,10,0.95)",
        overflowX:"hidden", overflowY: pagina ? "auto" : "hidden", WebkitOverflowScrolling:"touch",
        cursor: scale > 1 ? (drag ? "grabbing" : "grab") : "default" }}>
     <div style={{ position:"relative", width:"100%", height:"100vh", flexShrink:0,
        display:"flex", alignItems:"center", justifyContent:"center" }}>
      <div onClick={e => e.stopPropagation()} onWheel={onWheel}
        onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp}
        onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
        onDoubleClick={() => scale > 1 ? reset() : setScale(2.5)}
        style={{ overflow:"hidden", width:"94vw", height:"84vh", display:"flex", alignItems:"center", justifyContent:"center" }}>
        {!loaded && (
          <div style={{ position:"absolute", color:"#888", fontFamily:"Verdana,sans-serif", fontSize:13 }}>
            <span style={{ display:"inline-block", animation:"spin 1s linear infinite" }}>⟳</span> {t.hd}
          </div>
        )}
        <img key={art.id} src={src} alt={art.title} draggable={false} onLoad={() => setLoaded(true)}
          onError={() => { if (!baixa && art.imageHd && art.imageHd !== art.imageUrl) setBaixa(true); else setLoaded(true); }}
          style={{ width:"100%", height:"100%", objectFit:"contain", display:"block",
            transform:`translate(${pos2.x}px, ${pos2.y}px) scale(${scale})`,
            transformOrigin:"center center",
            transition: drag ? "none" : "transform .15s ease-out",
            opacity: loaded ? 1 : 0, userSelect:"none" }}/>
      </div>

      {/* legenda: título · artista · posição na sequência */}
      <div onClick={e => e.stopPropagation()}
        style={{ position:"absolute", left:0, right:0, bottom: pagina ? 8 : 14, textAlign:"center", zIndex:100000, padding:"0 70px", pointerEvents:"none" }}>
        <p style={{ margin:0, color:"#eee", fontFamily:"'Cormorant Garamond',serif", fontSize:17, fontStyle:"italic",
          whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>{art.title}</p>
        <p style={{ margin:"2px 0 0", color:"#999", fontFamily:"Verdana,sans-serif", fontSize:10.5, letterSpacing:.5 }}>
          {[art.artist, art.date].filter(Boolean).join(" · ")}
          {pos && total ? `  ·  ${pos.toLocaleString()} / ${total.toLocaleString()}` : ""}
        </p>
        {pagina && (
          <button onClick={irAoTexto}
            style={{ pointerEvents:"auto", marginTop:6, background:"none", border:"none", color:"#d8cfbf", cursor:"pointer",
              fontFamily:"Verdana,sans-serif", fontSize:10, letterSpacing:1.5, textTransform:"uppercase", padding:"4px 10px" }}>
            {texto ? t.lerTexto : t.verFicha} ↓
          </button>
        )}
      </div>
     </div>

      {/* página da obra: o texto (se houver no idioma do site) e a ficha, logo abaixo da imagem */}
      {pagina && (
        <section ref={textoRef} lang={LANG_HTML[lang] || lang} onClick={e => e.stopPropagation()}
          style={{ background:"#f7f4ee", color:"#1b1714", cursor:"auto", padding:"56px 22px 72px" }}>
          <style>{`
            .obra-ficha { margin:0; display:grid; grid-template-columns:150px 1fr; gap:9px 18px; overflow-wrap:anywhere; }
            .obra-ficha dt { font-family:Verdana,sans-serif; font-size:8.5px; letter-spacing:1.4px; text-transform:uppercase;
              color:#9a9184; padding-top:5px; }
            .obra-ficha dd { margin:0; font-family:'Cormorant Garamond',Georgia,serif; font-size:17px; line-height:1.45; color:#2a2622; }
            .obra-ficha a { color:#2a2622; text-decoration:underline; text-decoration-color:#cfc8bb; text-underline-offset:3px; }
            @media (max-width:560px) {
              .obra-ficha { grid-template-columns:1fr; gap:0; }
              .obra-ficha dt { padding-top:11px } .obra-ficha dt:first-child { padding-top:0 }
            }
          `}</style>
          <article style={{ maxWidth:680, margin:"0 auto" }}>
            <h2 style={{ margin:"0 0 6px", fontFamily:"'Cormorant Garamond',serif", fontWeight:500, fontStyle:"italic",
              fontSize:30, lineHeight:1.15, textAlign:"center" }}>{tituloPagina}</h2>
            <p style={{ margin:"0 0 34px", fontFamily:"Verdana,sans-serif", fontSize:11, letterSpacing:1, color:"#7a7064",
              textAlign:"center", textTransform:"uppercase" }}>
              {[art.artist, art.date].filter(Boolean).join(" · ")}
            </p>
            {texto && texto.paragrafos.map((p, i) => (
              <p key={i} style={{ margin:"0 0 1.05em", fontFamily:"'Cormorant Garamond',serif", fontSize:20.5, lineHeight:1.6,
                textAlign:"justify", textJustify:"inter-word", hyphens:"auto", WebkitHyphens:"auto" }}>{p}</p>
            ))}
            {ficha && (
              <div style={texto ? { marginTop:44, paddingTop:26, borderTop:"1px solid #ddd5c7" } : undefined}>
                {texto && <h3 style={{ margin:"0 0 16px", fontFamily:"Verdana,sans-serif", fontSize:9.5, fontWeight:400,
                  letterSpacing:2, textTransform:"uppercase", color:"#9a9184" }}>{t.ficha}</h3>}
                <dl className="obra-ficha">
                  {ficha.campos.map(([rotulo, valor]) => (
                    <div key={rotulo} style={{ display:"contents" }}><dt>{rotulo}</dt><dd>{valor}</dd></div>
                  ))}
                  {ficha.fonte && (
                    <div style={{ display:"contents" }}>
                      <dt>{ficha.fonte.rotulo}</dt>
                      <dd><a href={ficha.fonte.url} target="_blank" rel="noopener noreferrer">{ficha.fonte.nome} ↗</a></dd>
                    </div>
                  )}
                </dl>
              </div>
            )}
            {(onPrev || onNext) && (
              <nav style={{ display:"flex", justifyContent:"space-between", gap:12, marginTop:44, paddingTop:18, borderTop:"1px solid #ddd5c7" }}>
                <span>{onPrev && <button onClick={e => { e.stopPropagation(); onPrev(); }} style={navTexto}>‹ {t.ant}</button>}</span>
                <span>{onNext && <button onClick={e => { e.stopPropagation(); onNext(); }} style={navTexto}>{t.prox} ›</button>}</span>
              </nav>
            )}
          </article>
        </section>
      )}

      {onPrev && !lendo && <button aria-label={t.ant} title={t.ant} onClick={e => { e.stopPropagation(); onPrev(); }} style={arrow("left")}>‹</button>}
      {onNext && !lendo && <button aria-label={t.prox} title={t.prox} onClick={e => { e.stopPropagation(); onNext(); }} style={arrow("right")}>›</button>}

      <div style={{ position:"fixed", top:16, right:16, display:"flex", gap:8, zIndex:100000 }}>
        {!lendo && <>
        <ZoomBtn rotulo={t.zoomMais} onClick={e => { e.stopPropagation(); setScale(s => Math.min(s + 0.5, 8)); }}>+</ZoomBtn>
        <ZoomBtn rotulo={t.zoomMenos} onClick={e => { e.stopPropagation(); setScale(s => Math.max(s - 0.5, 1)); }}>−</ZoomBtn>
        <ZoomBtn rotulo={t.zoomReset} onClick={e => { e.stopPropagation(); reset(); }}>⟲</ZoomBtn>
        </>}
        <ZoomBtn rotulo={t.fechar} onClick={e => { e.stopPropagation(); onClose(); }} close>✕</ZoomBtn>
      </div>
    </div>,
    document.body
  );
}

function ZoomBtn({ children, onClick, close, rotulo }) {
  const [h, setH] = useState(false);
  return (
    <button onClick={onClick} title={rotulo} aria-label={rotulo} onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ width:44, height:44, borderRadius:6,
        background: close ? (h ? "#d41515" : "rgba(212,21,21,0.8)") : (h ? "#fff" : "rgba(255,255,255,0.15)"),
        border:"1px solid rgba(255,255,255,0.4)", color: (h && !close) ? "#111" : "#fff",
        fontSize:20, fontWeight:700, cursor:"pointer", transition:"all .15s",
        display:"flex", alignItems:"center", justifyContent:"center",
        boxShadow:"0 2px 8px rgba(0,0,0,0.4)" }}>
      {children}
    </button>
  );
}

// ─── Card de obra ─────────────────────────────────────────────────────────────
function Card({ art, onAdd, onRemove, inCollection, onNavigate, onZoom, t, lang="en" }) {
  const [open,setOpen]    = useState(false);
  const [imgErr,setImgErr]= useState(false);
  const [imgOk,setImgOk]  = useState(false);
  const [zoom,setZoom]    = useState(false);
  const nav=(q,id)=>onNavigate&&onNavigate(q,id);
  const ala = ALAS.find(a=>a.id===art.alaId);

  return (
    <div className="artwork-card" style={{ background:"#fff", border:"1px solid #e8e4dc", overflow:"hidden", display:"flex", flexDirection:"column" }}
      onMouseEnter={e=>{ e.currentTarget.style.borderColor="#aaa"; e.currentTarget.style.boxShadow="3px 3px 0 #0a0a0a20"; }}
      onMouseLeave={e=>{ e.currentTarget.style.borderColor="#e8e4dc"; e.currentTarget.style.boxShadow="none"; }}>

      <div className="artwork-card__img-area" style={{ borderBottom:"1px solid #ece9e2", overflow:"hidden", position:"relative", display:"flex", alignItems:"center", justifyContent:"center" }}>
        {art.imageUrl&&!imgErr?(
          <>
            {!imgOk&&<div style={{ position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center", background:"#f2f0eb" }}><div style={{ width:20, height:20, border:"2px solid #ddd", borderTopColor:"#888", borderRadius:"50%", animation:"spin 1s linear infinite" }}/></div>}
            <img src={art.imageUrl} alt={art.title} className="artwork-card__img" onClick={()=>onZoom?onZoom():setZoom(true)} loading="lazy" decoding="async" style={{ opacity:imgOk?1:0, transition:"opacity .3s", cursor:"zoom-in" }} onLoad={()=>setImgOk(true)} onError={()=>{ setImgErr(true); fetch("/api/obra/imagem-morta",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:art.id})}).catch(()=>{}); }}/>
          </>
        ):(
          <div className="artwork-card__placeholder" style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:6, padding:12, textAlign:"center" }}>
            <span style={{ fontSize:24, opacity:.1 }}>🖼</span>
            <span style={{ fontSize:9, color:"#bbb", fontFamily:"monospace", letterSpacing:1.5, textTransform:"uppercase" }}>{t.noImg}</span>
            {art.externalUrl&&<a href={art.externalUrl} target="_blank" rel="noreferrer" style={{ fontSize:9, color:"#aaa", fontFamily:"monospace" }}>wikipedia ↗</a>}
          </div>
        )}
        {ala&&<div style={{ position:"absolute", top:7, left:7, background:`${ala.color}ee`, borderRadius:2, padding:"2px 7px" }}><span style={{ fontSize:9, color:"#fff", fontFamily:"Verdana,sans-serif", letterSpacing:.5 }}>{t.alas[ala.id]}</span></div>}
      </div>

      <div className="artwork-card__content" style={{ flex:1, display:"flex", flexDirection:"column", gap:5 }}>
        <h3 className="artwork-card__title" style={{ margin:0, lineHeight:1.35 }}>{art.title}</h3>
        <p style={{ margin:0, fontSize:12, color:"#444", cursor:"pointer" }}
          onClick={()=>nav(art.artist?.split("(")[0].trim())}
          onMouseEnter={e=>e.target.style.color="#1a3a6e"} onMouseLeave={e=>e.target.style.color="#444"}>
          {art.artist}
        </p>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
          {art.date&&<span style={{ fontSize:10.5, color:"#aaa", fontFamily:"monospace" }}>{art.date}</span>}
          {art.origin&&<span onClick={()=>nav(art.origin)} style={{ fontSize:10.5, color:"#888", fontFamily:"monospace", cursor:"pointer", borderBottom:"1px dotted #ccc" }} onMouseEnter={e=>e.target.style.color="#1a3a6e"} onMouseLeave={e=>e.target.style.color="#888"}>🌍 {art.origin}</span>}
          {art.style&&<span onClick={()=>nav(art.style)} style={{ fontSize:10.5, color:"#888", fontFamily:"monospace", cursor:"pointer", borderBottom:"1px dotted #ccc" }} onMouseEnter={e=>e.target.style.color="#1a3a6e"} onMouseLeave={e=>e.target.style.color="#888"}>🎨 {art.style}</span>}
        </div>
        {art.museum&&<p className="artwork-card__museum" style={{ margin:0, lineHeight:1.4, cursor:"pointer" }} onClick={()=>nav(art.museum?.split(",")[0])} onMouseEnter={e=>e.currentTarget.style.color="#1a3a6e"} onMouseLeave={e=>e.currentTarget.style.color="#555"}>{art.museum}</p>}
        {art.medium&&<p style={{ margin:0, fontSize:10.5, color:"#bbb" }}>{art.medium.slice(0,80)}{art.medium.length>80?"…":""}</p>}

        {open&&(
          <div style={{ borderTop:"1px solid #f0ece4", paddingTop:9, display:"flex", flexDirection:"column", gap:5 }}>
            {art.dimensions&&<p style={{ margin:0, fontSize:10.5, color:"#bbb", fontFamily:"monospace" }}>{art.dimensions}</p>}
            {art.description&&<p className="justificado" style={{ margin:0, fontSize:13, color:"#444", lineHeight:1.65, fontFamily:"'Cormorant Garamond',serif" }}>{art.description}</p>}
            {art.wiki&&Object.values(art.wiki).some(Boolean)&&(()=>{
              const ordem = [lang, "en", "fr", "es", "it", "pt", "de"].filter(Boolean);
              const wLang = ordem.find(L => art.wiki[L]) || "en";
              const wText = art.wiki[wLang];
              if (!wText) return null;
              return (
                <div style={{ borderLeft:"2px solid #c4a46c", paddingLeft:8, margin:"4px 0" }}>
                  <p className="justificado" style={{ margin:0, fontSize:12.5, color:"#555", lineHeight:1.65,
                    fontFamily:"'Cormorant Garamond',serif", fontStyle:"italic" }}>
                    {wText}
                  </p>
                  <p style={{ margin:"4px 0 0", fontSize:9, color:"#bbb",
                    fontFamily:"Verdana,sans-serif", letterSpacing:1 }}>
                    {t.wikiFonte(wLang.toUpperCase())}
                  </p>
                </div>
              );
            })()}
            {art.credit&&<p style={{ margin:0, fontSize:10, color:"#ccc", fontStyle:"italic" }}>{art.credit}</p>}
            {art.externalUrl&&<a href={art.externalUrl} target="_blank" rel="noreferrer" style={{ color:"#1a3a6e", fontSize:11, fontFamily:"monospace" }}>{t.wikiLink}</a>}
            {onNavigate&&(
              <div style={{ borderTop:"1px solid #f5f0e8", paddingTop:7 }}>
                <p style={{ margin:"0 0 5px", fontSize:9, color:"#bbb", fontFamily:"Verdana,sans-serif", letterSpacing:1, textTransform:"uppercase" }}>{t.explore}</p>
                <div style={{ display:"flex", gap:5, flexWrap:"wrap" }}>
                  {art.artist&&<NavBtn onClick={()=>nav(art.artist?.split("(")[0].trim())}>+ {art.artist?.split("(")[0].trim()}</NavBtn>}
                  {art.style&&<NavBtn onClick={()=>nav(art.style)}>+ {art.style}</NavBtn>}
                  {art.alaId&&<NavBtn onClick={()=>nav("",art.alaId)} blue>{t.moreAla}</NavBtn>}
                  {art.date&&art.style&&<NavBtn onClick={()=>nav(`${art.style} ${art.date?.slice(0,4)}`)}>+ {t.samePeriod.replace("+ ","")}</NavBtn>}
                </div>
              </div>
            )}
          </div>
        )}

        <div style={{ display:"flex", gap:5, marginTop:"auto", paddingTop:8, borderTop:"1px solid #f5f0e8" }}>
          <Btn outline onClick={()=>setOpen(v=>!v)}>{open?t.close:t.details}</Btn>
          {onAdd&&!inCollection&&<Btn filled onClick={()=>onAdd(art)}>{t.add}</Btn>}
          {onAdd&&inCollection&&<Chip>{t.saved}</Chip>}
          {onRemove&&<Btn danger onClick={()=>onRemove(art.id)}>{t.remove}</Btn>}
        </div>
      </div>

      {zoom && <ZoomViewer art={art} onClose={()=>setZoom(false)} lang={lang}/>}
    </div>
  );
}

function NavBtn({ children, onClick, blue }) {
  const [h,setH]=useState(false);
  return <button onClick={onClick} onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)} style={{ background:h?(blue?"#1a3a6e":"#0a0a0a"):"#fff", border:`1px solid ${blue?(h?"#1a3a6e":"#c8d4e8"):(h?"#0a0a0a":"#e0dbd0")}`, borderRadius:2, color:h?"#fff":(blue?"#1a3a6e":"#777"), padding:"4px 9px", cursor:"pointer", fontSize:9.5, fontFamily:"Verdana,sans-serif", letterSpacing:.3, transition:"all .15s", whiteSpace:"nowrap" }}>{children}</button>;
}
function Btn({ children, onClick, filled, danger, outline }) {
  const [h,setH]=useState(false);
  const s={flex:danger?0:1,padding:danger?"6px 9px":"7px 0",cursor:"pointer",fontSize:9.5,fontFamily:"Verdana,sans-serif",letterSpacing:.5,borderRadius:2,border:"1px solid",transition:"all .15s"};
  const c=filled?{background:h?"#333":"#0a0a0a",borderColor:"#0a0a0a",color:"#fff"}:danger?{background:"#fff",borderColor:h?"#b22222":"#ddd",color:h?"#b22222":"#ccc"}:{background:"#fff",borderColor:h?"#0a0a0a":"#ddd",color:h?"#0a0a0a":"#aaa"};
  return <button onClick={onClick} style={{...s,...c}} onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)}>{children}</button>;
}
function Chip({ children }) {
  return <span style={{ flex:1, textAlign:"center", fontSize:9.5, color:"#aaa", padding:"7px 0", border:"1px solid #eee", borderRadius:2, fontFamily:"Verdana,sans-serif" }}>{children}</span>;
}

// ─── Filtro de anos ───────────────────────────────────────────────────────────
function YearRange({ from, to, onFrom, onTo, t }) {
  const inp={background:"#fff",border:"1px solid #e0dbd0",borderRadius:2,color:"#333",padding:"5px 8px",fontSize:11,outline:"none",fontFamily:"Verdana,sans-serif",width:72,textAlign:"center"};
  return (
    <div style={{ display:"flex", alignItems:"center", gap:7 }}>
      <span style={{ fontSize:9.5, color:"#aaa", fontFamily:"Verdana,sans-serif" }}>{t.from}</span>
      <input type="number" placeholder="1400" value={from} onChange={e=>onFrom(e.target.value)} style={inp}/>
      <span style={{ fontSize:9.5, color:"#aaa", fontFamily:"Verdana,sans-serif" }}>{t.to}</span>
      <input type="number" placeholder="2025" value={to} onChange={e=>onTo(e.target.value)} style={inp}/>
      {(from||to)&&<button onClick={()=>{onFrom("");onTo("");}} style={{ background:"none",border:"none",color:"#ccc",cursor:"pointer",fontSize:12 }}>✕</button>}
    </div>
  );
}

// ─── Formulário manual ────────────────────────────────────────────────────────
const EMPTY={title:"",artist:"",date:"",medium:"",dimensions:"",origin:"",style:"",museum:"",description:"",imageUrl:"",externalUrl:"",credit:"",alaId:""};
function ManualForm({ onAdd, t }) {
  const [f,setF]=useState(EMPTY);
  const s=(k,v)=>setF(x=>({...x,[k]:v}));
  const base={width:"100%",background:"#fff",border:"1px solid #e0dbd0",borderRadius:2,color:"#0a0a0a",padding:"9px 11px",fontSize:13,outline:"none",fontFamily:"'Cormorant Garamond',serif"};
  const inp=(label,key,rows)=>(
    <div style={{ display:"flex",flexDirection:"column",gap:4 }}>
      <label style={{ fontSize:9.5,color:"#aaa",fontFamily:"Verdana,sans-serif",letterSpacing:1,textTransform:"uppercase" }}>{label}</label>
      {rows?<textarea rows={rows} value={f[key]} onChange={e=>s(key,e.target.value)} style={{...base,resize:"vertical"}}/>:<input value={f[key]} onChange={e=>s(key,e.target.value)} style={base}/>}
    </div>
  );
  return (
    <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:13 }}>
      <div style={{ gridColumn:"1/-1" }}>{inp(t.fields.title,"title")}</div>
      {inp(t.fields.artist,"artist")} {inp(t.fields.date,"date")}
      {inp(t.fields.medium,"medium")} {inp(t.fields.dim,"dimensions")}
      {inp(t.fields.origin,"origin")} {inp(t.fields.style,"style")}
      {inp(t.fields.museum,"museum")} {inp(t.fields.credit,"credit")}
      <div style={{ gridColumn:"1/-1" }}>
        <label style={{ fontSize:9.5,color:"#aaa",fontFamily:"Verdana,sans-serif",letterSpacing:1,textTransform:"uppercase",display:"block",marginBottom:4 }}>{t.fields.gallery}</label>
        <select value={f.alaId} onChange={e=>s("alaId",e.target.value)} style={{...base,cursor:"pointer"}}>
          <option value="">{t.noGallery}</option>
          {ALAS.map(a=><option key={a.id} value={a.id}>{t.alas[a.id]}</option>)}
        </select>
      </div>
      <div style={{ gridColumn:"1/-1" }}>{inp(t.fields.imgUrl,"imageUrl")}</div>
      <div style={{ gridColumn:"1/-1" }}>{inp(t.fields.extUrl,"externalUrl")}</div>
      <div style={{ gridColumn:"1/-1" }}>{inp(t.fields.desc,"description",4)}</div>
      <div style={{ gridColumn:"1/-1" }}>
        <button onClick={()=>{ if(!f.title.trim()) return alert(t.titleReq); onAdd({...f,id:`m_${Date.now()}`,source:"manual"}); setF(EMPTY); }} style={{ width:"100%",background:"#0a0a0a",border:"none",borderRadius:2,color:"#fff",padding:"13px 0",cursor:"pointer",fontSize:11,fontFamily:"Verdana,sans-serif",letterSpacing:1,textTransform:"uppercase" }}>{t.addBtn}</button>
      </div>
    </div>
  );
}

// ─── Curadoria ────────────────────────────────────────────────────────────────
function CuradoriaTab({ col, onClickAla, t, lang }) {
  const count=id=>col.filter(a=>a.alaId===id).length;
  return (
    <div>
      <h2 style={{ margin:"0 0 4px",fontSize:20,fontWeight:700,fontFamily:"Verdana,sans-serif",color:"#0a0a0a" }}>{t.curationTitle}</h2>
      <p className="justificado" style={{ margin:"0 0 22px",fontSize:12,color:"#aaa",fontFamily:"Verdana,sans-serif",lineHeight:1.6 }}>{t.curationSub}</p>
      <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(min(100%, 280px), 1fr))",gap:8 }}>
        {ALAS.map(ala=>{
          const c=count(ala.id);
          return (
            <button key={ala.id} onClick={()=>onClickAla(ala)}
              style={{ display:"flex",alignItems:"center",gap:10,padding:"11px 14px",background:`linear-gradient(90deg, ${ala.color}18 0%, transparent 100%)`,border:`1px solid ${ala.color}33`,borderLeft:`3px solid ${ala.color}`,borderRadius:3,cursor:"pointer",textAlign:"left",transition:"all .18s" }}
              onMouseEnter={e=>{ e.currentTarget.style.background=`linear-gradient(90deg, ${ala.color}35 0%, transparent 100%)`; e.currentTarget.style.borderColor=`${ala.color}66`; }}
              onMouseLeave={e=>{ e.currentTarget.style.background=`linear-gradient(90deg, ${ala.color}18 0%, transparent 100%)`; e.currentTarget.style.borderColor=`${ala.color}33`; }}>
              <div style={{ flex:1,minWidth:0 }}>
                <p style={{ margin:0,fontSize:12,fontFamily:"Verdana,sans-serif",fontWeight:600,color:"#0a0a0a",lineHeight:"1" }}>{t.alas[ala.id]}</p>
                <p style={{ margin:"3px 0 0",fontSize:10.5,color:"#aaa",fontFamily:"'Cormorant Garamond',serif",fontStyle:"italic",overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis" }}>{ala.desc[lang] || ala.desc.en || ""}</p>
              </div>
              {c>0&&<span style={{ fontSize:9.5,color:ala.color,background:`${ala.color}18`,border:`1px solid ${ala.color}33`,borderRadius:10,padding:"1px 6px",fontFamily:"Verdana,sans-serif",flexShrink:0 }}>{c}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [lang,setLang]     = useState(loadLang);
  const t = T[lang] || T.en;

  const [tab,setTab]       = useState(()=>naExposicao()?"curadoria":naHistoria()?"historias":noGuiado()?"guiado":"buscar"); // link /exposicao/<slug> abre a sala
  const [col,setCol]       = useState([]);
  const [results,setRes]   = useState([]);
  const [query,setQuery]   = useState("");
  const [activeAla,setAla] = useState(null);
  const [fromYear,setFrom] = useState("");
  const [toYear,setTo]     = useState("");
  const [phase,setPhase]   = useState("idle");
  const [errMsg,setErr]    = useState("");
  const [filter,setFilt]   = useState("");
  const [filterAla,setFA]  = useState("");
  const [hasMore,setHasMore] = useState(false);
  const [lastTerm,setLastTerm] = useState("");
  const [mode,setMode]     = useState("idle"); // "ala" (rotação estável) | "search" (busca por texto)
  const [galPage,setGalPage] = useState(0);
  const [galTotal,setGalTotal] = useState(0);
  const [buscaTotal,setBuscaTotal] = useState(0); // total real da busca por texto
  const [zoomIdx,setZoomIdx] = useState(-1); // obra aberta no visor ampliado (-1 = fechado)
  const [loadingMore,setLoadingMore] = useState(false);

  useEffect(()=>{ setCol(loadCol()); },[]);
  // Voltar/avançar do navegador até o endereço de uma exposição reabre a aba Exposições
  useEffect(()=>{
    const f=()=>{ if(naExposicao()) setTab("curadoria"); else if(naHistoria()) setTab("historias"); else if(noGuiado()) setTab("guiado"); };
    window.addEventListener("popstate",f);
    return ()=>window.removeEventListener("popstate",f);
  },[]);
  useEffect(()=>{ try { document.documentElement.lang = LANG_HTML[lang] || lang; } catch {} },[lang]);

  // Abas no celular: se não cabem (francês, alemão…), deslizam de lado e a borda direita
  // esmaece até o fim, para indicar que há mais.
  const abasRef = useRef(null);
  const [abasCortadas, setAbasCortadas] = useState(false);
  const medirAbas = useCallback(() => {
    const el = abasRef.current; if (!el) return;
    setAbasCortadas(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);
  useEffect(() => {
    medirAbas();
    window.addEventListener("resize", medirAbas);
    return () => window.removeEventListener("resize", medirAbas);
  }, [lang, col.length, medirAbas]);

  // Ping de visita — conta 1×/dia por navegador, sem guardar IP (lado do servidor).
  // Envia de onde a pessoa veio, a etiqueta utm_source do link, a página de entrada
  // e o sinal de navegador automatizado; o servidor só guarda a classificação.
  useEffect(()=>{
    let qs = "";
    try {
      const u = new URLSearchParams(window.location.search);
      qs = "?" + new URLSearchParams({
        r: (document.referrer || "").slice(0, 300),
        u: u.get("utm_source") || "",
        p: window.location.pathname,
        w: navigator.webdriver ? "1" : "0",
      }).toString();
    } catch {}
    fetch("/api/visita" + qs).catch(()=>{});
  },[]);

  const add    = useCallback(art=>setCol(p=>{if(p.find(a=>a.id===art.id))return p;const n=[art,...p];saveCol(n);return n;}),[]);
  const remove = useCallback(id=>setCol(p=>{const n=p.filter(a=>a.id!==id);saveCol(n);return n;}),[]);

  // Abre uma ala no início da sua sequência curada (igual para todos).
  // Clicar de novo na mesma ala volta ao começo.
  // page/zoom: usados quando o site abre por um endereço de sala (/retratos/sala/12)
  // ou de obra (/obra/<id>) — a ala abre direto naquela sala, com a obra ampliada.
  async function clickAla(ala, page = 0, zoom = -1) {
    if (phase==="searching") return;
    setAla(ala);setRes([]);setErr("");setPhase("searching");setTab("buscar");setHasMore(false);
    setMode("ala");setGalPage(page);setGalTotal(0);setZoomIdx(-1);setQuery("");
    try {
      const { results: arts, hasMore: more, total } = await fetchGaleria(ala.id, page);
      setRes(arts);setHasMore(more);setGalTotal(total);setPhase("done");
      if (zoom >= 0 && zoom < arts.length) setZoomIdx(zoom);
    } catch(e){setErr(e.message);setPhase("error");}
  }

  // Endereços próprios: /obra/<id> e /<ala>/sala/<n> abrem a ala no lugar certo
  useEffect(()=>{
    const p = window.location.pathname;
    let m = p.match(/^\/obra\/([^/?#]+)/);
    if (m) {
      fetch(`/api/obra/${m[1]}/lugar`).then(r=>r.ok?r.json():null).then(d=>{
        if (!d || d.page==null) return;
        const ala = ALAS.find(a=>a.id===d.ala);
        if (ala) clickAla(ala, d.page, d.pos);
      }).catch(()=>{});
      return;
    }
    m = p.match(/^\/([a-z_]+)\/sala\/(\d+)\/?$/);
    if (m) {
      const ala = ALAS.find(a=>a.id===m[1]);
      if (!ala) return;
      fetch(`/api/galeria/${m[1]}/sala/${m[2]}`).then(r=>r.ok?r.json():null).then(d=>{
        if (d) clickAla(ala, d.page);
      }).catch(()=>{});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  // "Mostrar mais": acrescenta os próximos 18 da sequência, sem tirar os que já estão na tela.
  // Devolve a lista nova (o visor ampliado usa isso para seguir adiante).
  async function loadMore() {
    if (!hasMore || loadingMore) return null;
    if (mode==="search") {
      setLoadingMore(true);
      try {
        const { results: arts, hasMore: more, total } =
          await searchArt(lastTerm, activeAla, fromYear, toYear, lang, PAGE, results.length);
        const vistos = new Set(results.map(a=>a.id));
        const nova = [...results, ...arts.filter(a=>!vistos.has(a.id))];
        setRes(nova); setHasMore(more && arts.length > 0); setBuscaTotal(total);
        return nova;
      } catch(e){ setErr(e.message); return null; }
      finally { setLoadingMore(false); }
    }
    if (!activeAla || mode!=="ala") return null;
    setLoadingMore(true);
    try {
      const np = galPage + 1;
      const { results: arts, hasMore: more, total } = await fetchGaleria(activeAla.id, np);
      const vistos = new Set(results.map(a=>a.id));
      const nova = [...results, ...arts.filter(a=>!vistos.has(a.id))];
      setRes(nova);
      setGalPage(np); setHasMore(more); setGalTotal(total);
      return nova;
    } catch(e){ setErr(e.message); return null; }
    finally { setLoadingMore(false); }
  }

  // Obra aberta no visor = endereço próprio (/obra/<id>), o mesmo que o Google indexa.
  // Abrir empurra o endereço no histórico; as setas só trocam o endereço; fechar volta.
  // O "voltar" do navegador (ou do celular) fecha a obra e devolve à sala.
  const zoomHist = useRef({ aberto:false, empurrado:false, voltar:"/" });
  useEffect(()=>{
    const h = zoomHist.current;
    const art = zoomIdx>=0 ? results[zoomIdx] : null;
    try {
      const atual = window.location.pathname + window.location.search;
      if (art) {
        const url = urlObra(art.id, lang);
        if (!h.aberto) {
          h.aberto = true;
          if (window.location.pathname.startsWith("/obra/")) {   // o site abriu por esse endereço
            h.empurrado = false; h.voltar = "/";
            if (atual !== url) window.history.replaceState({ obra:art.id }, "", url);
          } else {
            h.empurrado = true; h.voltar = atual;
            window.history.pushState({ obra:art.id }, "", url);
          }
        } else if (atual !== url) window.history.replaceState({ obra:art.id }, "", url);
      } else if (h.aberto) {
        h.aberto = false;
        if (h.empurrado && window.history.state && window.history.state.obra) window.history.back();
        else window.history.replaceState(null, "", h.voltar || "/");
        h.empurrado = false;
      }
    } catch {}
  },[zoomIdx, results, lang]);
  useEffect(()=>{
    const f=()=>{
      const h = zoomHist.current;
      if (h.aberto && !window.location.pathname.startsWith("/obra/")) { h.aberto=false; h.empurrado=false; setZoomIdx(-1); }
    };
    window.addEventListener("popstate",f);
    return ()=>window.removeEventListener("popstate",f);
  },[]);

  // Setas do visor ampliado: seguem a mesma sequência da grade; na última obra
  // carregada, busca o próximo bloco de 18 e continua.
  const zoomPrev = useCallback(() => setZoomIdx(i => Math.max(0, i - 1)), []);
  async function zoomNext() {
    if (zoomIdx < results.length - 1) { setZoomIdx(zoomIdx + 1); return; }
    const nova = await loadMore();
    if (nova && nova.length > zoomIdx + 1) setZoomIdx(zoomIdx + 1);
  }

  async function doSearch() {
    if (!query.trim()||phase==="searching") return;
    setRes([]);setErr("");setPhase("searching");setHasMore(false);setZoomIdx(-1);
    setMode("search");clearSeen();setLastTerm(query);
    try {
      const { results: arts, hasMore: more, total } = await searchArt(query, activeAla, fromYear, toYear, lang);
      setRes(arts);setHasMore(more);setBuscaTotal(total);setPhase("done");
    } catch(e){setErr(e.message);setPhase("error");}
  }

  function navigate(term,alaId) {
    // "Mais nesta galeria" (sem termo) → entra na rotação estável da ala
    if (!term && alaId) {
      const ala = ALAS.find(a=>a.id===alaId);
      if (ala) {
        setZoomIdx(-1); clickAla(ala);
        return;
      }
    }
    const ala=alaId?ALAS.find(a=>a.id===alaId):activeAla;
    if(alaId)setAla(ALAS.find(a=>a.id===alaId)||null);
    if(term)setQuery(term);
    setTab("buscar");setRes([]);setPhase("idle");setHasMore(false);setZoomIdx(-1);
    setMode("search");clearSeen();
    const term2 = term||query;
    setLastTerm(term2);
    setTimeout(async()=>{
      setPhase("searching");
      try{const { results: arts, hasMore: more, total }=await searchArt(term2,ala,fromYear,toYear,lang);setRes(arts);setHasMore(more);setBuscaTotal(total);setPhase("done");}
      catch(e){setErr(e.message);setPhase("error");}
    },50);
  }

  const busy=phase==="searching";
  const ids=new Set(col.map(a=>a.id));
  const filtered=col.filter(a=>{
    const txt=!filter||[a.title,a.artist,a.style,a.origin,a.museum].some(v=>v?.toLowerCase().includes(filter.toLowerCase()));
    const ala=!filterAla||a.alaId===filterAla;
    return txt&&ala;
  });

  const TABS=[
    {id:"buscar",   label:t.tabs[0]},
    {id:"curadoria",label:t.tabs[2]},
    {id:"historias",label:t.historias},
    {id:"guiado",   label:t.guiado},
    {id:"acervo",   label:`${t.tabs[1]}${col.length?` (${col.length})`:""}`},
    {id:"manual",   label:t.tabs[3]},
  ];

  return (
    <div className="germ-app" style={{ minHeight:"100vh",color:"#0a0a0a",fontFamily:"'Cormorant Garamond',Georgia,serif" }}>
      <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600&display=swap" rel="stylesheet"/>
      <style>{`*{box-sizing:border-box}@keyframes spin{to{transform:rotate(360deg)}}.lang-switcher{display:flex;align-items:center;gap:6px}@media(max-width:600px){.germ-header{padding:14px 16px 0!important}.germ-app main{padding:22px 16px!important}.germ-logo-topo{transform:scale(.6);transform-origin:left top;height:44px;margin-right:-38%}.germ-ambient{padding:5px 16px!important}.germ-topo{margin-bottom:10px!important}.lang-switcher{gap:2px}.germ-abas{overflow-x:auto;scrollbar-width:none}.germ-abas::-webkit-scrollbar{display:none}.ala-btn span{line-height:1.3!important}.germ-abas button{white-space:nowrap;padding:9px 11px 9px 0!important;margin-right:0!important;flex-shrink:0;font-size:9.5px!important;letter-spacing:.5px!important}}`}</style>

      <AmbientBar lang={lang}/>

      <header className="germ-header" style={{ borderBottom:"1px solid #e8e4dc",padding:"18px 36px 0" }}>
        <div style={{ maxWidth:1300,margin:"0 auto" }}>
          <div className="germ-topo" style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-end",marginBottom:16,gap:12 }}>
            <div className="germ-logo-topo" onClick={()=>window.location.assign("/")} style={{ cursor:"pointer" }} title={t.recarregar}><Logo/></div>
            <div style={{ display:"flex",flexDirection:"column",alignItems:"flex-end",gap:6 }}>
              <LangSwitcher lang={lang} setLang={setLang}/>
            </div>
          </div>
          <nav className="germ-abas" ref={abasRef} onScroll={medirAbas}
            style={{ display:"flex", ...(abasCortadas ? { WebkitMaskImage:"linear-gradient(to right, #000 82%, transparent)", maskImage:"linear-gradient(to right, #000 82%, transparent)" } : {}) }}>
            {TABS.map(tb=>(
              <button key={tb.id} onClick={()=>setTab(tb.id)} style={{ background:"none",border:"none",borderBottom:tab===tb.id?"2px solid #0a0a0a":"2px solid transparent",color:tab===tb.id?"#0a0a0a":"#aaa",padding:"9px 20px 9px 0",marginRight:4,cursor:"pointer",fontSize:10.5,fontFamily:"Verdana,sans-serif",letterSpacing:1,textTransform:"uppercase",transition:"color .18s" }}>{tb.label}</button>
            ))}
          </nav>
        </div>
      </header>

      <main style={{ maxWidth:1300,margin:"0 auto",padding:"30px 36px" }}>

        {/* BUSCAR */}
        {tab==="buscar"&&(
          <div>
            <div style={{ display:"flex",alignItems:"center",borderBottom:`2px solid ${activeAla?activeAla.color:"#0a0a0a"}`,marginBottom:18,paddingBottom:2,transition:"border-color .3s" }}>
              <input
                placeholder={activeAla?t.searchRefine(t.alas[activeAla.id]):t.searchDirect}
                value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doSearch()}
                style={{ flex:1,background:"transparent",border:"none",color:"#0a0a0a",padding:"11px 0",fontSize:17,outline:"none",fontFamily:"'Cormorant Garamond',serif",fontStyle:"italic" }}
              />
              {query.trim()&&(
                <button onClick={doSearch} disabled={busy}
                  style={{ background:"none",border:"none",cursor:busy?"default":"pointer",fontSize:10.5,fontFamily:"Verdana,sans-serif",letterSpacing:2,color:busy?"#ccc":"#0a0a0a",paddingLeft:16,whiteSpace:"nowrap" }}>
                  {busy?<span style={{ display:"inline-block",animation:"spin 1s linear infinite" }}>⟳</span>:`${t.buscarBtn} →`}
                </button>
              )}
            </div>

            <div className="alas-grid" style={{ display:"grid",gap:6,marginBottom:22 }}>
              {ALAS.map(ala=>(
                <AlaBtn key={ala.id} name={t.alas[ala.id]} ala={ala} active={activeAla?.id===ala.id} onClick={()=>clickAla(ala)}/>
              ))}
            </div>

            {phase==="searching"&&<div style={{ display:"flex",alignItems:"center",gap:8,marginBottom:14 }}><div style={{ width:6,height:6,borderRadius:"50%",background:"#ccc",animation:"spin 1s linear infinite" }}/><span style={{ fontSize:10.5,color:"#aaa",fontFamily:"Verdana,sans-serif" }}>{t.searching(activeAla?t.alas[activeAla.id]:null)}</span></div>}
            {phase==="done"&&results.length>0&&<p style={{ fontSize:10.5,color:"#aaa",fontFamily:"Verdana,sans-serif",marginBottom:14 }}>{t.found(mode==="ala"?galTotal:mode==="search"?buscaTotal:results.length)}</p>}
            {phase==="error"&&<p style={{ fontSize:10.5,color:"#b22222",fontFamily:"Verdana,sans-serif",marginBottom:14 }}>{t.erro}: {errMsg}</p>}

            {results.length>0&&(
              <div className="artworks-grid" style={{ display:"grid",gap:18 }}>
                {results.map((a,i)=><Card key={a.id} art={a} lang={lang} onAdd={add} inCollection={ids.has(a.id)} onNavigate={navigate} onZoom={()=>setZoomIdx(i)} t={t}/>)}
              </div>
            )}

            {(mode==="ala"||mode==="search")&&phase==="done"&&hasMore&&(
              <div style={{ display:"flex",justifyContent:"center",margin:"30px 0 8px" }}>
                <button onClick={loadMore} disabled={loadingMore}
                  style={{ background:"#fff",border:`1px solid ${activeAla?.color||"#0a0a0a"}`,borderRadius:2,
                    color:"#0a0a0a",padding:"12px 30px",cursor:loadingMore?"default":"pointer",
                    fontSize:10.5,fontFamily:"Verdana,sans-serif",letterSpacing:1.5,textTransform:"uppercase",
                    transition:"all .18s",minWidth:240 }}
                  onMouseEnter={e=>{ if(!loadingMore){ e.currentTarget.style.background=activeAla?.color||"#0a0a0a"; e.currentTarget.style.color="#fff"; } }}
                  onMouseLeave={e=>{ e.currentTarget.style.background="#fff"; e.currentTarget.style.color="#0a0a0a"; }}>
                  {loadingMore
                    ? <span style={{ display:"inline-block",animation:"spin 1s linear infinite" }}>⟳</span>
                    : t.showMore(results.length, mode==="ala"?galTotal:buscaTotal)}
                </button>
              </div>
            )}

            {zoomIdx>=0&&results[zoomIdx]&&(
              <ZoomViewer art={results[zoomIdx]} lang={lang}
                onClose={()=>setZoomIdx(-1)}
                onPrev={zoomIdx>0?zoomPrev:null}
                onNext={(zoomIdx<results.length-1||(mode==="ala"&&hasMore))?zoomNext:null}
                pos={zoomIdx+1} total={mode==="ala"?galTotal:mode==="search"?buscaTotal:results.length}
                neighbors={[results[zoomIdx+1],results[zoomIdx-1]]}/>
            )}

                        {phase==="idle"&&results.length===0&&(
              <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",
                            gap:20,flexWrap:"wrap",paddingTop:18,borderTop:"1px solid #f0ece4" }}>
                <p style={{ margin:0,fontSize:9,color:"#ccc",fontFamily:"Verdana,sans-serif",
                            letterSpacing:1,textTransform:"uppercase" }}>{t.select}</p>
                <Atendente lang={lang}/>
              </div>
            )}
            {phase==="idle"&&results.length===0&&<MenuRodape lang={lang}/>}
          </div>
        )}

        {/* ACERVO */}
        {tab==="acervo"&&(
          <div>
            {col.length>0&&(
              <div style={{ display:"flex",gap:10,marginBottom:18,flexWrap:"wrap",alignItems:"center" }}>
                <input placeholder={t.filter} value={filter} onChange={e=>setFilt(e.target.value)}
                  style={{ flex:1,minWidth:180,background:"#fff",border:"1px solid #e0dbd0",borderRadius:2,color:"#0a0a0a",padding:"9px 12px",fontSize:13,outline:"none",fontFamily:"'Cormorant Garamond',serif",fontStyle:"italic" }}/>
                <select value={filterAla} onChange={e=>setFA(e.target.value)}
                  style={{ background:"#fff",border:"1px solid #e0dbd0",borderRadius:2,color:filterAla?"#0a0a0a":"#aaa",padding:"9px 12px",fontSize:11,outline:"none",cursor:"pointer",fontFamily:"Verdana,sans-serif" }}>
                  <option value="">{t.allGalleries}</option>
                  {ALAS.map(a=><option key={a.id} value={a.id}>{t.alas[a.id]}</option>)}
                </select>
                {(filter||filterAla)&&<button onClick={()=>{setFilt("");setFA("");}} style={{ background:"none",border:"none",color:"#ccc",cursor:"pointer",fontSize:16 }}>✕</button>}
              </div>
            )}
            {filtered.length===0
              ?<div style={{ textAlign:"center",padding:"80px 0" }}>
                  <div style={{ opacity:.06,marginBottom:16,display:"inline-block" }}><Logo/></div>
                  <p style={{ fontSize:11,color:"#ccc",fontFamily:"Verdana,sans-serif" }}>{col.length===0?t.empty:"—"}</p>
                  {col.length===0&&<button onClick={()=>setTab("buscar")} style={{ marginTop:14,background:"#0a0a0a",border:"none",borderRadius:2,color:"#fff",padding:"10px 24px",cursor:"pointer",fontSize:10,fontFamily:"Verdana,sans-serif",letterSpacing:1 }}>{t.browse}</button>}
                </div>
              :<>
                  <p style={{ fontSize:10,color:"#bbb",fontFamily:"Verdana,sans-serif",marginBottom:16 }}>{t.artworks(filtered.length)}</p>
                  <div className="artworks-grid" style={{ display:"grid",gap:18 }}>
                    {filtered.map(a=><Card key={a.id} art={a} lang={lang} onRemove={remove} onNavigate={navigate} t={t}/>)}
                  </div>
                </>
            }
          </div>
        )}

        {/* CURADORIA */}
        {tab==="curadoria"&&<Exposicoes lang={lang}/>}
        {/* HISTÓRIAS DO ACERVO */}
        {tab==="historias"&&<Historias lang={lang} Visor={ZoomViewer} titulo={t.historias} onSeguir={o=>{ partirDe(o); window.history.pushState(null,"","/guiado"); setTab("guiado"); window.scrollTo(0,0); }}/>}
        {/* ACERVO GUIADO */}
        {tab==="guiado"&&<Guiado lang={lang} Visor={ZoomViewer} titulo={t.guiado} onAdd={add} noAcervo={id=>ids.has(id)} rotulos={t}/>}
        {/* MANUAL */}
        {tab==="manual"&&(
          <div style={{ maxWidth:680 }}>
            <h2 style={{ margin:"0 0 4px",fontSize:20,fontWeight:700,fontFamily:"Verdana,sans-serif" }}>{t.addTitle}</h2>
            <p style={{ margin:"0 0 24px",fontSize:11,color:"#bbb",fontFamily:"Verdana,sans-serif" }}>{t.addSub}</p>
            <ManualForm onAdd={art=>{add(art);setTab("acervo");}} t={t}/>
          </div>
        )}
      </main>

      <footer className="germ-footer" style={{ borderTop:"1px solid #ece9e2",padding:"16px 36px",display:"flex",justifyContent:"space-between",alignItems:"baseline",flexWrap:"wrap",gap:"10px 24px" }}>
        <div style={{ display:"flex",alignItems:"baseline",flexWrap:"wrap",gap:"8px 22px" }}>
          <div onClick={()=>window.scrollTo({top:0,behavior:"smooth"})} style={{ cursor:"pointer" }} title={t.topo}><Logo small/></div>
          <AcervoRodape lang={lang}/>
        </div>
        <p className="germ-footer-tag" style={{ margin:0,fontSize:9,color:"#ccc",fontFamily:"Verdana,sans-serif",letterSpacing:2 }}>{t.footer}</p>
      </footer>
    </div>
  );
}
