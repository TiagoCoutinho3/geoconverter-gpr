// Grafo planar a partir de linhas e arcos, com tolerância de vão.
// 1) junta pontas próximas (nós)  2) divide segmentos em T e cruzamentos
// 3) remove pontas soltas         4) percorre as faces (ciclos) mantendo arcos exatos
const PI2 = Math.PI * 2;
const norm = a => { a %= PI2; return a < 0 ? a + PI2 : a; };

class Grade {
  constructor(cel) { this.cel = cel; this.m = new Map(); }
  _k(ix, iy) { return ix + ',' + iy; }
  add(i, x0, y0, x1, y1) {
    const c = this.cel;
    for (let ix = Math.floor(x0 / c); ix <= Math.floor(x1 / c); ix++)
      for (let iy = Math.floor(y0 / c); iy <= Math.floor(y1 / c); iy++) {
        const k = this._k(ix, iy); let a = this.m.get(k);
        if (!a) this.m.set(k, a = []);
        a.push(i);
      }
  }
  consulta(x0, y0, x1, y1) {
    const c = this.cel, r = new Set();
    for (let ix = Math.floor(x0 / c); ix <= Math.floor(x1 / c); ix++)
      for (let iy = Math.floor(y0 / c); iy <= Math.floor(y1 / c); iy++) {
        const a = this.m.get(this._k(ix, iy));
        if (a) for (const i of a) r.add(i);
      }
    return r;
  }
}

