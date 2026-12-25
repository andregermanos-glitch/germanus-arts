// server/guiado.js — Acervo Guiado · GERMANUS.Art
// ─────────────────────────────────────────────────────────────────────────────
// O visitante começa por uma obra e, a cada escolha, recebe outras quatro. O caminho é dele.
//
//   GET  /api/guiado/aberturas        as obras de partida (server/guiado/aberturas.json)
//   POST /api/guiado/seguir           quatro obras para continuar um caminho
//   GET  /guiado-uso                  painel do uso (senha do /admin)
//
// O cálculo está em server/guiado/motor.js e não chama IA. Só entram obras que estão hoje
// numa sala de alguma ala (arquivadas e "só na busca" ficam de fora sozinhas).
//
// O USO COLETIVO: cada rodada vira uma linha em guiado_rodadas — a obra em que a pessoa está,
// as quatro oferecidas e a escolhida. Não guarda IP, navegador, cookie nem nome. "sessao" é um
// código sorteado a cada caminho, que some quando a página fecha: serve só para ligar as rodadas
// do mesmo caminho. Robôs e o próprio André (cookie germ_dono) são separados por classe.
// Com pelo menos 10 ofertas de uma mesma passagem, a proporção de escolhas passa a mexer na nota
// dela, entre 0,75 e 1,35. A curadoria continua mandando; o uso só ajusta.
//
// COMO LIGAR (já está no server.js, ANTES do app.get("*")):
//     require("./guiado").montarGuiado(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { criarMotor } = require("./guiado/motor");
const { sequenciaDaAla, mapRow } = require("./galeria");
const { ehRobo } = require("./visitas");

const PASTA = path.join(__dirname, "guiado");
// Nu Feminino ("nudes") fica fora das sugestões até a decisão sobre idade mínima: aqui a obra é
// oferecida a quem não a procurou. Para incluir, basta acrescentar "nudes" à lista.
const ALAS = ["retratos", "pessoas_reais", "historico", "perspectiva", "objetos", "lugares", "natureza", "familiar",
              "esoterico", "sacro", "arquitetura", "povo", "luz_sol", "cores", "cidades", "fase", "femininas"];
const DEZ_MIN = 10 * 60 * 1000;
const MIN_PASSAGEM = 10, MIN_OBRA = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let motor = null, versao = "";
function carregar() {
  if (motor) return motor;
  const ler = f => JSON.parse(fs.readFileSync(path.join(PASTA, f), "utf8"));
  const teia = ler("teia.json");
  versao = teia.versao || "g1";
  motor = criarMotor(teia, ler("visual.json"));
  return motor;
}

// ─── Obras no ar: as que estão em alguma sala agora ──────────────────────────
let noAr = null, noArEm = 0, buscando = null;
async function obrasNoAr(pool) {
  if (noAr && Date.now() - noArEm < DEZ_MIN) return noAr;
  if (!buscando) buscando = (async () => {
    const s = new Set();
    for (const a of ALAS) for (const o of (await sequenciaDaAla(pool, a, false)).seq) s.add(o.id);
    noAr = s; noArEm = Date.now();
    return s;
  })().finally(() => { buscando = null; });
  return noAr || buscando; // com lista antiga na mão, responde já e renova por trás
}

// ─── Aprendizado do uso ──────────────────────────────────────────────────────
let passagens = new Map(), obras = new Map(), usoEm = 0;
const ajuste = (escolhas, ofertas) => Math.min(1.35, Math.max(.75, .5 + .5 * ((escolhas + 5) / (ofertas + 20)) / .25));
async function lerUso(pool) {
  if (Date.now() - usoEm < DEZ_MIN) return;
  usoEm = Date.now();
  try {
    const r = await pool.query(`
      SELECT de, o AS para, COUNT(*)::int AS ofertas, COUNT(*) FILTER (WHERE escolha = o)::int AS escolhas
        FROM guiado_rodadas, unnest(opcoes) AS o
       WHERE classe = 'pessoa' AND respondida
       GROUP BY de, o`);
    const P = new Map(), T = new Map();
    for (const x of r.rows) {
      if (x.ofertas >= MIN_PASSAGEM) P.set(x.de + ">" + x.para, ajuste(x.escolhas, x.ofertas));
      const t = T.get(x.para) || { o: 0, e: 0 }; t.o += x.ofertas; t.e += x.escolhas; T.set(x.para, t);
    }
    passagens = P;
    obras = new Map([...T].filter(([, t]) => t.o >= MIN_OBRA).map(([id, t]) => [id, Math.sqrt(ajuste(t.e, t.o))]));
  } catch (e) { console.log("🧭 Guiado — uso:", e.message); }
}

