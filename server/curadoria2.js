// server/curadoria2.js — CURADORIA 2: importação limpa, com a imagem à vista
// ─────────────────────────────────────────────────────────────────────────────
// Estrutura nova e separada da /curadoria antiga:
//   • tabela própria (curadoria2) — nada entra na tabela artworks até você aprovar;
//   • sem agente de IA: a classificação por ala é sua, obra a obra;
//   • cada obra chega com resolução, licença, crédito do fotógrafo e semáforo de
//     direitos já calculados, e a imagem em alta é aberta na hora para conferir.
//
// Fontes (lista FONTES): Museu Paulista da USP direto no Commons (fotos oficiais
// da parceria GLAM) e, via Wikidata, Museu Paulista, Pinacoteca de São Paulo,
// Museu Nacional de Belas Artes e Museu Imperial. Os museus não têm API própria;
// o Wikidata é o catálogo, o Commons guarda as reproduções.
//
// Aprovar  → grava a obra em artworks, publicada na ala escolhida (aparece no site).
// Descartar → fica só aqui, marcada; não toca no site.
// Desfazer → volta para pendente; se já estava no site, a obra é arquivada lá.
//
// Semáforo de direitos (regra do site, Lei 9.610/98, art. 41):
//   verde    → autor morto há mais de 70 anos (contados de 1º de janeiro do ano
//              seguinte), ou obra anterior a 1875 sem autor de morte conhecida;
//   amarelo  → sem dados suficientes — confira antes de aprovar;
//   vermelho → autor ainda protegido.
//
// Rotas:
//   GET  /curadoria2                   página
//   GET  /api/curadoria2/status        progresso da importação + contagens
//   GET  /api/curadoria2/itens         lista (status, min, tri, offset)
//   POST /api/curadoria2/importar      { fonte, minimo }          (senha)
//   POST /api/curadoria2/decidir       { ids, acao, ala }         (senha)
//
// A senha é a mesma das fichas (FICHAS_SENHA / NOTICIAS_SENHA), no cabeçalho x-senha.
// ─────────────────────────────────────────────────────────────────────────────

const UA = "GermanusArt/1.0 (https://germanus.art; contato@germanus.art)";
const SPARQL = "https://query.wikidata.org/sparql";
const COMMONS = "https://commons.wikimedia.org/w/api.php";
const POR_PAGINA = 100;
const LARGURA_TELA = 1280;   // imagem usada no site
const LARGURA_HD = 2500;     // imagem para o zoom

const ALAS = [
  ["retratos", "Retratos"], ["pessoas_reais", "Pessoas Conhecidas"], ["historico", "História"],
  ["perspectiva", "Perspectiva"], ["objetos", "Objetos"], ["lugares", "Lugares Conhecidos"],
  ["natureza", "Natureza"], ["familiar", "Ambiente Familiar"], ["nudes", "Nu Feminino"],
  ["esoterico", "Esotérico"], ["sacro", "Sacro"], ["arquitetura", "Arquitetura"],
  ["povo", "Pessoas do Povo"], ["luz_sol", "Luz do Sol"], ["cores", "Cores"],
  ["cidades", "Emoção"], ["fase", "Psiquê"], ["femininas", "Artistas Femininas"],
];
const ALAS_VALIDAS = new Set(ALAS.map(a => a[0]));

// Fontes. Para acrescentar outro museu brasileiro, basta uma entrada nova aqui.
//   tipo "commons"  → busca direta nos arquivos do Commons (fotos oficiais de uma
//                     parceria GLAM); não depende de a obra estar no Wikidata.
//   tipo "wikidata" → pinturas da coleção no Wikidata (campo P18 → Commons).
// Nos rótulos, só valem instituições no Brasil (evita o "Museo Nacional de
// Bellas Artes" argentino, por exemplo).
const FONTES = {
  museu_paulista_commons: {
    tipo: "commons",
    nome: "Museu Paulista — fotos oficiais (Commons)",
    museu: "Museu Paulista da USP (Museu do Ipiranga), São Paulo, Brasil",
    credito: "Acervo Museu Paulista da USP",
    prefixo: "mpc_",
    // a parceria GLAM nomeia os arquivos com "Acervo do Museu Paulista da USP";
    // "Obra que integra" separa obras de "Objeto que integra" (objetos)
    buscas: [
      '"Acervo do Museu Paulista da USP" "oil on canvas" filetype:bitmap',
      '"Acervo do Museu Paulista da USP" "óleo sobre tela" filetype:bitmap',
      '"Acervo do Museu Paulista da USP" "Obra que integra" painting filetype:bitmap',
      '"Acervo do Museu Paulista da USP" "Obra que integra" pintura filetype:bitmap',
    ],
    limite: 3000,
    fotoOficial: /museu paulista|h[ée]lio nobre|jos[ée] rosael/i,
  },
  museu_paulista: {
    tipo: "wikidata",
    nome: "Museu Paulista (Wikidata)",
    museu: "Museu Paulista da USP (Museu do Ipiranga), São Paulo, Brasil",
    credito: "Acervo Museu Paulista da USP",
    prefixo: "mp_",
    qids: ["Q371803"],
    rotulos: ["Museu Paulista", "Museu do Ipiranga", "Museu Paulista da USP",
              "Museu Paulista da Universidade de São Paulo"],
    fotoOficial: /museu paulista|h[ée]lio nobre|jos[ée] rosael/i,
  },
  pinacoteca: {
    tipo: "wikidata",
    nome: "Pinacoteca de São Paulo (Wikidata)",
    museu: "Pinacoteca de São Paulo, São Paulo, Brasil",
    credito: "Acervo Pinacoteca de São Paulo",
    prefixo: "pin_",
    qids: [],
    rotulos: ["Pinacoteca do Estado de São Paulo", "Pinacoteca de São Paulo"],
    fotoOficial: /pinacoteca|google art project/i,
  },
  mnba: {
    tipo: "wikidata",
    nome: "Museu Nacional de Belas Artes, Rio (Wikidata)",
    museu: "Museu Nacional de Belas Artes, Rio de Janeiro, Brasil",
    credito: "Acervo Museu Nacional de Belas Artes/Ibram",
    prefixo: "mnba_",
    qids: [],
    rotulos: ["Museu Nacional de Belas Artes"],
    fotoOficial: /belas artes|mnba|ibram|google art project/i,
  },
  museu_imperial: {
    tipo: "wikidata",
    nome: "Museu Imperial, Petrópolis (Wikidata)",
    museu: "Museu Imperial, Petrópolis, Brasil",
    credito: "Acervo Museu Imperial/Ibram",
    prefixo: "mi_",
    qids: [],
    rotulos: ["Museu Imperial"],
    fotoOficial: /museu imperial|ibram|google art project/i,
  },
  // Google Art Project: o Commons guarda, por museu, as reproduções em altíssima
  // resolução que o Google fez com os museus parceiros (categoria-raiz abaixo,
  // uma subcategoria por museu). Escolhe-se UM museu por vez, como na Europeana.
  // Só entram pinturas: confirmadas pelo Wikidata (obra com P18 = o arquivo e
  // P31 = pintura) ou, quando o arquivo não está ligado ao Wikidata, pelas
  // categorias do Commons (pintura sim; gravura, desenho, foto, aquarela não).
  google_art_project: {
    tipo: "gap",
    nome: "Google Art Project — por museu (Commons)",
    credito: "reprodução: Google Art Project",
    prefixo: "gap_",
    raiz: "Google Art Project works by collection",
    limite: 6000,
    fotoOficial: /google art project/i,
  },
};

let job = { rodando: false, fonte: null, etapa: "", achadas: 0, gravadas: 0,
            abaixo: 0, sem_imagem: 0, nao_pintura: 0, erro: null, inicio: null, fim: null };

const pausa = ms => new Promise(r => setTimeout(r, ms));
const agora = () => Math.floor(Date.now() / 1000);