export function construirGrafo(segsEntrada, tol = 0.05) {
  // ---------- normalização (coordenadas relativas ao canto do desenho) ----------
  let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
  const ext = (x, y) => { mnx = Math.min(mnx, x); mny = Math.min(mny, y); mxx = Math.max(mxx, x); mxy = Math.max(mxy, y); };
  for (const s of segsEntrada) {
    if (s.t === 'L') { ext(...s.a); ext(...s.b); } else { ext(s.c[0] - s.r, s.c[1] - s.r); ext(s.c[0] + s.r, s.c[1] + s.r); }
  }
  if (!isFinite(mnx)) return { nos: [], arestas: [], faces: [], faceDeHe: new Int32Array(0), ox: 0, oy: 0 };
  const ox = mnx, oy = mny;
  const S = [];
  for (const s of segsEntrada) {
    if (s.t === 'L') {
      const ax = s.a[0] - ox, ay = s.a[1] - oy, bx = s.b[0] - ox, by = s.b[1] - oy;
      if (Math.hypot(bx - ax, by - ay) < 1e-9) continue;
      S.push({ t: 'L', ax, ay, bx, by, camada: s.camada });
    } else {
      const cx = s.c[0] - ox, cy = s.c[1] - oy, r = s.r;
      let a0 = s.a0, a1 = s.a1;
      while (a1 <= a0) a1 += PI2;
      if (a1 - a0 > PI2) a1 = a0 + PI2;
      S.push({ t: 'A', cx, cy, r, a0, a1, span: a1 - a0, camada: s.camada,
        ax: cx + r * Math.cos(a0), ay: cy + r * Math.sin(a0), bx: cx + r * Math.cos(a1), by: cy + r * Math.sin(a1) });
    }
  }
  const diag = Math.hypot(mxx - mnx, mxy - mny);
  const cel = Math.max(2, Math.min(50, diag / 300));

  const bb = s => s.t === 'L'
    ? [Math.min(s.ax, s.bx), Math.min(s.ay, s.by), Math.max(s.ax, s.bx), Math.max(s.ay, s.by)]
    : [s.cx - s.r, s.cy - s.r, s.cx + s.r, s.cy + s.r];

  // ---------- pontos de interesse: pontas e cruzamentos de linhas ----------
  const grade = new Grade(cel);
  S.forEach((s, i) => { const b = bb(s); grade.add(i, b[0] - tol, b[1] - tol, b[2] + tol, b[3] + tol); });
  const P = [];
  S.forEach(s => { P.push([s.ax, s.ay], [s.bx, s.by]); });
  const vistos = new Set();
  for (const lista of grade.m.values()) {
    for (let a = 0; a < lista.length; a++) {
      const s1 = S[lista[a]]; if (s1.t !== 'L') continue;
      for (let b = a + 1; b < lista.length; b++) {
        const s2 = S[lista[b]]; if (s2.t !== 'L') continue;
        const i = lista[a], j = lista[b], k = i < j ? i + '_' + j : j + '_' + i;
        if (vistos.has(k)) continue; vistos.add(k);
        const rx = s1.bx - s1.ax, ry = s1.by - s1.ay, sx = s2.bx - s2.ax, sy = s2.by - s2.ay;
        const l1 = Math.hypot(rx, ry), l2 = Math.hypot(sx, sy), den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-9 * l1 * l2) continue;
        const qx = s2.ax - s1.ax, qy = s2.ay - s1.ay;
        const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
        const te = tol / l1, ue = tol / l2;
        if (t > te && t < 1 - te && u > ue && u < 1 - ue) P.push([s1.ax + t * rx, s1.ay + t * ry]);
      }
    }
  }

  // ---------- agrupar pontos (nós) ----------
  const pai = new Int32Array(P.length).map((_, i) => i);
  const raiz = i => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  const gc = new Map(), c2 = tol * 2;
  P.forEach((p, i) => {
    const ix = Math.floor(p[0] / c2), iy = Math.floor(p[1] / c2);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const a = gc.get((ix + dx) + ',' + (iy + dy));
      if (a) for (const j of a) if (Math.hypot(P[j][0] - p[0], P[j][1] - p[1]) <= tol) pai[raiz(i)] = raiz(j);
    }
    const k = ix + ',' + iy; let a = gc.get(k); if (!a) gc.set(k, a = []); a.push(i);
  });
  const noDe = new Int32Array(P.length), idRaiz = new Map(), nos = [], cnt = [];
  P.forEach((p, i) => {
    const r = raiz(i); let id = idRaiz.get(r);
    if (id === undefined) { id = nos.length; idRaiz.set(r, id); nos.push([0, 0]); cnt.push(0); }
    nos[id][0] += p[0]; nos[id][1] += p[1]; cnt[id]++; noDe[i] = id;
  });
  nos.forEach((n, i) => { n[0] /= cnt[i]; n[1] /= cnt[i]; });

  // ---------- nós em cima de segmentos (T e cruzamentos) -> divide ----------
  const gn = new Grade(cel);
  nos.forEach((n, i) => gn.add(i, n[0], n[1], n[0], n[1]));
  const arestas = [], chaves = new Map();
  const addAresta = (e) => {
    if (e.a === e.b) return;
    const k = e.t === 'L'
      ? 'L' + Math.min(e.a, e.b) + '_' + Math.max(e.a, e.b)
      : 'A' + Math.min(e.a, e.b) + '_' + Math.max(e.a, e.b) + '_' + e.r.toFixed(2) + '_' + e.cx.toFixed(2) + '_' + e.cy.toFixed(2);
    if (chaves.has(k)) return;
    chaves.set(k, 1); arestas.push(e);
  };
  S.forEach((s, i) => {
    const nA = noDe[2 * i], nB = noDe[2 * i + 1];
    const b = bb(s), cand = gn.consulta(b[0] - tol, b[1] - tol, b[2] + tol, b[3] + tol);
    const ps = [[0, nA], [1, nB]];
    for (const n of cand) {
      if (n === nA || n === nB) continue;
      const [px, py] = nos[n];
      if (s.t === 'L') {
        const dx = s.bx - s.ax, dy = s.by - s.ay, L2 = dx * dx + dy * dy;
        const t = ((px - s.ax) * dx + (py - s.ay) * dy) / L2;
        if (t <= 0 || t >= 1) continue;
        if (Math.hypot(px - (s.ax + t * dx), py - (s.ay + t * dy)) <= tol) ps.push([t, n]);
      } else {
        const d = Math.hypot(px - s.cx, py - s.cy);
        if (Math.abs(d - s.r) > tol) continue;
        const off = norm(Math.atan2(py - s.cy, px - s.cx) - s.a0);
        if (off <= tol / s.r || off >= s.span - tol / s.r) continue;
        ps.push([off / s.span, n]);
      }
    }
    ps.sort((x, y) => x[0] - y[0]);
    const seq = [];
    for (const p of ps) if (!seq.length || seq[seq.length - 1][1] !== p[1]) seq.push(p);
    for (let k = 0; k + 1 < seq.length; k++) {
      const [t1, n1] = seq[k], [t2, n2] = seq[k + 1];
      if (s.t === 'L') addAresta({ t: 'L', a: n1, b: n2, camada: s.camada });
      else addAresta({ t: 'A', a: n1, b: n2, cx: s.cx, cy: s.cy, r: s.r, a0: s.a0 + t1 * s.span, a1: s.a0 + t2 * s.span, camada: s.camada });
    }
  });

  // ---------- remover pontas soltas ----------
  const vivas = arestas.map(() => true), grau = new Int32Array(nos.length), adj = nos.map(() => []);
  arestas.forEach((e, i) => { grau[e.a]++; grau[e.b]++; adj[e.a].push(i); adj[e.b].push(i); });
  const pilha = [];
  for (let n = 0; n < nos.length; n++) if (grau[n] === 1) pilha.push(n);
  while (pilha.length) {
    const n = pilha.pop(); if (grau[n] !== 1) continue;
    const ei = adj[n].find(i => vivas[i]); if (ei === undefined) continue;
    vivas[ei] = false; grau[arestas[ei].a]--; grau[arestas[ei].b]--;
    const o = arestas[ei].a === n ? arestas[ei].b : arestas[ei].a;
    if (grau[o] === 1) pilha.push(o);
  }
  const ar = arestas.filter((_, i) => vivas[i]);

  // ---------- meias-arestas e faces ----------
  const nHe = ar.length * 2, nosAbs = nos.map(n => [n[0] + ox, n[1] + oy]);
  const ini = he => { const e = ar[he >> 1]; return (he & 1) ? e.b : e.a; };
  const fim = he => { const e = ar[he >> 1]; return (he & 1) ? e.a : e.b; };
  const tang = he => {
    const e = ar[he >> 1], fw = !(he & 1);
    if (e.t === 'L') {
      const a = nos[e.a], b = nos[e.b];
      const ang = fw ? Math.atan2(b[1] - a[1], b[0] - a[0]) : Math.atan2(a[1] - b[1], a[0] - b[0]);
      return [ang, 0];
    }
    return fw ? [e.a0 + Math.PI / 2, 1 / e.r] : [e.a1 - Math.PI / 2, -1 / e.r];
  };
  const saem = nos.map(() => []);
  for (let h = 0; h < nHe; h++) saem[ini(h)].push(h);
  const pos = new Int32Array(nHe);
  for (const lista of saem) {
    const k = {};
    lista.forEach(h => { const [a, c] = tang(h); k[h] = [Math.atan2(Math.sin(a), Math.cos(a)), c]; });
    lista.sort((x, y) => (Math.abs(k[x][0] - k[y][0]) < 1e-9 ? k[x][1] - k[y][1] : k[x][0] - k[y][0]));
    lista.forEach((h, i) => { pos[h] = i; });
  }
  const proxima = he => {
    const l = saem[fim(he)], i = pos[he ^ 1];
    return l[(i - 1 + l.length) % l.length];
  };
  const contrib = (he, rx, ry) => {
    const e = ar[he >> 1], fw = !(he & 1);
    if (e.t === 'L') {
      const a = nos[ini(he)], b = nos[fim(he)];
      return ((a[0] - rx) * (b[1] - ry) - (b[0] - rx) * (a[1] - ry)) / 2;
    }
    const t0 = fw ? e.a0 : e.a1, t1 = fw ? e.a1 : e.a0, cx = e.cx - rx, cy = e.cy - ry;
    return 0.5 * (e.r * e.r * (t1 - t0) + e.r * (cx * (Math.sin(t1) - Math.sin(t0)) - cy * (Math.cos(t1) - Math.cos(t0))));
  };
  const visto = new Uint8Array(nHe), faceDeHe = new Int32Array(nHe).fill(-1), faces = [];
  for (let h0 = 0; h0 < nHe; h0++) {
    if (visto[h0]) continue;
    const ciclo = []; let h = h0, guarda = 0;
    do { visto[h] = 1; ciclo.push(h); h = proxima(h); } while (h !== h0 && ++guarda < nHe + 5);
    if (h !== h0) continue; // ciclo inconsistente
    const r = nos[ini(h0)];
    let area = 0; for (const x of ciclo) area += contrib(x, r[0], r[1]);
    const id = faces.length;
    faces.push({ id, hes: ciclo, area });
    for (const x of ciclo) faceDeHe[x] = id;
  }

  // coordenadas absolutas para quem usa o grafo
  const arestasAbs = ar.map(e => e.t === 'L' ? e : { ...e, cx: e.cx + ox, cy: e.cy + oy });
  return { nos: nosAbs, arestas: arestasAbs, faces, faceDeHe, ox, oy, tol };
}