// ─── Freio simples: 150 pedidos a cada 10 min por endereço (só em memória) ───
const pedidos = new Map();
function demais(req) {
  const l = String(req.headers["x-forwarded-for"] || "").split(",").map(x => x.trim()).filter(Boolean);
  const ip = l.length ? l[l.length - 1] : String(req.socket.remoteAddress || "");
  const agora = Date.now(), p = pedidos.get(ip);
  if (pedidos.size > 5000) pedidos.clear();
  if (!p || agora - p.em > DEZ_MIN) { pedidos.set(ip, { em: agora, n: 1 }); return false; }
  return ++p.n > 150;
}

const classeDe = req => /(?:^|;\s*)germ_dono=1/.test(req.headers.cookie || "") ? "dono"
  : ehRobo(String(req.headers["user-agent"] || ""), req.body && req.body.w === "1" ? "1" : "") ? "robo" : "pessoa";
const lista = (v, max) => Array.isArray(v) ? v.filter(x => typeof x === "string" && x.length < 200).slice(-max) : [];
const idiomaDe = v => ["en", "fr", "es", "pt", "it", "de"].includes(v) ? v : "??";

async function fichas(pool, ids) {
  const r = await pool.query(`SELECT * FROM artworks WHERE id = ANY($1::text[])`, [ids]);
  const m = new Map(r.rows.map(x => [x.id, x]));
  return ids.map(id => m.get(id)).filter(Boolean).map(mapRow);
}