function limpar(s) {
  return String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function ano(valor) {
  const m = String(valor || "").match(/^(-?\d{1,4})/);
  return m ? parseInt(m[1], 10) : null;
}

// Medidas: cada ficha do Wikidata usa uma unidade (cm, mm, polegada). As consultas pedem
// o valor já convertido para METROS (psn:, valor normalizado) e aqui ele vira centímetros.
// Sem unidade que dê para converter, o campo fica vazio: melhor faltar que errar.
function medidaCm(altura, largura) {
  const cm = v => Math.round(Number(v) * 1000) / 10;
  const a = cm(altura), l = cm(largura);
  return altura && largura && a > 0 && l > 0 ? `${a} × ${l} cm` : "";
}

// ─── Wikidata ────────────────────────────────────────────────────────────────
function montarConsulta(f) {
  const valores = f.qids.map(q => "wd:" + q).join(" ");
  const rotulos = f.rotulos.map(r => `"${r}"@pt`).join(" ");
  return `
SELECT ?obra ?obraLabel ?autor ?autorLabel ?morte ?data ?img ?inv ?tecnicaLabel ?alt ?larg WHERE {
  ${valores ? `{ VALUES ?col { ${valores} } } UNION` : ""}
  { VALUES ?rc { ${rotulos} } ?col rdfs:label ?rc . ?col wdt:P17 wd:Q155 . }
  ?obra wdt:P195 ?col .
  ?obra wdt:P31/wdt:P279* wd:Q3305213 .
  ?obra wdt:P18 ?img .
  OPTIONAL { ?obra wdt:P170 ?autor . OPTIONAL { ?autor wdt:P570 ?morte } }
  OPTIONAL { ?obra wdt:P571 ?data }
  OPTIONAL { ?obra wdt:P217 ?inv }
  OPTIONAL { ?obra wdt:P186 ?tecnica }
  OPTIONAL { ?obra p:P2048 ?hAlt . ?hAlt a wikibase:BestRank ; psn:P2048/wikibase:quantityAmount ?alt }
  OPTIONAL { ?obra p:P2049 ?hLarg . ?hLarg a wikibase:BestRank ; psn:P2049/wikibase:quantityAmount ?larg }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "pt,pt-br,en". }
}`;
}

async function consultarWikidata(f) {
  const r = await fetch(SPARQL, {
    method: "POST",
    headers: { "User-Agent": UA, "Accept": "application/sparql-results+json",
               "Content-Type": "application/x-www-form-urlencoded" },
    body: "query=" + encodeURIComponent(montarConsulta(f)),
    signal: AbortSignal.timeout(90000),
  });
  if (!r.ok) throw new Error("Wikidata HTTP " + r.status);
  const d = await r.json();
  const linhas = d.results?.bindings || [];

  // Uma obra pode vir em várias linhas (vários autores, técnicas, imagens): agrupa.
  const obras = new Map();
  for (const l of linhas) {
    const qid = (l.obra?.value || "").split("/").pop();
    if (!qid) continue;
    let o = obras.get(qid);
    if (!o) {
      o = { qid, titulo: l.obraLabel?.value || "", autores: new Map(), data: l.data?.value || "",
            imgs: new Set(), inv: l.inv?.value || "", tecnicas: new Set(),
            alt: l.alt?.value || "", larg: l.larg?.value || "" };
      obras.set(qid, o);
    }
    if (l.autor?.value) {
      const aq = l.autor.value.split("/").pop();
      const prev = o.autores.get(aq) || { nome: l.autorLabel?.value || "", morte: null };
      const m = ano(l.morte?.value);
      if (m && (!prev.morte || m > prev.morte)) prev.morte = m;
      o.autores.set(aq, prev);
    }
    if (l.img?.value) o.imgs.add(l.img.value);
    if (l.tecnicaLabel?.value && !/^Q\d+$/.test(l.tecnicaLabel.value)) o.tecnicas.add(l.tecnicaLabel.value);
  }
  return [...obras.values()];
}

// ─── Commons: tamanho, licença, crédito ──────────────────────────────────────
function arquivoDe(urlImg) {
  // http://commons.wikimedia.org/wiki/Special:FilePath/Nome%20do%20arquivo.jpg
  const bruto = String(urlImg).split("/Special:FilePath/")[1] || "";
  try { return decodeURIComponent(bruto).replace(/_/g, " "); } catch { return bruto.replace(/_/g, " "); }
}

async function infoCommons(arquivos) {
  const out = new Map();
  for (let i = 0; i < arquivos.length; i += 40) {
    const lote = arquivos.slice(i, i + 40);
    const u = new URL(COMMONS);
    const p = { action: "query", format: "json", prop: "imageinfo",
                titles: lote.map(a => "File:" + a).join("|"),
                iiprop: "url|size|mime|extmetadata", iiurlwidth: String(LARGURA_TELA),
                iiextmetadatafilter: "LicenseShortName|LicenseUrl|Artist|Credit|Categories|UsageTerms" };
    for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v);
    let d;
    try {
      const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error("Commons HTTP " + r.status);
      d = await r.json();
    } catch (e) { job.erro = e.message; await pausa(2000); continue; }

    // o Commons devolve o título normalizado; mapeia de volta
    const volta = new Map();
    for (const n of d.query?.normalized || []) volta.set(n.to, n.from);
    for (const pg of Object.values(d.query?.pages || {})) {
      const ii = pg.imageinfo?.[0];
      if (!ii) continue;
      const titulo = volta.get(pg.title) || pg.title;
      const nome = titulo.replace(/^File:/, "").replace(/_/g, " ");
      const md = ii.extmetadata || {};
      out.set(nome, {
        largura: ii.width || 0, altura: ii.height || 0, mime: ii.mime || "",
        tela: ii.thumburl || ii.url, pagina: ii.descriptionurl || "",
        licenca: limpar(md.LicenseShortName?.value || md.UsageTerms?.value),
        licenca_url: limpar(md.LicenseUrl?.value),
        foto: limpar(md.Artist?.value), credito: limpar(md.Credit?.value),
        categorias: String(md.Categories?.value || ""),
      });
    }
    await pausa(500);
  }
  return out;
}

// ─── Direitos ────────────────────────────────────────────────────────────────
function semaforoDe(autores, anoObra) {
  const anoAtual = new Date().getFullYear();
  const anonimo = autores.length === 0 || autores.every(a => /an[oô]nim|desconhecid|anonymous|unknown/i.test(a.nome));
  if (autores.some(a => a.morte && anoAtual < a.morte + 71)) return "vermelho";
  if (autores.length && autores.every(a => a.morte && anoAtual >= a.morte + 71)) return "verde";
  if ((anonimo || autores.some(a => !a.morte)) && anoObra && anoObra < 1875) return "verde";
  return "amarelo";
}
function semaforo(o) { return semaforoDe([...o.autores.values()], ano(o.data)); }

