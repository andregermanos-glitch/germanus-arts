// server/nao_pintura.js — o que NÃO é pintura (manuscrito, documento, mapa, foto, gravura…)
// ─────────────────────────────────────────────────────────────────────────────
// Regra geral do acervo: só pintura. As importações em massa (Europeana, Commons)
// trouxeram manuscritos, cartas, mapas, fotos e gravuras, que passam na triagem de
// direitos (são antigos) mas poluem a busca se forem publicados.
//
// Como reconhece, sem gastar IA:
//   • TÍTULO com termo inequívoco: manuscrito, códice, fólio, carta de…, mapa de,
//     documento, fotografia, cartão-postal, jornal, partitura, herbário… (várias línguas);
//   • TÉCNICA de papel/gravura/desenho/foto/objeto (gravura, água-forte, litografia,
//     tinta, giz, lápis, papel, pergaminho, bronze, porcelana, têxtil…), desde que a
//     técnica NÃO diga óleo, têmpera, acrílica, tela, painel ou afresco;
//   • ou o agente de alas (que olhou a imagem) disse desenho, gravura, foto ou "outro".
//
// Uso:
//   • a triagem em lote NÃO publica nada que pareça não-pintura (fica na Entrada);
//   • na /triagem você vê a lista com miniaturas e arquiva em lote (desfaz depois);
//   • também lista as já publicadas que parecem não-pintura, para você conferir uma a uma.
//
// Rotas (atrás da Administração):
//   GET  /api/triagem/naopintura/contagem
//   GET  /api/triagem/naopintura/lista?onde=entrada|site&offset=
//   POST /api/triagem/naopintura/arquivar   { ids:[...] } ou { todas:"entrada" }
//   POST /api/triagem/naopintura/desfazer   { lote }
// ─────────────────────────────────────────────────────────────────────────────

// Expressões do Postgres (ARE): \m = início de palavra, \M = fim de palavra.
const TITULO_NAO = "(manuscri|manoscritt|handschrift|\\mcodex\\M|\\mcodice\\M|\\mfolio\\M|\\mfol\\.|\\mf\\. ?[0-9]+ ?[rv]\\M|" +
  "\\mcharter\\M|oorkonde|urkunde|\\mdocument|\\mmap of\\M|\\mmapa\\M|\\mkaart\\M|landkarte|\\matlas\\M|title page|frontispi|" +
  "photograph|\\mfotograf|\\mphoto\\M|daguerre|postcard|cart[aã]o[- ]postal|ansichtskarte|carte postale|\\mposter\\M|" +
  "newspaper|\\mkrant\\M|zeitung|sheet music|partitur|herbari|specimen|\\mfossil|\\mletter from\\M|\\mbrief (van|an|aan)\\M)";
const TECNICA_NAO = "(engrav|etching|etsing|radierung|eau-forte|[aá]gua-forte|lithogra|litogra|woodcut|wood engraving|" +
  "holzschnitt|houtsnede|xilogra|mezzotint|aquatint|gravure|gravura|\\mprint\\M|\\mprent\\M|kupferstich|\\mdrawing|" +
  "\\mdessin\\M|\\mdesenho|tekening|zeichnung|\\mpen\\M|\\mink\\M|\\mtinta\\M|\\minkt\\M|chalk|crayon|pencil|graphite|" +
  "grafite|charcoal|carv[aã]o|photograph|albumen|gelatin|silver print|cyanotype|\\mbronze|marble|m[aá]rmore|ceramic|" +
  "cer[aâ]mica|porcelain|porcelana|earthenware|stoneware|textile|t[eê]xtil|tapestry|tape[cç]aria|\\mwool\\M|\\mivory|" +
  "marfim|parchment|pergaminho|perkament|vellum|velino|\\mpaper\\M|\\mpapel\\M|\\mpapier\\M)";
const TECNICA_PINTURA = "(\\moil\\M|\\moils\\M|[oó]leo|olieverf|\\m[oö]l\\M|[oö]lfarbe|huile|tempera|t[eê]mpera|acryl|" +
  "acr[ií]lic|canvas|\\mtela\\M|\\mdoek\\M|leinwand|\\mtoile\\M|\\mpanel\\M|\\mpainel\\M|\\mpaneel\\M|fresco|afresco|" +
  "encaustic|enc[aá]ustica)";
// Fontes cujo importador já só traz pintura (filtro de tipo na própria API do museu)
const FONTES_SO_PINTURA = ["aic", "cleveland"];