// ---------- utilidades sobre meias-arestas ----------
export function infoHe(g, he) {
  const e = g.arestas[he >> 1], fw = !(he & 1);
  const a = g.nos[fw ? e.a : e.b], b = g.nos[fw ? e.b : e.a];
  if (e.t === 'L') return { t: 'L', p: a, q: b };
  const t0 = fw ? e.a0 : e.a1, t1 = fw ? e.a1 : e.a0;
  return { t: 'A', p: a, q: b, c: [e.cx, e.cy], r: e.r, t0, t1, d: t1 - t0 };
}

// pontos da meia-aresta (início incluído, fim excluído), arcos amostrados a cada passo (rad)
export function amostrarHe(g, he, passo = 0.05) {
  const i = infoHe(g, he);
  if (i.t === 'L') return [i.p];
  const n = Math.max(2, Math.ceil(Math.abs(i.d) / passo)), r = [];
  for (let k = 0; k < n; k++) {
    const t = i.t0 + i.d * k / n;
    r.push([i.c[0] + i.r * Math.cos(t), i.c[1] + i.r * Math.sin(t)]);
  }
  r[0] = i.p;
  return r;
}

export function poligonoDaFace(g, face, passo = 0.05) {
  const pts = [];
  for (const he of face.hes) pts.push(...amostrarHe(g, he, passo));
  return pts;
}