// ─── Gravação comum ──────────────────────────────────────────────────────────
async function gravar(pool, chave, f, r, minimo) {
  if (Math.max(r.largura, r.altura) < minimo) job.abaixo++;
  const museu = r.museu || f.museu || "";
  // nas fontes de museu brasileiro o crédito-base já nomeia o acervo; no Google
  // Art Project o acervo muda a cada obra, então vem primeiro o museu que a guarda
  const credito = (f.tipo === "gap"
    ? [museu, f.credito, r.licenca || ""]
    : [f.credito, r.foto ? "foto: " + r.foto : "", r.licenca || ""]).filter(Boolean).join(" · ");
  const hd = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(r.arquivo.replace(/ /g, "_"))}?width=${LARGURA_HD}`;
  try {
    await pool.query(
      `INSERT INTO curadoria2
         (id,fonte,qid,titulo,autor,autor_morte,data_txt,ano,tecnica,dimensoes,inventario,
          arquivo,img_url,hd_url,commons_url,largura,altura,licenca,licenca_url,foto_autor,
          credito,foto_oficial,reproducao_2d,triagem,museu,criado_em)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
               $21,$22,$23,$24,$25,$26)
       ON CONFLICT (id) DO UPDATE SET
         titulo=EXCLUDED.titulo, autor=EXCLUDED.autor, autor_morte=EXCLUDED.autor_morte,
         data_txt=EXCLUDED.data_txt, ano=EXCLUDED.ano, tecnica=EXCLUDED.tecnica,
         dimensoes=EXCLUDED.dimensoes, inventario=EXCLUDED.inventario, arquivo=EXCLUDED.arquivo,
         img_url=EXCLUDED.img_url, hd_url=EXCLUDED.hd_url, commons_url=EXCLUDED.commons_url,
         largura=EXCLUDED.largura, altura=EXCLUDED.altura, licenca=EXCLUDED.licenca,
         licenca_url=EXCLUDED.licenca_url, foto_autor=EXCLUDED.foto_autor,
         credito=EXCLUDED.credito, foto_oficial=EXCLUDED.foto_oficial,
         reproducao_2d=EXCLUDED.reproducao_2d, triagem=EXCLUDED.triagem`,
      [f.prefixo + r.chaveObra, chave, r.qid || null, r.titulo || "(sem título)", r.autor || "Autor desconhecido",
       r.morte || null, r.anoObra ? String(r.anoObra) : "", r.anoObra || null, r.tecnica || "", r.dims || "",
       r.inv || "", r.arquivo, r.tela, hd, r.pagina, r.largura, r.altura, r.licenca, r.licenca_url, r.foto || "",
       credito, f.fotoOficial.test([r.foto, r.creditoCommons, r.arquivo].join(" ")),
       /digital representation of 2D work/i.test(r.categorias || ""), r.triagem, museu, agora()]);
    job.gravadas++;
  } catch (e) { job.erro = "SQL: " + e.message; }
}

// ─── Modo Wikidata ───────────────────────────────────────────────────────────
async function importarWikidata(pool, chave, f, minimo) {
  job.etapa = "consultando o Wikidata";
  const obras = await consultarWikidata(f);
  job.achadas = obras.length;
  job.etapa = "lendo tamanho e licença no Commons";
  const todos = new Set();
  for (const o of obras) for (const u of o.imgs) { const a = arquivoDe(u); if (a) todos.add(a); }
  const info = await infoCommons([...todos]);

  job.etapa = "gravando";
  for (const o of obras) {
    // se a obra tem mais de uma imagem, fica a maior
    let melhor = null, arquivo = null;
    for (const u of o.imgs) {
      const a = arquivoDe(u), i = info.get(a);
      if (!i || !i.tela || !/^image\//.test(i.mime)) continue;
      if (!melhor || Math.max(i.largura, i.altura) > Math.max(melhor.largura, melhor.altura)) { melhor = i; arquivo = a; }
    }
    if (!melhor) { job.sem_imagem++; continue; }
    const autores = [...o.autores.values()];
    await gravar(pool, chave, f, {
      chaveObra: o.qid, qid: o.qid, titulo: o.titulo,
      autor: autores.map(a => a.nome).filter(Boolean).join(", "),
      morte: autores.map(a => a.morte).filter(Boolean).sort().pop() || null,
      anoObra: ano(o.data), tecnica: [...o.tecnicas].join(", "),
      dims: medidaCm(o.alt, o.larg),
      inv: o.inv, arquivo, tela: melhor.tela, pagina: melhor.pagina, largura: melhor.largura, altura: melhor.altura,
      licenca: melhor.licenca, licenca_url: melhor.licenca_url, foto: melhor.foto, creditoCommons: melhor.credito,
      categorias: melhor.categorias, triagem: semaforo(o),
    }, minimo);
  }
}

// ─── Modo Commons (fotos oficiais de parceria GLAM) ─────────────────────────
// O campo "Artist" de uma obra no Commons traz o pintor, às vezes com as datas
// de vida, ex.: "Pedro Américo (1843–1905)".
function lerArtista(html) {
  const t = limpar(html);
  const vida = t.match(/\(\s*(?:c\.\s*|ca\.\s*)?\d{4}\s*[–—-]\s*(?:c\.\s*|ca\.\s*)?(\d{4})\s*\)/);
  let nome = t.split(/\s*\(|\s+Description|\s+Date of birth|\s+Born\b/)[0].trim();
  if (nome.length > 80) nome = nome.slice(0, 80).trim() + "…";
  return { nome: nome || "Autor desconhecido", morte: vida ? parseInt(vida[1], 10) : null };
}

async function mortesNoWikidata(nomes) {
  const out = new Map();
  const lista = [...new Set(nomes)].filter(n => n && !/desconhecid|unknown|an[oô]nim|…/i.test(n));
  for (let i = 0; i < lista.length; i += 40) {
    const lote = lista.slice(i, i + 40);
    const valores = lote.flatMap(n => { const e = n.replace(/\\/g, "").replace(/"/g, '\\"'); return [`"${e}"@pt`, `"${e}"@en`]; }).join(" ");
    const q = `SELECT ?nome (MAX(?m) AS ?morte) WHERE { VALUES ?nome { ${valores} } ?p rdfs:label ?nome ; wdt:P31 wd:Q5 ; wdt:P570 ?m . } GROUP BY ?nome`;
    try {
      const r = await fetch(SPARQL, {
        method: "POST",
        headers: { "User-Agent": UA, "Accept": "application/sparql-results+json",
                   "Content-Type": "application/x-www-form-urlencoded" },
        body: "query=" + encodeURIComponent(q), signal: AbortSignal.timeout(60000),
      });
      if (!r.ok) throw new Error("Wikidata HTTP " + r.status);
      const d = await r.json();
      for (const b of d.results?.bindings || []) {
        const m = ano(b.morte?.value);
        if (m && (!out.get(b.nome.value) || m > out.get(b.nome.value))) out.set(b.nome.value, m);
      }
    } catch (e) { job.erro = e.message; }
    await pausa(500);
  }
  return out;
}

async function buscarCommons(f) {
  const achados = new Map(); // pageid → página
  for (const busca of f.buscas) {
    let offset = 0;
    while (offset !== null && achados.size < f.limite) {
      const u = new URL(COMMONS);
      const p = { action: "query", format: "json", generator: "search", gsrsearch: busca,
                  gsrnamespace: "6", gsrlimit: "50", gsroffset: String(offset),
                  prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(LARGURA_TELA),
                  iiextmetadatafilter: "ObjectName|Artist|DateTimeOriginal|Credit|LicenseShortName|LicenseUrl|UsageTerms|Categories" };
      for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v);
      let d;
      try {
        const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error("Commons HTTP " + r.status);
        d = await r.json();
      } catch (e) { job.erro = e.message; break; }
      for (const pg of Object.values(d.query?.pages || {})) achados.set(pg.pageid, pg);
      job.achadas = achados.size;
      offset = d.continue?.gsroffset ?? null;
      await pausa(500);
    }
  }
  return [...achados.values()];
}

async function importarCommons(pool, chave, f, minimo) {
  job.etapa = "buscando no Commons";
  const paginas = await buscarCommons(f);

  // quando existe a versão recortada (sem moldura), fica só ela
  const nomes = new Set(paginas.map(p => (p.title || "").replace(/^File:/, "")));
  const recortadas = new Set([...nomes].filter(n => /\s*\(cropped\)/i.test(n)).map(n => n.replace(/\s*\(cropped\)/i, "")));

  const regs = [];
  for (const pg of paginas) {
    const ii = pg.imageinfo?.[0];
    const arquivo = (pg.title || "").replace(/^File:/, "");
    if (!ii || !/^image\//.test(ii.mime || "") || !(ii.thumburl || ii.url)) { job.sem_imagem++; continue; }
    if (recortadas.has(arquivo)) continue;
    const md = ii.extmetadata || {};
    const art = lerArtista(md.Artist?.value);
    const anoTxt = (limpar(md.DateTimeOriginal?.value).match(/1[5-9]\d\d/) || [])[0];
    const titulo = limpar(md.ObjectName?.value) ||
      arquivo.replace(/\.\w+$/, "").replace(/\s*\(cropped\)/i, "").replace(/,?\s*Acervo do Museu Paulista da USP.*$/i, "").trim();
    regs.push({
      chaveObra: String(pg.pageid), titulo, autor: art.nome, morte: art.morte,
      anoObra: anoTxt ? parseInt(anoTxt, 10) : null, arquivo,
      tela: ii.thumburl || ii.url, pagina: ii.descriptionurl || "", largura: ii.width || 0, altura: ii.height || 0,
      licenca: limpar(md.LicenseShortName?.value || md.UsageTerms?.value), licenca_url: limpar(md.LicenseUrl?.value),
      foto: "", creditoCommons: limpar(md.Credit?.value), categorias: String(md.Categories?.value || ""),
    });
  }

  job.etapa = "conferindo datas de morte dos autores no Wikidata";
  const mortes = await mortesNoWikidata(regs.filter(r => !r.morte).map(r => r.autor));
  job.etapa = "gravando";
  for (const r of regs) {
    if (!r.morte && mortes.has(r.autor)) r.morte = mortes.get(r.autor);
    r.triagem = semaforoDe([{ nome: r.autor, morte: r.morte }], r.anoObra);
    await gravar(pool, chave, f, r, minimo);
  }
}

// ─── Modo Google Art Project (uma coleção do Commons por vez) ────────────────
async function commonsGet(params) {
  const u = new URL(COMMONS);
  for (const [k, v] of Object.entries({ format: "json", ...params })) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error("Commons HTTP " + r.status);
  return r.json();
}

// Lista de museus (subcategorias da raiz), com o nº de arquivos de cada.
// Guardada por 24 h: a lista muda pouco e evita consultar o Commons a cada clique.
let cacheColecoes = { em: 0, lista: [] };
async function colecoesGap(f) {
  if (cacheColecoes.lista.length && agora() - cacheColecoes.em < 86400) return cacheColecoes.lista;
  const lista = [];
  let cont = null, guarda = 0;
  do {
    const d = await commonsGet({ action: "query", generator: "categorymembers",
      gcmtitle: "Category:" + f.raiz, gcmtype: "subcat", gcmlimit: "500",
      prop: "categoryinfo", ...(cont ? { gcmcontinue: cont } : {}) });
    for (const pg of Object.values(d.query?.pages || {})) {
      const cat = (pg.title || "").replace(/^Category:/, "");
      lista.push({ categoria: cat,
                   museu: cat.replace(/^Google Art Project works (in|at|from|by) /i, "").trim(),
                   arquivos: pg.categoryinfo?.files || 0, subcats: pg.categoryinfo?.subcats || 0 });
    }
    cont = d.continue?.gcmcontinue || null;
    await pausa(300);
  } while (cont && ++guarda < 20);
  lista.sort((a, b) => a.museu.localeCompare(b.museu));
  cacheColecoes = { em: agora(), lista };
  return lista;
}

// Arquivos de uma categoria (paginado), com tamanho, licença e metadados.
async function arquivosDaCategoria(categoria, limite, acumulado) {
  let cont = null, guarda = 0;
  while (acumulado.size < limite && guarda++ < 400) {
    let d;
    try {
      d = await commonsGet({ action: "query", generator: "categorymembers",
        gcmtitle: "Category:" + categoria, gcmtype: "file", gcmlimit: "50",
        ...(cont ? { gcmcontinue: cont } : {}),
        prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(LARGURA_TELA),
        iiextmetadatafilter: "ObjectName|Artist|DateTimeOriginal|Credit|LicenseShortName|LicenseUrl|UsageTerms|Categories|ImageDescription" });
    } catch (e) { job.erro = e.message; await pausa(3000); if (guarda > 3 && !cont) break; continue; }
    for (const pg of Object.values(d.query?.pages || {})) acumulado.set(pg.pageid, pg);
    job.achadas = acumulado.size;
    cont = d.continue?.gcmcontinue || null;
    if (!cont) break;
    await pausa(500);
  }
}

// Endereço do arquivo como o Wikidata o grava em P18: espaços viram %20 e o resto
// segue a codificação estrita de URI (parênteses e vírgulas também codificados).
function iriCommons(nome) {
  const cod = encodeURIComponent(nome.replace(/_/g, " "))
    .replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return "http://commons.wikimedia.org/wiki/Special:FilePath/" + cod;
}

// Para cada arquivo, a obra do Wikidata que o usa como imagem (P18), se houver.
async function obrasPorArquivo(arquivos) {
  const out = new Map();
  for (let i = 0; i < arquivos.length; i += 40) {
    const lote = arquivos.slice(i, i + 40);
    const valores = lote.map(a => `("${a.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}" <${iriCommons(a)}>)`).join(" ");
    const q = `
