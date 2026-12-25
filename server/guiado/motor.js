// server/guiado/motor.js — o motor do Acervo Guiado · GERMANUS.Art
// ─────────────────────────────────────────────────────────────────────────────
// Dado um caminho de obras já escolhidas, propõe quatro para seguir. Usa três coisas:
//
//   ESTRITA    a obra divide com o caminho o mesmo assunto, gesto, objeto, corpo, natureza ou hora
//   CONTEXTO   divide história, fé, lugar, escola ou época, ou chega por uma ponte da teia
//   IMAGEM     parece com o caminho aos olhos (96 números por obra, tirados do CLIP uma única vez)
//
// Os pesos vieram de 203 escolhas do curador (dez/2026). Nada aqui chama IA: é conta feita
// na hora, em memória, sobre dois arquivos (teia.json e visual.json).
//
// Cada rodada: duas opções estritas, uma de contexto e um desvio (parecida aos olhos, mas de outra
// ala, ou uma obra pouco mostrada). As quatro procuram alas diferentes e não podem se parecer
// demais entre si: quem olha precisa ter uma escolha de verdade a fazer.
// ─────────────────────────────────────────────────────────────────────────────

const PESO = { ideia: 2.46, estrita: 3.06, contexto: 0.9, caminho: 1.1, ultima: 0.8 };
// peso de cada grupo de ilhas (a ordem é a de teia.sec, mais as palavras dos títulos)
const GRUPO = [1, 1, .9, .9, .8, 1.2, 1.1, .6, .35, .4, 1.15, .38];
const PARA = /^(with|from|after|before|their|called|known|between|near|over|into|through|portret|retrato|portrait|study|view|scene|said|wife|van|voor|door|naar|avec|dans|pour|della|delle|john|james|william|george|thomas|charles|henry|johannes|willem|hendrik|pieter|cornelis|jacob|mevrouw|untitled|titulo|second|first|three|two|four|also|sketch|estudo|para|sobre|november|unknown|jean|louis|pierre|jan|mrs|miss|lady|sir|captain|robert|samuel|elizabeth|anna|jose|josef|jozef|joseph|giuseppe)$/;
const liso = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const chavePintor = a => {
  const k = liso(String(a || "").split("(")[0]).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  return !k || /^(unknown|anonym|anonim|desconhecid|autor)/.test(k) ? null : k;
};

