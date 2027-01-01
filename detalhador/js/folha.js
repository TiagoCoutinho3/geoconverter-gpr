// Monta a folha A4 (retrato) de um lote como lista de primitivas em mm (y para cima).
// Medidas lidas do layout padrão L1-Q13 (cantos relativos ao canto inferior esquerdo da folha).
import { textoConfrontante } from './lotes.js';

export const A4 = { w: 210, h: 297 };
export const QUADRO_PLANTA = { x0: 1.845, y0: 92.138, x1: 206.685, y1: 291.159 };
export const QUADRO_CROQUI = { x0: 24.107, y0: 31.184, x1: 202.159, y1: 92.138 };
const LEG = { x0: 24.107, y0: 1.184, x1: 202.159, y1: 31.184, xc: 158.319 };
export const ESCALAS = [25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 600, 750, 1000, 1500, 2000, 3000, 5000];

const PI = Math.PI;
const fmt = (v, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtArea = v => fmt(v) + ' m²';
const pad2 = s => (/^\d$/.test(s) ? '0' + s : s);

// ---------- geometria auxiliar ----------
function clipSeg(x0, y0, x1, y1, q) { // Liang-Barsky no retângulo q
  let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0;
  const p = [-dx, dx, -dy, dy], r = [x0 - q.x0, q.x1 - x0, y0 - q.y0, q.y1 - y0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (r[i] < 0) return null; }
    else {
      const t = r[i] / p[i];
      if (p[i] < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
      else { if (t < t0) return null; if (t < t1) t1 = t; }
    }
  }
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
}
const dentroQ = (x, y, q, m = 0) => x >= q.x0 + m && x <= q.x1 - m && y >= q.y0 + m && y <= q.y1 - m;

// polilinha (pts) -> segmentos recortados no quadro, em lista plana
function segsDaPoli(pts, q, fechada, saida) {
  const n = fechada ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const c = clipSeg(a[0], a[1], b[0], b[1], q);
    if (c) saida.push(c[0], c[1], c[2], c[3]);
  }
}

// hachura (linhas paralelas) dentro de um polígono qualquer
function hachura(poly, angulo, esp) {
  const ca = Math.cos(-angulo), sa = Math.sin(-angulo);
  const R = poly.map(p => [p[0] * ca - p[1] * sa, p[0] * sa + p[1] * ca]);
  let ymin = Infinity, ymax = -Infinity;
  for (const p of R) { ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); }
  const out = [], cb = Math.cos(angulo), sb = Math.sin(angulo);
  for (let y = Math.ceil(ymin / esp) * esp; y <= ymax; y += esp) {
    const xs = [];
    for (let i = 0; i < R.length; i++) {
      const a = R[i], b = R[(i + 1) % R.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2)
      out.push(xs[k] * cb - y * sb, xs[k] * sb + y * cb, xs[k + 1] * cb - y * sb, xs[k + 1] * sb + y * cb);
  }
  return out;
}

// texto legível (nunca de cabeça para baixo): devolve ângulo em graus
function angLegivel(rad) {
  let d = rad * 180 / PI; d = ((d % 360) + 360) % 360;
  return d > 90 && d <= 270 ? d - 180 : d > 270 ? d - 360 : d;
}
// posiciona um texto centralizado em (cx,cy) com ângulo a (graus), altura h
function textoCentro(P, s, cx, cy, h, aDeg, extra = {}) {
  const a = aDeg * PI / 180;
  const bx = cx + Math.sin(a) * h / 2, by = cy - Math.cos(a) * h / 2; // baseline do centro
  P.push({ k: 'text', x: bx, y: by, s, h, rot: aDeg, ancora: 'c', ...extra });
}

// quebra de linha por largura
function quebrar(s, larg, h, medir) {
  const pal = s.split(/\s+/), linhas = []; let at = '';
  for (const p of pal) {
    const t = at ? at + ' ' + p : p;
    if (at && medir(t, h) > larg) { linhas.push(at); at = p; } else at = t;
  }
  if (at) linhas.push(at);
  return linhas;
}