let colunasCache = null;
async function colunas(pool) {
  if (colunasCache) return colunasCache;
  colunasCache = new Set((await pool.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name='artworks'`)).rows.map((x) => x.column_name));
  return colunasCache;
}

// Fragmentos SQL. p = número do 1º parâmetro livre; devolve { sql, params }.
async function fragmentos(pool, p) {
  const c = await colunas(pool);
  const med = c.has("medium") ? "COALESCE(medium,'')" : "''";
  const tipoIA = c.has("ala_tipo") ? "COALESCE(ala_tipo,'')" : "''";
  const [T, N, P] = [`$${p}`, `$${p + 1}`, `$${p + 2}`];
  const suspeita = `(COALESCE(title,'') ~* ${T}
      OR (${med} ~* ${N} AND NOT ${med} ~* ${P})
      OR ${tipoIA} IN ('desenho','gravura','fotografia','outro'))`;
  // pintura confirmada: a IA olhou e disse pintura, a técnica diz pintura, ou a fonte só traz pintura
  const confirmada = `(${tipoIA} = 'pintura' OR ${med} ~* ${P} OR source = ANY(${`$${p + 3}`}::text[]))`;
  // substring() do Postgres diferencia maiúsculas: compara em minúsculas para mostrar o termo achado
  const motivo = `CASE WHEN COALESCE(title,'') ~* ${T} THEN 'título: ' || substring(lower(COALESCE(title,'')) from ${T})
      WHEN ${tipoIA} IN ('desenho','gravura','fotografia','outro') THEN 'o agente viu: ' || ${tipoIA}
      ELSE 'técnica: ' || substring(lower(${med}) from ${N}) END`;
  return { suspeita, confirmada, motivo, med, params: [TITULO_NAO, TECNICA_NAO, TECNICA_PINTURA, FONTES_SO_PINTURA] };
}

const ENTRADA = `COALESCE(status,'publicada')='rascunho'`;
const NO_SITE = `COALESCE(status,'publicada')='publicada'`;

function montarNaoPintura(app, pool) {
  pool.query(`
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS arquivo_motivo TEXT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS arquivo_lote BIGINT;
    ALTER TABLE artworks ADD COLUMN IF NOT EXISTS status_antes_arquivo TEXT;
  `).then(() => { colunasCache = null; console.log("🧾 Não-pintura — colunas prontas"); })
    .catch((e) => console.log("🧾 Não-pintura — migração:", e.message));

  app.get("/api/triagem/naopintura/contagem", async (req, res) => {
    try {
      const f = await fragmentos(pool, 1);
      const r = await pool.query(
        `SELECT COUNT(*) FILTER (WHERE ${ENTRADA})::int AS entrada,
                COUNT(*) FILTER (WHERE ${NO_SITE})::int AS site
           FROM artworks WHERE ${f.suspeita}`, f.params.slice(0, 3));
      let ultimo = null;
      try {
        const u = await pool.query(`SELECT arquivo_lote AS lote, COUNT(*)::int AS n FROM artworks
                                     WHERE arquivo_motivo='não é pintura' AND status='arquivada' AND arquivo_lote IS NOT NULL
                                     GROUP BY arquivo_lote ORDER BY arquivo_lote DESC LIMIT 1`);
        ultimo = u.rows[0] || null;
      } catch {}
      res.json({ ...r.rows[0], ultimo_lote: ultimo });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/triagem/naopintura/lista", async (req, res) => {
    const onde = req.query.onde === "site" ? NO_SITE : ENTRADA;
    const offset = Math.max(0, parseInt(req.query.offset || "0", 10) || 0);
    try {
      const f = await fragmentos(pool, 2);
      const r = await pool.query(
        `SELECT id, title AS titulo, split_part(COALESCE(artist,''), E'\\n', 1) AS artista, date AS data,
                image_url, ${f.med} AS tecnica, ${f.motivo} AS motivo
           FROM artworks WHERE ${onde} AND ${f.suspeita}
          ORDER BY source, id LIMIT 100 OFFSET $1`, [offset, ...f.params.slice(0, 3)]);
      res.json({ offset, obras: r.rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/triagem/naopintura/arquivar", async (req, res) => {
    const lote = Date.now();
    try {
      const f = await fragmentos(pool, 2);
      let r;
      if (req.body?.todas === "entrada") {
        // tudo o que parece não-pintura e está na Entrada (nunca mexe no site em lote)
        r = await pool.query(
          `UPDATE artworks SET status_antes_arquivo=COALESCE(status,'publicada'), status='arquivada',
                  arquivo_motivo='não é pintura', arquivo_lote=$1
            WHERE ${ENTRADA} AND ${f.suspeita}
              AND NOT EXISTS (SELECT 1 FROM colecao_obras co WHERE co.obra_id=artworks.id)`,
          [lote, ...f.params.slice(0, 3)]);
      } else {
        const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).slice(0, 500);
        if (!ids.length) return res.status(400).json({ error: "nenhuma obra escolhida" });
        r = await pool.query(
          `UPDATE artworks SET status_antes_arquivo=COALESCE(status,'publicada'), status='arquivada',
                  arquivo_motivo='não é pintura', arquivo_lote=$1
            WHERE id = ANY($2::text[]) AND COALESCE(status,'publicada') <> 'arquivada'
              AND NOT EXISTS (SELECT 1 FROM colecao_obras co WHERE co.obra_id=artworks.id)`, [lote, ids]);
      }
      res.json({ ok: true, arquivadas: r.rowCount, lote });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/triagem/naopintura/desfazer", async (req, res) => {
    const lote = parseInt(req.body?.lote, 10);
    if (!lote) return res.status(400).json({ error: "lote obrigatório" });
    try {
      const r = await pool.query(
        `UPDATE artworks SET status=COALESCE(status_antes_arquivo,'rascunho'), arquivo_motivo=NULL, arquivo_lote=NULL
          WHERE arquivo_lote=$1 AND status='arquivada'`, [lote]);
      res.json({ ok: true, restauradas: r.rowCount });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  console.log("🧾 Não-pintura montado — /api/triagem/naopintura");
}

module.exports = { montarNaoPintura, fragmentos, TITULO_NAO, TECNICA_NAO, TECNICA_PINTURA };