function criarMotor(teia, vis) {
  const O = teia.o, n = O.length, N = teia.n.slice(), dm = vis.d;
  const idx = new Map(O.map((o, k) => [o[0], k]));
  const pintor = O.map(o => chavePintor(o[2]));
  const ano = O.map(o => { const m = /1[2-9]\d\d/.exec(o[3] || ""); return m ? +m[0] : null; });
  const ala = O.map(o => o[4]);
  const porPintor = new Map(); pintor.forEach((p, k) => { if (p) (porPintor.get(p) || porPintor.set(p, []).get(p)).push(k); });

  // palavras raras dos títulos entram como ilhas pequenas, de peso baixo
  const IL = O.map(o => o[5].slice()), PA = new Map();
  const AP = { jesus: "christ", cristo: "christ", maria: "mary", marie: "mary", virgem: "virgin" };
  O.forEach((o, k) => { for (let w of new Set(liso(o[1]).match(/[a-z]{4,}/g) || [])) { w = AP[w] || w; (PA.get(w) || PA.set(w, new Set()).get(w)).add(k); } });
  for (const [w, s] of PA) if (s.size > 2 && s.size < 70 && !PARA.test(w)) { N.push([w, 11, 0]); s.forEach(k => IL[k].push(N.length - 1)); }

  const viz = N.map(() => []), firme = new Set();
  teia.l.forEach(([a, b, c]) => { viz[a].push(b); viz[b].push(a); if (c) { firme.add(a + "-" + b); firme.add(b + "-" + a); } });
  const tam = N.map(() => 0); IL.forEach(l => l.forEach(m => tam[m]++));
  const idf = N.map((m, i) => Math.log(n / (tam[i] + 4)) * GRUPO[m[1]]);
  const ehEstrita = m => N[m][1] <= 5, ehContexto = m => N[m][1] >= 6 && N[m][1] <= 8;

  // d: as ilhas da obra. w: também as que uma ponte liga a elas
  const VE = IL.map(l => {
    const d = new Map(), w = new Map(); let s = 0;
    for (const m of l) { d.set(m, idf[m]); w.set(m, idf[m]); }
    for (const m of l) for (const q of viz[m]) { const x = idf[m] * (firme.has(m + "-" + q) ? .6 : .45 / Math.sqrt(viz[m].length)); w.set(q, Math.max(w.get(q) || 0, x)); }
    for (const x of w.values()) s += x * x; s = Math.sqrt(s + 6) || 1;
    for (const M of [d, w]) for (const [q, x] of M) M.set(q, x / s);
    return { d, w };
  });

  // imagem
  const bruto = Buffer.from(vis.b, "base64"), U = new Float32Array(n * dm);
  for (let k = 0; k < n; k++) {
    let z = 0; for (let j = 0; j < dm; j++) { const v = bruto.readInt8(k * dm + j); U[k * dm + j] = v; z += v * v; }
    z = Math.sqrt(z) || 1; for (let j = 0; j < dm; j++) U[k * dm + j] /= z;
  }
  const par = (a, b) => { let z = 0; for (let j = 0; j < dm; j++) z += U[a * dm + j] * U[b * dm + j]; return z; };

  // quantas vezes cada obra já foi oferecida (a vaga da obra pouco mostrada começa pelas menores)
  const vezes = Float32Array.from(O, (_, k) => (vis.v && vis.v[k]) || 0);

  function perfil(E, R) {
    const T = E.length, P = new Map(), qt = new Map(), D = new Map(), C = new Map(), W = new Map();
    E.forEach((k, i) => {
      const r = .65 + .35 * (i + 1) / T;
      VE[k].w.forEach((x, m) => {
        P.set(m, (P.get(m) || 0) + x * r);
        const dir = VE[k].d.has(m);
        if (dir) qt.set(m, (qt.get(m) || 0) + 1);
        const G = dir ? (ehEstrita(m) ? D : ehContexto(m) ? C : null) : W;
        if (G) G.set(m, (G.get(m) || 0) + x * r / T);
      });
    });
    for (const [m, q] of qt) if (q > 1) P.set(m, P.get(m) * Math.pow(q, .7));
    // recusa pesa menos que escolha, e quase nada numa ilha que o caminho já repetiu
    const re = new Map(); R.forEach(({ k, f }) => VE[k].d.forEach((x, m) => re.set(m, (re.get(m) || 0) + x * f)));
    for (const [m, x] of re) { const q = qt.get(m) || 0; P.set(m, (P.get(m) || 0) - Math.min(1.2, x * .3) * (q > 1 ? .15 : q ? .4 : 1)); }
    let s = 0; for (const x of P.values()) if (x > 0) s += x * x;
    const freq = {}; E.forEach(k => freq[ala[k]] = (freq[ala[k]] || 0) + 1 / T);
    const q = new Float32Array(dm); let w = 0;
    E.forEach((k, i) => { const r = .4 + .6 * (i + 1) / T; w += r; for (let j = 0; j < dm; j++) q[j] += U[k * dm + j] * r; });
    for (let j = 0; j < dm; j++) q[j] /= w;
    return { P, f: Math.sqrt(s) || 1, D, C, W, freq, q, u: E[T - 1] };
  }
  const soma = (G, k, f) => { let s = 0; VE[k].d.forEach((x, m) => { if (!f || f(m)) s += (G.get(m) || 0) * x; }); return s; };
  function medir(p, k) {
    let i = 0; for (const [m, x] of VE[k].w) i += (p.P.get(m) || 0) * x;
    let c = 0; for (let j = 0; j < dm; j++) c += p.q[j] * U[k * dm + j];
    const e = soma(p.D, k, ehEstrita), ct = soma(p.C, k, ehContexto) + soma(p.W, k), id = i / p.f + .1 * (p.freq[ala[k]] || 0), ul = par(p.u, k);
    return { k, e, ct, c, ul, s: PESO.ideia * id + PESO.estrita * e + PESO.contexto * ct + PESO.caminho * c + PESO.ultima * ul };
  }

  // E: caminho (índices). R: recusadas [{k,f}]. vistas: tudo o que já apareceu. pode(k): está no ar hoje.
  // fator(k): aprendizado do uso coletivo (1 = neutro). lente: { pintor } ou { de, ate }.
  function opcoes({ E, R = [], vistas = new Set(), nulos = 0, pode = () => true, fator = () => 1, lente = null, sorte = Math.random }) {
    const p = perfil(E, R), dentro = lente && lente.pintor ? new Set(porPintor.get(lente.pintor) || []) : null;
    const M = [];
    for (let k = 0; k < n; k++) {
      if (vistas.has(k) || E.includes(k) || !pode(k)) continue;
      if (dentro && !dentro.has(k)) continue;
      if (lente && lente.de && !(ano[k] >= lente.de && ano[k] <= lente.ate)) continue;
      const m = medir(p, k); m.s *= fator(k); M.push(m);
    }
    const S = [];
    const fora = k => S.some(r => r.k === k || (!dentro && pintor[r.k] && pintor[r.k] === pintor[k]) || O[r.k][1] === O[k][1] || par(r.k, k) > .96)
      || E.some(e => par(e, k) > .96 || (pintor[e] && pintor[e] === pintor[k] && O[e][1] === O[k][1]));
    // variedade: nem parecida demais com as já escolhidas, nem (quando se pede) de uma ala já presente
    const PERTO = .8, junto = k => S.some(r => par(r.k, k) > PERTO), repete = k => S.some(r => ala[r.k] === ala[k]);
    const tira = (L, q, papel, nota = m => m.s, extra = null) => {
      const T = []; for (const m of L) { if (!fora(m.k) && !(extra && extra(m.k))) T.push(m); if (T.length >= q) break; }
      if (!T.length) return false;
      const min = nota(T[T.length - 1]), W = T.map(m => nota(m) - min + .15), tot = W.reduce((a, b) => a + b, 0);
      let z = sorte() * tot, i = 0; while (i < T.length - 1 && (z -= W[i]) > 0) i++;
      S.push({ k: T[i].k, papel }); return true;
    };
    const Q = 2 + 2 * nulos, porNota = [...M].sort((a, b) => b.s - a.s), aqui = ala[p.u];
    if (lente) { while (S.length < 4 && tira(porNota, Q + 1, "lente")); }
    else {
      const est = porNota.filter(m => m.e > .02);
      // a segunda estrita passa antes pela imagem: entre as 80 mais parecidas, a de maior nota. Foi o que o curador mais aceitou às cegas
      const perto = [...M].sort((a, b) => b.c - a.c).slice(0, 80 + 60 * nulos).sort((a, b) => b.s - a.s);
      tira(est, Q, "estrita") || tira(porNota, Q, "estrita");
      tira(perto, Q, "estrita", undefined, junto) || tira(perto, Q, "estrita") || tira(porNota, Q + 1, "estrita");
      // contexto: outro assunto, com história, lugar, escola ou ponte em comum, e que combine aos olhos
      const nc = m => m.ct * 3 + m.c + .35 * m.ul, cx = M.filter(m => m.e <= .02 && m.ct > .03).sort((a, b) => nc(b) - nc(a));
      const ni = m => m.c + m.ul * .5, imagem = M.filter(m => ala[m.k] !== aqui).sort((a, b) => ni(b) - ni(a));
      const outra = k => junto(k) || repete(k);
      tira(cx.slice(0, 400), Q + 2, "contexto", nc, outra) || tira(cx, Q + 2, "contexto", nc, junto) || tira(imagem, Q + 1, "salto", ni, junto);
      // o desvio
      if (sorte() < .3) { const L = est.filter(m => m.c > .25 && ala[m.k] !== aqui).slice(0, 1500).sort((a, b) => vezes[a.k] - vezes[b.k]).slice(0, 60).sort((a, b) => b.s - a.s); tira(L, 3, "descoberta", undefined, outra); }
      if (S.length < 4) tira(imagem.slice(0, 1500), Q + 1, "salto", ni, outra);
      while (S.length < 4 && (tira(imagem, 20, "salto", ni) || tira(est, Q + 3, "estrita") || tira(porNota, 20, "estrita")));
    }
    S.forEach(r => { vezes[r.k]++; });
    for (let i = S.length - 1; i > 0; i--) { const j = Math.floor(sorte() * (i + 1)); [S[i], S[j]] = [S[j], S[i]]; }
    return S;
  }
  // ─── O motivo ───────────────────────────────────────────────────────────────
  // Por que a obra k aparece depois do caminho E, numa palavra-chave que a página traduz. Só diz
  // o que a teia registra: a ilha mais forte que as duas dividem. Sem ilha, fala da imagem.
  const SEC = ["tema", "cena", "tema", "tema", "clima", "detalhe", "contexto", "olhar", "escola", "contexto", "tema"];
  const HORA = { "Neve e inverno": "estacao", Outono: "estacao", Primavera: "estacao", "Verão": "estacao",
                 "Fim de tarde": "hora", "Noite e luar": "hora", "Manhã": "hora", Amanhecer: "hora", "Luz de vela": "luz" };
  function comum(a, b) {
    let top = 0, m = -1; VE[a].d.forEach((x, q) => { const y = VE[b].d.get(q); if (y && N[q][1] < 11 && x * y > top) { top = x * y; m = q; } });
    return m < 0 ? null : HORA[N[m][0]] || SEC[N[m][1]];
  }
  function motivo(E, k, papel) {
    const u = E[E.length - 1];
    if (papel === "lente") return comum(u, k);
    if (papel === "salto") return "desvio";
    if (papel === "descoberta") return "rara";
    if (pintor[u] && pintor[u] === pintor[k]) return "pintor";
    const c = comum(u, k); if (c) return c;
    if (E.slice(0, -1).some(e => (pintor[e] && pintor[e] === pintor[k]) || comum(e, k))) return "retoma";
    if (papel === "contexto") for (const q of VE[k].d.keys()) if (VE[u].w.has(q) && N[q][1] < 11) return "vizinho";
    return "imagem";
  }
  return { motivo, n, idx, id: k => O[k][0], ano, pintor, porPintor, ala, par, perfil, medir, opcoes, alas: teia.al, nomes: N, VE };
}

module.exports = { criarMotor, chavePintor };