SELECT ?arq ?obra ?obraLabel ?autor ?autorLabel ?morte ?data ?inv ?tecnicaLabel ?alt ?larg ?colLabel ?pintura WHERE {
  VALUES (?arq ?img) { ${valores} }
  ?obra wdt:P18 ?img .
  BIND(EXISTS { ?obra wdt:P31/wdt:P279* wd:Q3305213 } AS ?pintura)
  OPTIONAL { ?obra wdt:P170 ?autor . OPTIONAL { ?autor wdt:P570 ?morte } }
  OPTIONAL { ?obra wdt:P571 ?data }
  OPTIONAL { ?obra wdt:P217 ?inv }
  OPTIONAL { ?obra wdt:P186 ?tecnica }
  OPTIONAL { ?obra p:P2048 ?hAlt . ?hAlt a wikibase:BestRank ; psn:P2048/wikibase:quantityAmount ?alt }
  OPTIONAL { ?obra p:P2049 ?hLarg . ?hLarg a wikibase:BestRank ; psn:P2049/wikibase:quantityAmount ?larg }
  OPTIONAL { ?obra wdt:P195 ?col }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "pt,pt-br,en,fr,es,it,de,nl". }
}`;
    try {
      const r = await fetch(SPARQL, {
        method: "POST",
        headers: { "User-Agent": UA, "Accept": "application/sparql-results+json",
                   "Content-Type": "application/x-www-form-urlencoded" },
        body: "query=" + encodeURIComponent(q), signal: AbortSignal.timeout(60000),
      });
      if (!r.ok) throw new Error("Wikidata HTTP " + r.status);
      const d = await r.json();
      for (const l of d.results?.bindings || []) {
        const arq = l.arq?.value; const qid = (l.obra?.value || "").split("/").pop();
        if (!arq || !qid) continue;
        let o = out.get(arq);
        if (!o) {
          o = { qid, titulo: l.obraLabel?.value || "", autores: new Map(), data: l.data?.value || "",
                inv: l.inv?.value || "", tecnicas: new Set(), alt: l.alt?.value || "", larg: l.larg?.value || "",
                colecoes: new Set(), pintura: false };
          out.set(arq, o);
        }
        if (l.pintura?.value === "true") o.pintura = true;
        if (l.autor?.value) {
          const aq = l.autor.value.split("/").pop();
          const prev = o.autores.get(aq) || { nome: l.autorLabel?.value || "", morte: null };
          const m = ano(l.morte?.value);
          if (m && (!prev.morte || m > prev.morte)) prev.morte = m;
          o.autores.set(aq, prev);
        }
        if (l.tecnicaLabel?.value && !/^Q\d+$/.test(l.tecnicaLabel.value)) o.tecnicas.add(l.tecnicaLabel.value);
        if (l.colLabel?.value && !/^Q\d+$/.test(l.colLabel.value)) o.colecoes.add(l.colLabel.value);
      }
    } catch (e) { job.erro = e.message; }
    await pausa(500);
  }
  return out;
}

// Sem obra no Wikidata, decide pelas categorias e pela descrição do arquivo.
const SIM_PINTURA = /paint|oil on|on canvas|on panel|tempera|[óo]leo|pintura|peinture|pittura|gem[äa]lde|schilderij/i;
const NAO_PINTURA = /\b(prints?|engravings?|etchings?|lithograph\w*|woodcuts?|photograph\w*|stereograph\w*|drawings?|watercolou?rs?|sculptures?|manuscripts?|textiles?|ceramics?|coins?|aquarel\w*)\b/i;
function pareceP(categorias, descricao) {
  const t = categorias + " " + descricao;
  return SIM_PINTURA.test(t) && !NAO_PINTURA.test(categorias);
}

function tituloDoArquivo(arquivo, autor) {
  let t = arquivo.replace(/\.\w+$/, "").replace(/\s*-\s*Google Art Project.*$/i, "").replace(/\s*\(cropped\)/i, "");
  const partes = t.split(/\s+-\s+/);
  if (partes.length > 1 && autor && partes[0].toLowerCase().includes(autor.split(" ").pop().toLowerCase())) partes.shift();
  return partes.join(" - ").trim();
}

async function importarGap(pool, chave, f, minimo, colecao) {
  const lista = await colecoesGap(f);
  const escolhida = lista.find(c => c.categoria === colecao);
  if (!escolhida) throw new Error("museu não encontrado na lista do Google Art Project");
  job.fonte = f.nome + " · " + escolhida.museu;

  job.etapa = "listando os arquivos do museu no Commons";
  const paginas = new Map();
  await arquivosDaCategoria(escolhida.categoria, f.limite, paginas);
  // alguns museus têm subcategorias (por artista, por sala): desce um nível
  if (escolhida.subcats && paginas.size < f.limite) {
    try {
      const d = await commonsGet({ action: "query", list: "categorymembers",
        cmtitle: "Category:" + escolhida.categoria, cmtype: "subcat", cmlimit: "200" });
      for (const m of d.query?.categorymembers || []) {
        if (paginas.size >= f.limite) break;
        await arquivosDaCategoria(m.title.replace(/^Category:/, ""), f.limite, paginas);
      }
    } catch (e) { job.erro = e.message; }
  }

  const validas = [];
  for (const pg of paginas.values()) {
    const ii = pg.imageinfo?.[0];
    if (!ii || !/^image\//.test(ii.mime || "") || !(ii.thumburl || ii.url)) { job.sem_imagem++; continue; }
    validas.push({ pg, ii, arquivo: (pg.title || "").replace(/^File:/, "") });
  }

  job.etapa = "conferindo no Wikidata quais arquivos são pinturas";
  const wd = await obrasPorArquivo(validas.map(v => v.arquivo));

  // monta os registros; a mesma pintura em dois arquivos → fica o maior
  const porObra = new Map();
  for (const { pg, ii, arquivo } of validas) {
    const md = ii.extmetadata || {};
    const categorias = String(md.Categories?.value || "");
    const o = wd.get(arquivo);
    if (o ? !o.pintura : !pareceP(categorias, limpar(md.ImageDescription?.value))) { job.nao_pintura++; continue; }

    const comum = {
      arquivo, tela: ii.thumburl || ii.url, pagina: ii.descriptionurl || "",
      largura: ii.width || 0, altura: ii.height || 0,
      licenca: limpar(md.LicenseShortName?.value || md.UsageTerms?.value), licenca_url: limpar(md.LicenseUrl?.value),
      foto: "", creditoCommons: limpar(md.Credit?.value), categorias,
    };
    let reg;
    if (o) {
      const autores = [...o.autores.values()];
      const autor = autores.map(a => a.nome).filter(Boolean).join(", ");
      // título: o do registro do museu que veio com a reprodução; na falta, o do Wikidata
      const tituloWd = /^Q\d+$/.test(o.titulo) ? "" : o.titulo;
      reg = { ...comum, chaveObra: o.qid, qid: o.qid,
        titulo: limpar(md.ObjectName?.value) || tituloWd || tituloDoArquivo(arquivo, autor),
        autor, morte: autores.map(a => a.morte).filter(Boolean).sort().pop() || null,
        anoObra: ano(o.data), tecnica: [...o.tecnicas].join(", "),
        dims: medidaCm(o.alt, o.larg),
        inv: o.inv, museu: [...o.colecoes][0] || escolhida.museu,
        triagem: semaforoDe(autores, ano(o.data)) };
    } else {
      const art = lerArtista(md.Artist?.value);
      const anoTxt = (limpar(md.DateTimeOriginal?.value).match(/1[2-9]\d\d/) || [])[0];
      reg = { ...comum, chaveObra: String(pg.pageid), qid: null,
        titulo: limpar(md.ObjectName?.value) || tituloDoArquivo(arquivo, art.nome),
        autor: art.nome, morte: art.morte, anoObra: anoTxt ? parseInt(anoTxt, 10) : null,
        tecnica: "", dims: "", inv: "", museu: escolhida.museu, triagem: null };
    }
    const prev = porObra.get(reg.chaveObra);
    if (!prev || Math.max(reg.largura, reg.altura) > Math.max(prev.largura, prev.altura)) porObra.set(reg.chaveObra, reg);
  }
  const regs = [...porObra.values()];

  job.etapa = "conferindo datas de morte dos autores no Wikidata";
  const semData = regs.filter(r => !r.qid && !r.morte).map(r => r.autor);
  const mortes = semData.length ? await mortesNoWikidata(semData) : new Map();
  job.etapa = "gravando";
  for (const r of regs) {
    if (!r.qid) {
      if (!r.morte && mortes.has(r.autor)) r.morte = mortes.get(r.autor);
      r.triagem = semaforoDe([{ nome: r.autor, morte: r.morte }], r.anoObra);
    }
    await gravar(pool, chave, f, r, minimo);
  }
}

// ─── Importação (segundo plano) ──────────────────────────────────────────────
async function importar(pool, chave, minimo, colecao) {
  const f = FONTES[chave];
  job = { rodando: true, fonte: f.nome, etapa: "começando", achadas: 0, gravadas: 0,
          abaixo: 0, sem_imagem: 0, nao_pintura: 0, erro: null, inicio: agora(), fim: null };
  try {
    if (f.tipo === "commons") await importarCommons(pool, chave, f, minimo);
    else if (f.tipo === "gap") await importarGap(pool, chave, f, minimo, colecao);
    else await importarWikidata(pool, chave, f, minimo);
    job.etapa = "concluída";
  } catch (e) {
    job.erro = e.message;
    job.etapa = "falhou";
  }
  job.rodando = false;
  job.fim = agora();
}

// ─── Aprovar / descartar / desfazer ──────────────────────────────────────────
async function publicar(pool, it, ala) {
  await pool.query(
    `INSERT INTO artworks
       (id,source,title,artist,date,medium,dimensions,origin,museum,description,credit,
        image_url,hd_url,external_url,ala_id,status,curado,triagem,image_cached_at,indexed_at)
     VALUES ($1,'wikimedia_commons',$2,$3,$4,$5,$6,$14,$7,'',$8,$9,$10,$11,$12,
             'publicada',TRUE,$13,0,EXTRACT(EPOCH FROM NOW())::BIGINT)
     ON CONFLICT (id) DO UPDATE SET ala_id=EXCLUDED.ala_id, status='publicada', curado=TRUE`,
    [it.id, it.titulo, it.autor, it.data_txt || "", it.tecnica || "", it.dimensoes || "",
     it.museu, it.credito, it.img_url, it.hd_url, it.commons_url || ("https://www.wikidata.org/wiki/" + it.qid),
     ala, it.triagem === "verde" ? "verde" : "amarelo",
     // os museus brasileiros são de origem conhecida; os do Google Art Project, não
     FONTES[it.fonte]?.tipo === "gap" ? "" : "Brasil"]);
  // medidas da imagem, se o medidor já criou as colunas
  await pool.query(`UPDATE artworks SET img_w=$2, img_h=$3 WHERE id=$1`, [it.id, it.largura, it.altura])
    .catch(() => {});
}

// ─── Sugestão de ala pela IA (mesmo agente das remessas) ─────────────────────
// A IA só SUGERE: grava a ala sugerida na própria tabela curadoria2 e pré-seleciona
// o seletor do cartão. Nada vai ao site sem "Aprovar" (obra a obra ou em lote).
// Usa os critérios fixos das alas, as regras de desempate e os exemplos já curados
// do agente_alas.js (Gemini, GEMINI_API_KEY).
const PAUSA_IA_MS = 1200;
let sug = { rodando: false, alvo: 0, feitas: 0, erros: 0, ultimo_erro: null, cota: false,
            inicio: null, fim: null, parar: false };

async function sugerirLote(pool, alvo, refazer) {
  if (sug.rodando) return;
  const agente = require("./agente_alas");
  sug = { rodando: true, alvo, feitas: 0, erros: 0, ultimo_erro: null, cota: false,
          inicio: agora(), fim: null, parar: false };
  try {
    if (!process.env.GEMINI_API_KEY) throw new Error("Falta GEMINI_API_KEY no Railway");
    const system = await agente.sistemaAlas(pool);
    const r = await pool.query(
      `SELECT * FROM curadoria2
        WHERE status='pendente' AND img_url IS NOT NULL AND img_url<>''
          ${refazer ? "" : "AND sugerida_em IS NULL"}
        ORDER BY foto_oficial DESC, GREATEST(largura,altura) DESC, autor, titulo
        LIMIT $1`, [alvo]);
    for (const it of r.rows) {
      if (sug.parar) break;
      try {
        const s = await agente.sugerirAla({
          source: "wikimedia_commons", title: it.titulo, artist: it.autor, date: it.data_txt,
          medium: it.tecnica, museum: it.museu, description: "", image_url: it.img_url,
        }, system);
        await pool.query(
          `UPDATE curadoria2 SET ala_sugerida=$2, ala_sugerida2=$3, ala_confianca=$4,
                  ala_motivo=$5, ala_tipo=$6, ala_modelo=$7, sugerida_em=$8 WHERE id=$1`,
          [it.id, s.ala, s.ala2, s.confianca, s.motivo, s.tipo, s.modelo, agora()]);
        sug.feitas++;
      } catch (e) {
        sug.erros++; sug.ultimo_erro = `${it.id}: ${e.message}`;
        if (e.cota) { sug.cota = true; sug.ultimo_erro = "Cota do Gemini esgotada — parei. " + e.message; break; }
        // marca para não travar a fila na mesma obra
        await pool.query(`UPDATE curadoria2 SET sugerida_em=$2, ala_motivo=$3 WHERE id=$1 AND ala_sugerida IS NULL`,
                         [it.id, agora(), "erro: " + e.message.slice(0, 200)]).catch(() => {});
      }
      await pausa(PAUSA_IA_MS);
    }
  } catch (e) { sug.ultimo_erro = e.message; }
  sug.rodando = false;
  sug.fim = agora();
  console.log(`🧭 Curadoria 2 — IA: ${sug.feitas} sugestões, ${sug.erros} erros`);
}

// critério do botão "Aprovar sugestões": só pintura, só 🟢, confiança mínima
function filtroProntas(confMin) {
  return { sql: `status='pendente' AND ala_sugerida IS NOT NULL AND ala_tipo='pintura'
                 AND triagem='verde' AND ala_confianca >= $1`, params: [confMin] };
}

// ─── Senha ───────────────────────────────────────────────────────────────────
function autorizado(req, res) {
  const s = (process.env.FICHAS_SENHA || process.env.NOTICIAS_SENHA || "").trim();
  if (!s || String(req.get("x-senha") || "").trim() === s) return true;
  res.status(401).json({ error: "senha inválida" });
  return false;
}

// ─── Montagem ────────────────────────────────────────────────────────────────
function montarCuradoria2(app, pool) {
  pool.query(`
    CREATE TABLE IF NOT EXISTS curadoria2 (
      id TEXT PRIMARY KEY, fonte TEXT, qid TEXT, titulo TEXT, autor TEXT, autor_morte INT,
      data_txt TEXT, ano INT, tecnica TEXT, dimensoes TEXT, inventario TEXT,
      arquivo TEXT, img_url TEXT, hd_url TEXT, commons_url TEXT,
      largura INT DEFAULT 0, altura INT DEFAULT 0,
      licenca TEXT, licenca_url TEXT, foto_autor TEXT, credito TEXT,
      foto_oficial BOOLEAN DEFAULT FALSE, reproducao_2d BOOLEAN DEFAULT FALSE,
      triagem TEXT DEFAULT 'amarelo', museu TEXT,
      status TEXT DEFAULT 'pendente', ala_destino TEXT,
      criado_em BIGINT DEFAULT 0, decidido_em BIGINT DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_c2_status ON curadoria2(status);
    ALTER TABLE curadoria2 ADD COLUMN IF NOT EXISTS ala_sugerida TEXT;
    ALTER TABLE curadoria2 ADD COLUMN IF NOT EXISTS ala_sugerida2 TEXT;
    ALTER TABLE curadoria2 ADD COLUMN IF NOT EXISTS ala_confianca REAL;
    ALTER TABLE curadoria2 ADD COLUMN IF NOT EXISTS ala_motivo TEXT;
    ALTER TABLE curadoria2 ADD COLUMN IF NOT EXISTS ala_tipo TEXT;
    ALTER TABLE curadoria2 ADD COLUMN IF NOT EXISTS ala_modelo TEXT;
    ALTER TABLE curadoria2 ADD COLUMN IF NOT EXISTS sugerida_em BIGINT;
  `).then(() => console.log("🖼️  Curadoria 2 — tabela pronta"))
    .catch(e => console.log("🖼️  Curadoria 2 — migração:", e.message));

  app.get("/api/curadoria2/status", async (req, res) => {
    try {
      const c = (await pool.query(
        `SELECT status, COUNT(*)::int AS n FROM curadoria2 GROUP BY status`)).rows;
      const contagem = { pendente: 0, aprovada: 0, descartada: 0 };
      for (const r of c) contagem[r.status] = r.n;
      const ia = (await pool.query(
        `SELECT COUNT(*) FILTER (WHERE sugerida_em IS NULL)::int AS sem_sugestao,
                COUNT(*) FILTER (WHERE ala_sugerida IS NOT NULL)::int AS com_sugestao,
                COUNT(*) FILTER (WHERE ala_sugerida IS NOT NULL AND ala_tipo='pintura'
                                   AND triagem='verde' AND ala_confianca >= 0.6)::int AS prontas
           FROM curadoria2 WHERE status='pendente'`)).rows[0];
      res.json({ job, contagem, sug, ia, ia_ok: !!process.env.GEMINI_API_KEY, fontes: Object.entries(FONTES).map(([k, f]) => ({ chave: k, nome: f.nome, tipo: f.tipo })),
                 temSenha: !!(process.env.FICHAS_SENHA || process.env.NOTICIAS_SENHA) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/curadoria2/itens", async (req, res) => {
    const status = ["pendente", "aprovada", "descartada"].includes(req.query.status) ? req.query.status : "pendente";
    const min = Math.max(0, parseInt(req.query.min || "0", 10) || 0);
    const tri = ["verde", "amarelo", "vermelho"].includes(req.query.tri) ? req.query.tri : null;
    const ia = String(req.query.ia || "");
    const offset = Math.max(0, parseInt(req.query.offset || "0", 10) || 0);
    try {
      const filtros = ["status=$1", "GREATEST(largura,altura) >= $2"];
      const params = [status, min];
      if (tri) { params.push(tri); filtros.push(`triagem=$${params.length}`); }
      if (ia === "prontas") filtros.push(`ala_sugerida IS NOT NULL AND ala_tipo='pintura' AND triagem='verde' AND ala_confianca >= 0.6`);
      else if (ia === "duvida") filtros.push(`ala_sugerida IS NOT NULL AND (ala_confianca < 0.6 OR ala_tipo<>'pintura')`);
      else if (ia === "sem") filtros.push(`ala_sugerida IS NULL`);
      else if (ALAS_VALIDAS.has(ia)) { params.push(ia); filtros.push(`ala_sugerida=$${params.length}`); }
      const where = filtros.join(" AND ");
      const total = (await pool.query(`SELECT COUNT(*)::int AS n FROM curadoria2 WHERE ${where}`, params)).rows[0].n;
      params.push(POR_PAGINA, offset);
      const itens = (await pool.query(
        `SELECT * FROM curadoria2 WHERE ${where}
         ORDER BY foto_oficial DESC, GREATEST(largura,altura) DESC, autor, titulo
         LIMIT $${params.length - 1} OFFSET $${params.length}`, params)).rows;

      // possível duplicata: o mesmo arquivo do Commons já está no site por outra importação
      for (const it of itens) {
        it.duplicata = false;
        // a mesma pintura já entrou no site por outra importação via Wikidata
        if (it.qid) {
          try {
            const w = await pool.query(
              `SELECT 1 FROM artworks WHERE id=$1 AND COALESCE(status,'publicada')='publicada' LIMIT 1`,
              ["wikidata_" + it.qid]);
            if (w.rowCount) { it.duplicata = true; continue; }
          } catch {}
        }
        if (!it.arquivo) continue;
        const sub = it.arquivo.replace(/ /g, "_");
        try {
          const d = await pool.query(
            `SELECT id FROM artworks WHERE id<>$3 AND COALESCE(status,'publicada')='publicada'
               AND (image_url LIKE '%' || $1 || '%' OR image_url LIKE '%' || $2 || '%'
                    OR hd_url LIKE '%' || $1 || '%' OR hd_url LIKE '%' || $2 || '%') LIMIT 1`,
            [sub, encodeURIComponent(sub), it.id]);
          it.duplicata = d.rowCount > 0;
        } catch {}
      }
      res.json({ total, itens, por_pagina: POR_PAGINA });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/curadoria2/importar", (req, res) => {
    if (!autorizado(req, res)) return;
    const chave = req.body?.fonte || "museu_paulista_commons";
    if (!FONTES[chave]) return res.status(400).json({ error: "fonte desconhecida" });
    if (job.rodando) return res.json({ ok: false, msg: "já há uma importação em andamento", job });
    const minimo = Math.max(0, parseInt(req.body?.minimo || "1600", 10) || 1600);
    const colecao = String(req.body?.colecao || "").trim();
    if (FONTES[chave].tipo === "gap" && !colecao) return res.status(400).json({ error: "escolha o museu" });
    importar(pool, chave, minimo, colecao); // segundo plano
    res.json({ ok: true, msg: "importação iniciada" });
  });

  // museus disponíveis no Google Art Project (subcategorias do Commons)
  app.get("/api/curadoria2/gap/colecoes", async (req, res) => {
    try { res.json({ colecoes: await colecoesGap(FONTES.google_art_project) }); }
    catch (e) { res.status(502).json({ error: e.message }); }
  });

  app.post("/api/curadoria2/decidir", async (req, res) => {
    if (!autorizado(req, res)) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 200) : [];
    const acao = req.body?.acao;
    const ala = req.body?.ala;
    if (!ids.length) return res.status(400).json({ error: "nenhuma obra selecionada" });
    if (!["aprovar", "descartar", "desfazer"].includes(acao)) return res.status(400).json({ error: "ação inválida" });
    if (acao === "aprovar" && !ALAS_VALIDAS.has(ala)) return res.status(400).json({ error: "escolha a ala" });
    let feitas = 0; const erros = [];
    for (const id of ids) {
      try {
        const it = (await pool.query(`SELECT * FROM curadoria2 WHERE id=$1`, [id])).rows[0];
        if (!it) continue;
        if (acao === "aprovar") {
          await publicar(pool, it, ala);
          await pool.query(`UPDATE curadoria2 SET status='aprovada', ala_destino=$2, decidido_em=$3 WHERE id=$1`,
                           [id, ala, agora()]);
        } else if (acao === "descartar") {
          await pool.query(`UPDATE curadoria2 SET status='descartada', decidido_em=$2 WHERE id=$1`, [id, agora()]);
        } else {
          if (it.status === "aprovada") await pool.query(`UPDATE artworks SET status='arquivada' WHERE id=$1`, [id]);
          await pool.query(`UPDATE curadoria2 SET status='pendente', ala_destino=NULL, decidido_em=$2 WHERE id=$1`,
                           [id, agora()]);
        }
        feitas++;
      } catch (e) { erros.push(id + ": " + e.message); }
    }
    res.json({ ok: true, feitas, erros });
  });

  // IA: sugerir ala para as pendentes ainda sem sugestão
  app.post("/api/curadoria2/sugerir", (req, res) => {
    if (!autorizado(req, res)) return;
    if (!process.env.GEMINI_API_KEY) return res.status(400).json({ error: "Falta GEMINI_API_KEY no Railway" });
    if (sug.rodando) return res.json({ ok: false, msg: "a IA já está trabalhando", sug });
    const alvo = Math.min(Math.max(1, parseInt(req.body?.quantidade || "100", 10) || 100), 3000);
    sugerirLote(pool, alvo, !!req.body?.refazer); // segundo plano
    res.json({ ok: true, msg: "IA iniciada" });
  });
  app.post("/api/curadoria2/sugerir/parar", (req, res) => {
    if (!autorizado(req, res)) return;
    sug.parar = true;
    res.json({ ok: true });
  });

  // aprovar em lote as sugestões seguras (pintura, 🟢, confiança ≥ conf_min)
  app.post("/api/curadoria2/aceitar-sugestoes", async (req, res) => {
    if (!autorizado(req, res)) return;
    const confMin = Math.min(1, Math.max(0.3, Number(req.body?.conf_min) || 0.6));
    const limite = Math.min(Math.max(1, parseInt(req.body?.limite || "500", 10) || 500), 500);
    const f = filtroProntas(confMin);
    try {
      const itens = (await pool.query(
        `SELECT * FROM curadoria2 WHERE ${f.sql} ORDER BY ala_confianca DESC LIMIT $2`,
        [...f.params, limite])).rows;
      let feitas = 0; const erros = [];
      for (const it of itens) {
        if (!ALAS_VALIDAS.has(it.ala_sugerida)) continue;
        try {
          await publicar(pool, it, it.ala_sugerida);
          await pool.query(`UPDATE curadoria2 SET status='aprovada', ala_destino=$2, decidido_em=$3 WHERE id=$1`,
                           [it.id, it.ala_sugerida, agora()]);
          feitas++;
        } catch (e) { erros.push(it.id + ": " + e.message); }
      }
      res.json({ ok: true, feitas, erros: erros.slice(0, 20) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/curadoria2", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.send(PAGINA());
  });
}

// ─── Página ──────────────────────────────────────────────────────────────────
// (o JavaScript da página usa só concatenação de strings, sem template literals,
//  para não se misturar com o template do servidor)
function PAGINA() {
  const opcoesAla = ALAS.map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  return `<!DOCTYPE html>
<html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Curadoria 2 — Germanus.Art</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;600&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
body{margin:0;background:#0b0b0b;color:#e6e1d6;font-family:-apple-system,"Segoe UI",sans-serif;font-size:14px}
header{padding:18px 16px 10px;border-bottom:1px solid #222}
h1{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:26px;margin:0 0 2px;letter-spacing:.5px}
.sub{color:#8a8478;font-size:12px}
.barra{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
button,select{background:#161616;color:#e6e1d6;border:1px solid #333;border-radius:6px;padding:8px 11px;font-size:13px;font-family:inherit}
button{cursor:pointer}
button.ativo{border-color:#c9a96e;color:#c9a96e}
button.ouro{background:#c9a96e;color:#111;border-color:#c9a96e;font-weight:600}
button:disabled{opacity:.4;cursor:default}
#prog{font-size:12px;color:#c9a96e;margin-top:8px;min-height:16px}
main{padding:14px 16px 90px}
.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.card{background:#121212;border:1px solid #222;border-radius:8px;overflow:hidden;display:flex;flex-direction:column}
.card.sel{border-color:#c9a96e}
.img{background:#000;aspect-ratio:4/3;display:flex;align-items:center;justify-content:center;cursor:zoom-in;position:relative}
.img img{max-width:100%;max-height:100%;object-fit:contain}
.chk{position:absolute;top:8px;left:8px;width:22px;height:22px;accent-color:#c9a96e}
.corpo{padding:10px 11px;display:flex;flex-direction:column;gap:5px;flex:1}
.tit{font-family:"Cormorant Garamond",serif;font-size:18px;line-height:1.15}
.aut{color:#b9b2a3;font-size:12.5px}
.meta{color:#7d776c;font-size:11.5px;line-height:1.45}
.selos{display:flex;flex-wrap:wrap;gap:4px;margin-top:2px}
.selo{font-size:10.5px;padding:2px 6px;border-radius:10px;border:1px solid #333;color:#aaa}
.verde{border-color:#2f6b3a;color:#7fd08f}.amarelo{border-color:#7a6620;color:#e3c55a}.vermelho{border-color:#7a2a2a;color:#f08a8a}
.bom{border-color:#3d5b78;color:#9cc3e6}.fraco{border-color:#7a2a2a;color:#f08a8a}
.acoes{display:flex;gap:6px;padding:0 11px 11px}
.acoes select{flex:1;min-width:0;padding:7px 6px}
.vazio{color:#777;padding:40px 0;text-align:center}
.pag{display:flex;gap:8px;justify-content:center;margin-top:18px;align-items:center;color:#888}
#lote{position:fixed;bottom:0;left:0;right:0;background:#111;border-top:1px solid #333;padding:10px 16px;display:none;gap:8px;align-items:center;flex-wrap:wrap;z-index:6}
#zoom{position:fixed;inset:0;background:#000e;display:none;z-index:9;flex-direction:column}
#zoom .topo{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;color:#ccc;font-size:12px;gap:10px}
#zoom .area{flex:1;overflow:auto;display:flex;align-items:center;justify-content:center}
#zoom img{max-width:100%;max-height:100%;cursor:zoom-in}
#zoom img.real{max-width:none;max-height:none;cursor:zoom-out}
a{color:#c9a96e}
</style></head><body>
<header>
  <h1>Curadoria 2</h1>
  <div class="sub">Importação limpa. A IA só sugere a ala; nada vai ao site antes da sua aprovação.</div>
  <div class="barra">
    <select id="fonte"></select>
    <select id="colecao" style="display:none;max-width:320px"></select>
    <button class="ouro" id="btImportar">Importar</button>
    <span class="sub">mínimo</span>
    <select id="minimo"><option value="1200">1.200 px</option><option value="1600" selected>1.600 px</option><option value="2000">2.000 px</option><option value="2500">2.500 px</option></select>
  </div>
  <div id="prog"></div>
  <div class="barra">
    <select id="qtdIA"><option value="100">100 obras</option><option value="500" selected>500 obras</option><option value="1000">1.000 obras</option><option value="3000">todas (até 3.000)</option></select>
    <button class="ouro" id="btSugerir">🧭 Sugerir alas (IA)</button>
    <button id="btPararIA" style="display:none">Parar</button>
    <button id="btAceitarIA" title="Aprova de uma vez as sugestões de pintura, com direitos 🟢 e confiança de 60% ou mais (até 500 por clique). As demais ficam para você.">Aprovar sugestões seguras <b id="nProntas">0</b></button>
  </div>
  <div id="progIA" class="sub" style="min-height:16px;margin-top:6px"></div>
  <div class="barra">
    <button data-st="pendente" class="ativo">Pendentes <b id="nP">0</b></button>
    <button data-st="aprovada">Aprovadas <b id="nA">0</b></button>
    <button data-st="descartada">Descartadas <b id="nD">0</b></button>
    <select id="fTri"><option value="">Direitos: todos</option><option value="verde">🟢 verde</option><option value="amarelo">🟡 amarelo</option><option value="vermelho">🔴 vermelho</option></select>
    <select id="fIA"><option value="">IA: todas</option><option value="prontas">IA: seguras (🟢, ≥ 60%)</option><option value="duvida">IA: em dúvida</option><option value="sem">IA: ainda sem sugestão</option>${ALAS.map(([k, v]) => `<option value="${k}">IA sugeriu: ${v}</option>`).join("")}</select>
    <label class="sub"><input type="checkbox" id="fBaixa"> mostrar abaixo do mínimo</label>
  </div>
</header>
<main><div id="grade" class="grade"></div><div id="pag" class="pag"></div></main>
<div id="lote">
  <span id="nSel" class="sub"></span>
  <select id="alaLote"><option value="">— ala —</option>${opcoesAla}</select>
  <button class="ouro" id="btAprovarLote">Aprovar selecionadas</button>
  <button id="btDescartarLote">Descartar</button>
  <button id="btDesfazerLote">Voltar a pendente</button>
  <button id="btLimpar">Limpar seleção</button>
</div>
<div id="zoom"><div class="topo"><span id="zInfo"></span><span><a id="zFonte" target="_blank" rel="noopener">Commons ↗</a> &nbsp; <button id="zFechar">Fechar</button></span></div><div class="area"><img id="zImg" alt=""></div></div>
<script>
var OPC_ALA = ${JSON.stringify(opcoesAla)};
var NOME_ALA = ${JSON.stringify(Object.fromEntries(ALAS))};
var estado = { st:'pendente', offset:0, sel:{}, total:0, porPag:100 };
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
function senha(){ var x=''; try{ x=localStorage.getItem('germ_senha')||''; }catch(e){}
  if(!x){ x=prompt('Senha do painel (a mesma das fichas):')||''; try{ localStorage.setItem('germ_senha',x); }catch(e){} } return x; }
function api(url,corpo){
  var opt = corpo ? { method:'POST', headers:{'Content-Type':'application/json','x-senha':senha()}, body:JSON.stringify(corpo) } : {};
  return fetch(url,opt).then(function(r){ return r.json().then(function(j){
    if(r.status===401){ try{localStorage.removeItem('germ_senha');}catch(e){} throw new Error('senha inválida'); }
    if(!r.ok) throw new Error(j.error||('HTTP '+r.status)); return j; }); });
}
function minimo(){ return $('fBaixa').checked ? 0 : parseInt($('minimo').value,10); }

function status(){
  return api('/api/curadoria2/status').then(function(s){
    $('nP').textContent=s.contagem.pendente; $('nA').textContent=s.contagem.aprovada; $('nD').textContent=s.contagem.descartada;
    if(!$('fonte').options.length){ s.fontes.forEach(function(f){ var o=document.createElement('option'); o.value=f.chave; o.textContent=f.nome; o.dataset.tipo=f.tipo||''; $('fonte').appendChild(o); }); trocarFonte(); }
    var j=s.job, t='';
    if(j && j.inicio){
      t = (j.rodando?'⏳ ':'') + esc(j.fonte) + ' — ' + esc(j.etapa) + ' · ' + j.achadas + ' encontradas · ' + j.gravadas + ' gravadas';
      if(j.abaixo) t += ' · ' + j.abaixo + ' abaixo do mínimo';
      if(j.sem_imagem) t += ' · ' + j.sem_imagem + ' sem imagem válida';
      if(j.nao_pintura) t += ' · ' + j.nao_pintura + ' não são pintura';
      if(j.erro) t += ' · erro: ' + esc(j.erro);
    }
    $('prog').innerHTML=t; $('btImportar').disabled=!!(j&&j.rodando);
    var g=s.sug||{}, ia=s.ia||{}, u='';
    $('nProntas').textContent=ia.prontas||0;
    if(!s.ia_ok) u='IA indisponível: falta GEMINI_API_KEY no Railway.';
    else {
      if(g.inicio) u=(g.rodando?'⏳ IA sugerindo · ':'IA · ')+g.feitas+' de '+g.alvo+' sugeridas'+(g.erros?' · '+g.erros+' erros':'')+(g.ultimo_erro&&(g.cota||!g.rodando)?' · '+esc(g.ultimo_erro):'')+' · ';
      u+=(ia.com_sugestao||0)+' pendentes com sugestão · '+(ia.sem_sugestao||0)+' sem sugestão';
    }
    $('progIA').innerHTML=u;
    $('btSugerir').disabled=!s.ia_ok||!!g.rodando; $('btPararIA').style.display=g.rodando?'':'none';
    $('btAceitarIA').disabled=!(ia.prontas>0)||estado.st!=='pendente';
    if(j) j.ia_rodando=!!g.rodando;
    return j;
  });
}
function acompanhar(){ status().then(function(j){ if(j&&(j.rodando||j.ia_rodando)) setTimeout(acompanhar,3000); else carregar(); }).catch(function(){}); }

function carregar(){
  var u='/api/curadoria2/itens?status='+estado.st+'&min='+minimo()+'&offset='+estado.offset+($('fTri').value?'&tri='+$('fTri').value:'')+($('fIA').value?'&ia='+$('fIA').value:'');
  api(u).then(function(d){ estado.total=d.total; estado.porPag=d.por_pagina; desenhar(d.itens); }).catch(function(e){ $('grade').innerHTML='<div class="vazio">'+esc(e.message)+'</div>'; });
}
function selo(cls,txt){ return '<span class="selo '+cls+'">'+txt+'</span>'; }
function desenhar(itens){
  if(!itens.length){ $('grade').innerHTML='<div class="vazio">Nada aqui. '+(estado.st==='pendente'?'Use “Importar” para trazer o acervo.':'')+'</div>'; $('pag').innerHTML=''; return; }
  var h='';
  itens.forEach(function(it){
    var lado=Math.max(it.largura,it.altura), m=parseInt($('minimo').value,10);
    var tri={verde:'🟢 domínio público',amarelo:'🟡 conferir direitos',vermelho:'🔴 autor protegido'}[it.triagem]||it.triagem;
    var s=selo(it.triagem,tri)+selo(lado>=m?'bom':'fraco',it.largura+' × '+it.altura+' px');
    if(it.foto_oficial) s+=selo('bom','foto institucional');
    if(it.reproducao_2d) s+=selo('bom','reprodução 2D');
    if(it.licenca) s+=selo('',esc(it.licenca));
    if(it.duplicata) s+=selo('amarelo','já há no site');
    if(it.status==='aprovada' && it.ala_destino) s+=selo('bom','→ '+esc(NOME_ALA[it.ala_destino]||it.ala_destino));
    var ia='';
    if(it.ala_sugerida){
      var pc=Math.round((it.ala_confianca||0)*100);
      s+=selo(pc>=60?'bom':'amarelo','IA: '+esc(NOME_ALA[it.ala_sugerida]||it.ala_sugerida)+' · '+pc+'%');
      if(it.ala_tipo && it.ala_tipo!=='pintura') s+=selo('fraco','IA: parece '+esc(it.ala_tipo));
      ia='<div class="meta"><i>'+esc(it.ala_motivo||'')+(it.ala_sugerida2?' — 2ª opção: '+esc(NOME_ALA[it.ala_sugerida2]||it.ala_sugerida2):'')+'</i></div>';
    } else if(it.ala_motivo && /^erro/.test(it.ala_motivo)) s+=selo('fraco','IA falhou');
    var meta=[it.data_txt, it.tecnica, it.dimensoes, it.inventario?('inv. '+it.inventario):'', it.autor_morte?('autor † '+it.autor_morte):''].filter(Boolean).map(esc).join(' · ');
    var acoes = it.status==='pendente'
      ? '<select data-ala="'+esc(it.id)+'"><option value="">— ala —</option>'+OPC_ALA+'</select><button class="ouro" data-ok="'+esc(it.id)+'">Aprovar</button><button data-no="'+esc(it.id)+'">✕</button>'
      : '<button data-volta="'+esc(it.id)+'">Voltar a pendente</button>';
    h+='<div class="card'+(estado.sel[it.id]?' sel':'')+'" id="c_'+esc(it.id)+'">'
      +'<div class="img" data-z="'+esc(it.id)+'"><input type="checkbox" class="chk" data-sel="'+esc(it.id)+'"'+(estado.sel[it.id]?' checked':'')+'><img loading="lazy" src="'+esc(it.img_url)+'" alt=""></div>'
      +'<div class="corpo"><div class="tit">'+esc(it.titulo)+'</div><div class="aut">'+esc(it.autor)+'</div><div class="meta">'+meta+'</div>'
      +'<div class="meta">'+esc(it.credito)+'</div>'+ia+'<div class="selos">'+s+'</div></div>'
      +'<div class="acoes">'+acoes+'</div></div>';
  });
  $('grade').innerHTML=h;
  itens.forEach(function(it){ if(it.status==='pendente' && it.ala_sugerida){ var sl=document.querySelector('select[data-ala="'+CSS.escape(it.id)+'"]'); if(sl) sl.value=it.ala_sugerida; } });
  window._itens={}; itens.forEach(function(it){ window._itens[it.id]=it; });
  var pg=Math.floor(estado.offset/estado.porPag)+1, tot=Math.max(1,Math.ceil(estado.total/estado.porPag));
  $('pag').innerHTML='<button id="ant"'+(estado.offset?'':' disabled')+'>← Anterior</button> <span>'+pg+' / '+tot+' · '+estado.total+' obras</span> <button id="prox"'+(pg<tot?'':' disabled')+'>Próxima →</button>';
  $('ant').onclick=function(){ estado.offset=Math.max(0,estado.offset-estado.porPag); carregar(); window.scrollTo(0,0); };
  $('prox').onclick=function(){ estado.offset+=estado.porPag; carregar(); window.scrollTo(0,0); };
}

function decidir(ids,acao,ala){
  var vermelhas=ids.filter(function(id){ var it=window._itens&&window._itens[id]; return it&&it.triagem==='vermelho'; });
  if(acao==='aprovar' && vermelhas.length && !confirm(vermelhas.length+' obra(s) com autor ainda protegido (🔴). Aprovar assim mesmo?')) return;
  api('/api/curadoria2/decidir',{ids:ids,acao:acao,ala:ala}).then(function(r){
    if(r.erros&&r.erros.length) alert('Erros:\\n'+r.erros.join('\\n'));
    ids.forEach(function(id){ delete estado.sel[id]; }); atualizarLote(); status(); carregar();
  }).catch(function(e){ alert(e.message); });
}
function atualizarLote(){
  var n=Object.keys(estado.sel).length; $('lote').style.display=n?'flex':'none'; $('nSel').textContent=n+' selecionada(s)';
}
function abrirZoom(it){
  $('zImg').className=''; $('zImg').src=it.img_url; $('zInfo').textContent=it.titulo+' — '+it.autor+' · '+it.largura+' × '+it.altura+' px';
  $('zFonte').href=it.commons_url||('https://www.wikidata.org/wiki/'+it.qid);
  $('zoom').style.display='flex';
  var hd=new Image(); hd.onload=function(){ if($('zoom').style.display==='flex') $('zImg').src=it.hd_url; }; hd.src=it.hd_url;
}

document.addEventListener('click',function(e){
  var t=e.target, d=t.dataset||{};
  if(d.st){ document.querySelectorAll('[data-st]').forEach(function(b){b.classList.remove('ativo');}); t.classList.add('ativo'); estado.st=d.st; estado.offset=0; estado.sel={}; atualizarLote(); carregar(); return; }
  if(d.ok){ var s=document.querySelector('select[data-ala="'+d.ok+'"]'); if(!s.value){ alert('Escolha a ala.'); s.focus(); return; } decidir([d.ok],'aprovar',s.value); return; }
  if(d.no){ decidir([d.no],'descartar'); return; }
  if(d.volta){ decidir([d.volta],'desfazer'); return; }
  if(d.sel!==undefined && t.type==='checkbox'){ if(t.checked) estado.sel[d.sel]=1; else delete estado.sel[d.sel]; $('c_'+d.sel).classList.toggle('sel',t.checked); atualizarLote(); e.stopPropagation(); return; }
  var z=t.closest&&t.closest('[data-z]'); if(z && t.tagName==='IMG'){ abrirZoom(window._itens[z.dataset.z]); return; }
});
$('zFechar').onclick=function(){ $('zoom').style.display='none'; $('zImg').src=''; };
$('zImg').onclick=function(){ this.classList.toggle('real'); };
function tipoFonte(){ var o=$('fonte').options[$('fonte').selectedIndex]; return o?o.dataset.tipo:''; }
function trocarFonte(){
  var gap = tipoFonte()==='gap'; $('colecao').style.display = gap ? '' : 'none';
  if(!gap || $('colecao').options.length) return;
  $('colecao').innerHTML='<option value="">carregando os museus…</option>';
  api('/api/curadoria2/gap/colecoes').then(function(d){
    var h='<option value="">— escolha o museu —</option>';
    d.colecoes.forEach(function(c){ h+='<option value="'+esc(c.categoria)+'">'+esc(c.museu)+' ('+c.arquivos+(c.subcats?' + '+c.subcats+' subcat.':'')+')</option>'; });
    $('colecao').innerHTML=h;
  }).catch(function(e){ $('colecao').innerHTML='<option value="">erro: '+esc(e.message)+'</option>'; });
}
$('fonte').onchange=trocarFonte;
$('btImportar').onclick=function(){
  if(tipoFonte()==='gap' && !$('colecao').value){ alert('Escolha o museu.'); return; }
  api('/api/curadoria2/importar',{fonte:$('fonte').value,minimo:$('minimo').value,colecao:$('colecao').value}).then(function(r){ $('prog').textContent=r.msg; setTimeout(acompanhar,1500); }).catch(function(e){ alert(e.message); }); };
$('fTri').onchange=$('fIA').onchange=$('fBaixa').onchange=$('minimo').onchange=function(){ estado.offset=0; carregar(); };
$('btSugerir').onclick=function(){
  var q=$('qtdIA').value;
  if(!confirm('A IA vai olhar até '+q+' obras pendentes ainda sem sugestão e sugerir a ala de cada uma (Gemini, cerca de US$ 1 a 3 por mil obras).\\n\\nNada vai ao site: a sugestão só pré-seleciona a ala no cartão.')) return;
  api('/api/curadoria2/sugerir',{quantidade:q}).then(function(r){ $('progIA').textContent=r.msg; setTimeout(acompanhar,1500); }).catch(function(e){ alert(e.message); }); };
$('btPararIA').onclick=function(){ api('/api/curadoria2/sugerir/parar',{}).then(function(){ status(); }).catch(function(e){ alert(e.message); }); };
$('btAceitarIA').onclick=function(){
  var n=$('nProntas').textContent;
  if(!confirm('Aprovar '+n+' obra(s) na ala sugerida pela IA (até 500 por vez)?\\n\\nSó entram pinturas com direitos 🟢 e confiança de 60% ou mais. Elas vão ao site; dá para desfazer em “Aprovadas”.')) return;
  api('/api/curadoria2/aceitar-sugestoes',{conf_min:0.6}).then(function(r){
    if(r.erros&&r.erros.length) alert('Erros:\\n'+r.erros.join('\\n'));
    alert(r.feitas+' obra(s) aprovada(s).'); status(); carregar();
  }).catch(function(e){ alert(e.message); }); };
$('btAprovarLote').onclick=function(){ if(!$('alaLote').value){ alert('Escolha a ala.'); return; } decidir(Object.keys(estado.sel),'aprovar',$('alaLote').value); };
$('btDescartarLote').onclick=function(){ decidir(Object.keys(estado.sel),'descartar'); };
$('btDesfazerLote').onclick=function(){ decidir(Object.keys(estado.sel),'desfazer'); };
$('btLimpar').onclick=function(){ estado.sel={}; document.querySelectorAll('.chk').forEach(function(c){c.checked=false;}); document.querySelectorAll('.card.sel').forEach(function(c){c.classList.remove('sel');}); atualizarLote(); };
acompanhar();
</script></body></html>`;
}

module.exports = { montarCuradoria2, semaforo, semaforoDe, lerArtista, arquivoDe, montarConsulta, medidaCm };