// ---------- croqui ----------
// Prepara (uma vez) a base do croqui: linhas do loteamento, rotação e escala.
export function prepararCroqui(det, op, croquiPolis) {
  const q = QUADRO_CROQUI;
  // polilinhas do loteamento (modelo)
  const polis = croquiPolis;
  // ângulo dominante (múltiplo de 90°)
  const hist = new Float64Array(180);
  for (const pl of polis) for (let i = 0; i + 1 < pl.length; i++) {
    const dx = pl[i + 1][0] - pl[i][0], dy = pl[i + 1][1] - pl[i][1], L = Math.hypot(dx, dy);
    if (L < 1) continue;
    let a = Math.atan2(dy, dx) * 180 / PI; a = ((a % 90) + 90) % 90;
    hist[Math.min(179, Math.floor(a * 2))] += L;
  }
  let melhor = 0; for (let i = 1; i < 180; i++) if (hist[i] > hist[melhor]) melhor = i;
  const alfa = (melhor + 0.5) / 2; // 0..90
  const fit = (th) => {
    const c = Math.cos(th), s = Math.sin(th);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const pl of polis) for (const p of pl) {
      const x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const w = q.x1 - q.x0, h = q.y1 - q.y0, m = 0.92;
    const esc = Math.min(w * m / Math.max(x1 - x0, 1e-6), h * m / Math.max(y1 - y0, 1e-6));
    return { th, esc, x0, y0, x1, y1 };
  };
  let th;
  if (op.croquiAngulo === 'auto' || op.croquiAngulo === '' || op.croquiAngulo == null) {
    const base = -alfa * PI / 180;
    const cands = [0, 1, 2, 3].map(k => fit(base + k * PI / 2));
    const maxE = Math.max(...cands.map(c => c.esc));
    // entre os que cabem quase tão bem quanto o melhor, o de menor giro
    const bons = cands.filter(c => c.esc >= maxE * 0.99);
    bons.sort((a, b) => Math.abs(Math.atan2(Math.sin(a.th), Math.cos(a.th))) - Math.abs(Math.atan2(Math.sin(b.th), Math.cos(b.th))));
    th = bons[0].th;
  } else th = parseFloat(op.croquiAngulo) * PI / 180;
  if (op.croquiGirar) th += PI;
  const f = fit(th), c = Math.cos(th), s = Math.sin(th);
  const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
  const qcx = (q.x0 + q.x1) / 2, qcy = (q.y0 + q.y1) / 2;
  const T = (x, y) => {
    const rx = x * c - y * s, ry = x * s + y * c;
    return [qcx + (rx - cx) * f.esc, qcy + (ry - cy) * f.esc];
  };
  // linhas já recortadas
  const segs = [];
  for (const pl of polis) segsDaPoli(pl.map(p => T(p[0], p[1])), q, false, segs);
  // nomes de ruas (sem repetir muito perto)
  const ruas = [], usados = [];
  if (op.croquiRuas !== false) {
    for (const r of det.ruas) {
      const [x, y] = T(r.p[0], r.p[1]);
      if (!dentroQ(x, y, q, 6)) continue;
      if (usados.some(u => u.s === r.s && Math.hypot(u.x - x, u.y - y) < 30)) continue;
      usados.push({ s: r.s, x, y });
      ruas.push({ s: r.s, x, y, ang: angLegivel((r.rot || 0) * PI / 180 + th) });
    }
  }
  return { T, th, esc: f.esc, segs, ruas, escalaMM: f.esc, base: { k: 'linhas', segs, w: 0.1, id: 'croqui-base' } };
}