function montarGuiado(app, pool) {
  pool.query(`
    CREATE TABLE IF NOT EXISTS guiado_rodadas (
      id         UUID PRIMARY KEY,
      dia        DATE     NOT NULL,
      sessao     UUID     NOT NULL,
      n          SMALLINT NOT NULL,            -- quantas obras o caminho já tinha
      de         TEXT     NOT NULL,            -- a obra em que a pessoa está
      opcoes     TEXT[]   NOT NULL,
      papeis     TEXT[]   NOT NULL,            -- a vaga que cada uma ocupou no cálculo
      motivos    TEXT[]   NOT NULL,            -- o motivo escrito na página ("" = nenhum)
      respondida BOOLEAN  NOT NULL DEFAULT false,
      escolha    TEXT,                         -- vazio + respondida = pediu outras quatro
      segundos   SMALLINT,
      lente      TEXT,
      classe     TEXT     NOT NULL,            -- pessoa | robo | dono
      idioma     TEXT     NOT NULL,
      versao     TEXT     NOT NULL
    );
    CREATE INDEX IF NOT EXISTS guiado_rodadas_de ON guiado_rodadas (de);
    CREATE INDEX IF NOT EXISTS guiado_rodadas_dia ON guiado_rodadas (dia)`)
    .then(() => console.log("🧭 Acervo Guiado — tabela pronta"))
    .catch(e => console.log("🧭 Acervo Guiado — migração:", e.message));

  app.get("/api/guiado/aberturas", async (req, res) => {
    try {
      const M = carregar(), ar = await obrasNoAr(pool);
      const ids = JSON.parse(fs.readFileSync(path.join(PASTA, "aberturas.json"), "utf8")).map(x => x.id)
        .filter(id => ar.has(id) && M.idx.has(id));
      res.json({ obras: await fichas(pool, ids) });
    } catch (e) { console.log("🧭 Guiado:", e.message); res.status(500).json({ error: "indisponível" }); }
  });

  app.post("/api/guiado/seguir", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      if (demais(req)) return res.status(429).json({ error: "muitos pedidos" });
      const M = carregar(), b = req.body || {}, ar = await obrasNoAr(pool);
      lerUso(pool);

      // 1. a resposta à rodada anterior: qual das quatro foi escolhida, ou nenhuma
      const a = b.resposta;
      if (a && UUID.test(a.rodada || "")) {
        const esc = typeof a.escolha === "string" ? a.escolha : null;
        const seg = Math.max(0, Math.min(3600, parseInt(a.segundos, 10) || 0));
        pool.query(`UPDATE guiado_rodadas SET respondida = true, escolha = $2, segundos = $3
                     WHERE id = $1 AND NOT respondida AND ($2::text IS NULL OR $2 = ANY(opcoes))`, [a.rodada, esc, seg])
          .catch(e => console.log("🧭 Guiado — resposta:", e.message));
      }

      // 2. o caminho até aqui
      const cam = lista(b.caminho, 60), E = cam.map(id => M.idx.get(id)).filter(k => k !== undefined).slice(-12);
      if (!E.length) return res.status(400).json({ error: "caminho vazio" });
      const vistas = new Set([...lista(b.vistas, 600), ...cam].map(id => M.idx.get(id)).filter(k => k !== undefined));
      const R = lista(b.recusadas, 60).map(id => M.idx.get(id)).filter(k => k !== undefined).map(k => ({ k, f: .5 }));
      const u = E[E.length - 1], de = M.id(u);

      // 3. a lente: só este pintor, ou só esta época
      const conta = L => L.reduce((s, k) => s + (ar.has(M.id(k)) && !vistas.has(k) ? 1 : 0), 0);
      const irmas = M.pintor[u] ? conta(M.porPintor.get(M.pintor[u])) : 0;
      let lente = null, rot = null;
      if (b.lente === "pintor" && M.pintor[u]) { lente = { pintor: M.pintor[u] }; rot = "pintor"; }
      if (b.lente && Number.isInteger(b.lente.de) && Number.isInteger(b.lente.ate)) {
        lente = { de: b.lente.de, ate: Math.min(b.lente.ate, b.lente.de + 60) }; rot = `${lente.de}-${lente.ate}`;
      }

      const op = M.opcoes({ E, R, vistas, lente, nulos: Math.max(0, Math.min(5, parseInt(b.nulos, 10) || 0)),
        pode: k => ar.has(M.id(k)),
        fator: k => (passagens.get(de + ">" + M.id(k)) || 1) * (obras.get(M.id(k)) || 1) });
      const motivos = op.map(o => M.motivo(E, o.k, o.papel) || "");
      const ids = op.map(o => M.id(o.k)), rodada = crypto.randomUUID();
      const sessao = UUID.test(b.sessao || "") ? b.sessao : crypto.randomUUID();

      const obrasOp = (await fichas(pool, ids)).map(o => ({ ...o, motivo: motivos[ids.indexOf(o.id)] }));
      if (ids.length) pool.query(`
        INSERT INTO guiado_rodadas (id, dia, sessao, n, de, opcoes, papeis, motivos, lente, classe, idioma, versao)
        VALUES ($1, (NOW() AT TIME ZONE 'America/Sao_Paulo')::date, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [rodada, sessao, Math.min(cam.length, 999), de, ids, op.map(o => o.papel), motivos, rot, classeDe(req), idiomaDe(b.idioma), versao])
        .catch(e => console.log("🧭 Guiado — registro:", e.message));

      const y = M.ano[u], d = y ? Math.floor(y / 10) * 10 : null;
      res.json({ rodada, obras: obrasOp,
        lentes: { pintor: irmas >= 4 ? irmas : 0, epoca: d ? { de: d - 5, ate: d + 14 } : null } });
    } catch (e) { console.log("🧭 Guiado:", e.message); res.status(500).json({ error: "indisponível" }); }
  });

  // ─── Painel (senha do /admin; ver a lista PAGINAS em admin.js) ─────────────
  app.get("/guiado-uso", async (req, res) => {
    try {
      const dias = Math.max(1, Math.min(365, parseInt(req.query.dias, 10) || 30));
      const F = `classe = 'pessoa' AND dia > (NOW() AT TIME ZONE 'America/Sao_Paulo')::date - $1::int`;
      const q = async sql => (await pool.query(sql, [dias])).rows;
      const [t] = await q(`SELECT COUNT(*)::int AS rodadas, COUNT(DISTINCT sessao)::int AS caminhos,
          COUNT(*) FILTER (WHERE respondida)::int AS respondidas, COUNT(escolha)::int AS escolhas FROM guiado_rodadas WHERE ${F}`);
      const [m] = await q(`SELECT ROUND(AVG(m), 1) AS media, COUNT(*) FILTER (WHERE m >= 5)::int AS longos
          FROM (SELECT MAX(n + (escolha IS NOT NULL)::int) AS m FROM guiado_rodadas WHERE ${F} GROUP BY sessao) x`);
      const papeis = await q(`SELECT p AS papel, COUNT(*)::int AS ofertas, COUNT(*) FILTER (WHERE escolha = o)::int AS escolhas
          FROM guiado_rodadas, unnest(opcoes, papeis) AS u(o, p) WHERE ${F} AND respondida GROUP BY p ORDER BY 3 DESC`);
      const motivos = await q(`SELECT m AS motivo, COUNT(*)::int AS ofertas, COUNT(*) FILTER (WHERE escolha = o)::int AS escolhas
          FROM guiado_rodadas, unnest(opcoes, motivos) AS u(o, m) WHERE ${F} AND respondida AND m <> '' GROUP BY m ORDER BY 3 DESC`);
      const pares = await q(`SELECT a.title AS de, b.title AS para, x.ofertas, x.escolhas FROM (
          SELECT de, o AS para, COUNT(*)::int AS ofertas, COUNT(*) FILTER (WHERE escolha = o)::int AS escolhas
            FROM guiado_rodadas, unnest(opcoes) AS o WHERE ${F} AND respondida GROUP BY de, o) x
          JOIN artworks a ON a.id = x.de JOIN artworks b ON b.id = x.para WHERE x.escolhas > 0 ORDER BY x.escolhas DESC, x.ofertas LIMIT 30`);
      const inicios = await q(`SELECT a.title AS obra, COUNT(DISTINCT g.sessao)::int AS n FROM guiado_rodadas g JOIN artworks a ON a.id = g.de
          WHERE ${F} AND g.n = 1 GROUP BY a.title ORDER BY 2 DESC LIMIT 24`);
      const h = s => String(s ?? "").replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";");
      const pc = (a, b) => b ? Math.round(100 * a / b) + "%" : "—";
      const NOME = { estrita: "Mesmo assunto", contexto: "Contexto", salto: "Parecida, de outra ala", descoberta: "Pouco mostrada", lente: "Pintor ou época" };
      const MOT = { pintor: "Mesma autoria", tema: "Mesmo assunto", cena: "Mesma cena", estacao: "Mesma estação", hora: "Mesma hora do dia", luz: "Mesma luz",
        clima: "Mesmo clima", detalhe: "Um detalhe em comum", contexto: "Mesmo contexto", olhar: "Mesmo olhar", escola: "Mesma escola", desvio: "Um desvio",
        rara: "Pouco vista", retoma: "Retoma o caminho", vizinho: "Assunto vizinho", imagem: "Imagem parecida" };
      const tab = (cab, linhas) => linhas.length
        ? `<div class="rol"><table><tr>${cab.map(c => `<th>${c}</th>`).join("")}</tr>${linhas.map(l => `<tr>${l.map(c => `<td>${h(c)}</td>`).join("")}</tr>`).join("")}</table></div>`
        : `<p class="m">Ainda sem dados neste período.</p>`;
      res.send(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acervo Guiado — uso</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0;padding:22px;color:#1b1b1b;background:#fff}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px}.m{color:#666;margin:0}.n{display:flex;flex-wrap:wrap;gap:22px;margin:18px 0}.n b{display:block;font-size:26px}.rol{overflow-x:auto}table{border-collapse:collapse}td,th{text-align:left;padding:6px 16px 6px 0;border-bottom:1px solid #eee;vertical-align:top}th{font-weight:600;color:#555}a{color:#1c5fb0}</style>
<h1>Acervo Guiado</h1><p class="m">Só pessoas, últimos ${dias} dias. Suas visitas e as de robôs ficam de fora. <a href="?dias=7">7</a> · <a href="?dias=30">30</a> · <a href="?dias=365">365 dias</a></p>
<div class="n"><span><b>${t.caminhos}</b>caminhos</span><span><b>${t.escolhas}</b>escolhas</span><span><b>${pc(t.escolhas, t.respondidas)}</b>das rodadas respondidas com escolha</span><span><b>${m.media ?? "—"}</b>obras por caminho</span><span><b>${m.longos ?? 0}</b>caminhos com 5 obras ou mais</span></div>
<h2>O que as pessoas escolhem</h2>${tab(["Origem", "Oferecidas", "Escolhidas", "Taxa"], papeis.map(p => [NOME[p.papel] || p.papel, p.ofertas, p.escolhas, pc(p.escolhas, p.ofertas)]))}
<h2>Que motivo convence</h2>${tab(["Motivo na página", "Oferecidas", "Escolhidas", "Taxa"], motivos.map(p => [MOT[p.motivo] || p.motivo, p.ofertas, p.escolhas, pc(p.escolhas, p.ofertas)]))}
<h2>Por onde começam</h2>${tab(["Obra", "Caminhos"], inicios.map(i => [i.obra, i.n]))}
<h2>Passagens mais escolhidas</h2>${tab(["De", "Para", "Oferecida", "Escolhida"], pares.map(p => [p.de, p.para, p.ofertas, p.escolhas]))}</html>`);
    } catch (e) { res.status(500).send("Erro: " + String(e.message).replace(/</g, "&lt;")); }
  });

  // Aquecimento: lê os arquivos e a lista de obras no ar depois que o site já abriu
  setTimeout(() => { try { carregar(); obrasNoAr(pool).then(s => console.log(`🧭 Acervo Guiado — ${s.size} obras no ar`)).catch(() => {}); } catch (e) { console.log("🧭 Guiado:", e.message); } }, 20000).unref?.();
  console.log("🧭 Acervo Guiado montado — /guiado, /guiado-uso");
}

module.exports = { montarGuiado, ajuste };