// ---------- folha ----------
export function montarFolha(lote, det, ctx, op, medir) {
  const P = [];
  const q1 = QUADRO_PLANTA, q2 = QUADRO_CROQUI;
  const rect = (q, w) => P.push({ k: 'poli', pts: [[q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1]], fechada: true, w });
  rect(q1, 0.35); rect(q2, 0.35);

  // ----- planta -----
  const bb = lote.bbox, bw = bb[2] - bb[0], bh = bb[3] - bb[1];
  const W = q1.x1 - q1.x0, H = q1.y1 - q1.y0, marg = op.margemPlanta ?? 26;
  let den = op.escala && op.escala !== 'auto' ? +op.escala : 0;
  if (!den) {
    den = ESCALAS[ESCALAS.length - 1];
    for (const d of ESCALAS) {
      const s = 1000 / d;
      if (bw * s + 2 * marg <= W && bh * s + 2 * marg <= H) { den = d; break; }
    }
  }
  const s = 1000 / den;
  const mcx = (bb[0] + bb[2]) / 2, mcy = (bb[1] + bb[3]) / 2, fx = (q1.x0 + q1.x1) / 2, fy = (q1.y0 + q1.y1) / 2;
  const T = p => [fx + (p[0] - mcx) * s, fy + (p[1] - mcy) * s];

  // vizinhos (contorno fino + número)
  const lin = [];
  for (const vid of lote.vizinhos) {
    const v = det.porId.get(vid);
    segsDaPoli(v.poly.map(T), q1, true, lin);
    const c = T(v.anc);
    if (dentroQ(c[0], c[1], q1, 6)) textoCentro(P, v.num, c[0], c[1], 2.6, 0, { cinza: true });
  }
  if (lin.length) P.push({ k: 'linhas', segs: lin, w: 0.15, cinza: true });
  // lote
  const pl = lote.poly.map(T), segL = [];
  segsDaPoli(pl, q1, true, segL);
  P.push({ k: 'linhas', segs: segL, w: 0.6 });
  textoCentro(P, (op.rotuloLote || 'LOTE') + ' ' + pad2(lote.num), ...T(lote.anc), 4.2, 0, { negrito: true });

  // medidas e confrontantes
  const hm = 2.2, hc = 2.0;
  for (const ld of lote.lados) {
    const n = ld.normal, mid = T(ld.mid);
    const aT = angLegivel(Math.atan2(n[0], -n[1])); // tangente no meio do lado
    const txt = ld.tipo === 'reta' ? fmt(ld.comprimento) : 'R=' + fmt(ld.r) + ' C=' + fmt(ld.comprimento);
    const off1 = 0.8 + hm / 2, off2 = 0.8 + hm + 1.0 + hc / 2;
    const mc = [mid[0] + n[0] * off1, mid[1] + n[1] * off1];
    if (dentroQ(mc[0], mc[1], q1, 3)) textoCentro(P, txt, mc[0], mc[1], hm, aT);
    const conf = textoConfrontante(det, ld);
    if (conf) {
      const cc = [mid[0] + n[0] * off2, mid[1] + n[1] * off2];
      if (dentroQ(cc[0], cc[1], q1, 3)) textoCentro(P, conf, cc[0], cc[1], hc, aT, { italico: true });
    }
  }
  if (op.angulos) {
    for (const a of lote.angulos) {
      const p = T(a.p), d = 5.5;
      const g = Math.floor(a.interno * 180 / PI), m = Math.round((a.interno * 180 / PI - g) * 60);
      const t = `${g}°${String(m === 60 ? 0 : m).padStart(2, '0')}'`;
      const c = [p[0] + a.dir[0] * d, p[1] + a.dir[1] * d];
      if (dentroQ(c[0], c[1], q1, 3)) textoCentro(P, t, c[0], c[1], 1.6, 0);
    }
  }
  P.push({ k: 'text', x: 34.507, y: 97.083 - 2.1, s: `ESC. 1/${den}`, h: 2.1, ancora: 'l' });

  // ----- croqui -----
  const cq = ctx.croqui;
  P.push(cq.base); // linhas do loteamento (compartilhado entre folhas)
  const pc = lote.poly.map(p => cq.T(p[0], p[1]));
  P.push({ k: 'linhas', segs: hachura(pc, PI / 4, 0.5), w: 0.12 });
  const segC = []; segsDaPoli(pc, q2, true, segC);
  P.push({ k: 'linhas', segs: segC, w: 0.3 });
  const ccx = pc.reduce((a, p) => a + p[0], 0) / pc.length, ccy = pc.reduce((a, p) => a + p[1], 0) / pc.length;
  let rmax = 0; for (const p of pc) rmax = Math.max(rmax, Math.hypot(p[0] - ccx, p[1] - ccy));
  const raio = Math.max(op.croquiRaio ?? 4.5, rmax + 1.5);
  P.push({ k: 'circulo', x: ccx, y: ccy, r: raio, w: 0.4 });
  for (const r of cq.ruas) P.push({ k: 'text', x: r.x, y: r.y, s: r.s, h: 1.4, rot: r.ang, ancora: 'c', baselineCentro: true });
  P.push({ k: 'text', x: 30.675, y: 35.468 - 2.1, s: 'CROQUI DE LOCALIZAÇÃO S/ ESCALA', h: 2.1, ancora: 'l', fundo: true });

  // ----- legenda -----
  const L = LEG;
  const ln = (x0, y0, x1, y1, w = 0.35) => P.push({ k: 'linhas', segs: [x0, y0, x1, y1], w });
  ln(L.x0, L.y0, L.x0, L.y1); ln(L.x0, L.y0, L.x1, L.y0); ln(L.x1, L.y0, L.x1, L.y1);
  ln(L.xc, L.y0, L.xc, L.y1); ln(L.xc, 11.184, L.x1, 11.184); ln(L.xc, 21.184, L.x1, 21.184);
  ln(L.x0, L.y1, L.x1, L.y1);
  const quadraTxt = pad2(String(lote.quadra));
  const area = lote.areaFinal ?? lote.area;
  P.push({ k: 'text', x: 161.765, y: 27.34 - 3, s: 'Lote: ' + pad2(lote.num), h: 3, ancora: 'l' });
  P.push({ k: 'text', x: 162.068, y: 17.657 - 3, s: 'Quadra: ' + quadraTxt, h: 3, ancora: 'l' });
  P.push({ k: 'text', x: 162.068, y: 7.273 - 3, s: 'Área: ' + fmtArea(area), h: 3, ancora: 'l' });
  // texto descritivo
  const mod = op.textoModelo ||
    'PLANTA BAIXA DO LOTE {lote} DA QUADRA {quadra}, LOCALIZADO NO LOTEAMENTO DENOMINADO {loteamento}, SITUADO NA {rua}, EM {cidade}';
  const desc = mod.replace(/\{lote\}/gi, lote.num).replace(/\{quadra\}/gi, lote.quadra)
    .replace(/\{loteamento\}/gi, op.loteamento || '').replace(/\{cidade\}/gi, op.cidade || '')
    .replace(/\{rua\}/gi, op.rua || lote.rua || 'RUA').replace(/\s+,/g, ',').replace(/\s+/g, ' ').toUpperCase();
  const linhas = quebrar(desc, 124.139, 2.5, medir);
  linhas.slice(0, 5).forEach((t, i) => P.push({ k: 'text', x: 29.681, y: 28.654 - 2.5 - i * 4.75, s: t, h: 2.5, ancora: 'l' }));

  return { prims: P, den, desc };
}
