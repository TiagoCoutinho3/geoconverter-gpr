// Detecção de lotes: polígonos fechados com exatamente um número de lote dentro.
import { construirGrafo, infoHe, poligonoDaFace } from './grafo.js';
import { segmentos } from './dxf.js';

const PI = Math.PI;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const normPi = a => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI; };

export const RE_NUM = /^\s*(?:L(?:OTE)?\.?\s*[:\-]?\s*)?(\d{1,4})\s*([A-Z])?\s*$/i;
const RE_QUADRA = /^\s*(?:QUADRA|QD|Q)\.?\s*[:\-]?\s*(\d{1,3}\s*[A-Z]?)\s*$/i;
const RE_RUA = /^\s*(RUA|R\.|AV\.?|AVENIDA|TRAVESSA|TV\.?|ALAMEDA|AL\.?|ESTRADA|ESTR\.?|RODOVIA|ROD\.?|PRA[ÇC]A|VIELA|BECO|VIA)\s+\S/i;

export function numeroDoTexto(s) {
  const m = RE_NUM.exec(s);
  if (!m) return null;
  const n = parseInt(m[1], 10), suf = (m[2] || '').toUpperCase();
  return { n, suf, chave: String(n) + suf };
}
export const ehRua = s => RE_RUA.test(s);
export function quadraDoTexto(s) {
  const m = RE_QUADRA.exec(s);
  return m ? m[1].replace(/\s+/g, '').toUpperCase() : null;
}

function dentro(p, poly) {
  let d = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i], [c, e] = poly[j];
    if ((b > p[1]) !== (e > p[1]) && p[0] < (c - a) * (p[1] - b) / (e - b) + a) d = !d;
  }
  return d;
}
function bbox(poly) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of poly) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
  return [a, b, c, d];
}
function centroide(poly) {
  let a = 0, x = 0, y = 0; const [x0, y0] = poly[0];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const ax = p[0] - x0, ay = p[1] - y0, bx = q[0] - x0, by = q[1] - y0, f = ax * by - bx * ay;
    a += f; x += (ax + bx) * f; y += (ay + by) * f;
  }
  return a ? [x0 + x / (3 * a), y0 + y / (3 * a)] : poly[0];
}

// segmentos retos/arcos das camadas escolhidas
export function segmentosDasCamadas(ents, camadas) {
  return ents.filter(e => e.t !== 'T' && camadas.has(e.camada)).flatMap(segmentos);
}

// ---------- lados de um lote ----------
function podeMesclar(ult, it) {
  const l = ult.itens[ult.itens.length - 1];
  if (l.t === 'L' && it.t === 'L') {
    const a1 = Math.atan2(l.q[1] - l.p[1], l.q[0] - l.p[0]), a2 = Math.atan2(it.q[1] - it.p[1], it.q[0] - it.p[0]);
    return Math.abs(normPi(a1 - a2)) < 0.01;
  }
  if (l.t === 'A' && it.t === 'A')
    return dist(l.c, it.c) < 0.02 && Math.abs(l.r - it.r) < 0.02 && Math.sign(l.d) === Math.sign(it.d);
  return false;
}
const tangIni = s => s.t === 'L' ? Math.atan2(s.q[1] - s.p[1], s.q[0] - s.p[0]) : s.t0 + Math.sign(s.d) * PI / 2;
const tangFim = s => s.t === 'L' ? tangIni(s) : s.t0 + s.d + Math.sign(s.d) * PI / 2;

function montarLados(g, face) {
  const itens = face.hes.map(he => ({ he, ...infoHe(g, he), viz: g.faceDeHe[he ^ 1] }));
  const grupos = [];
  for (const it of itens) {
    const ult = grupos[grupos.length - 1];
    if (ult && podeMesclar(ult, it)) ult.itens.push(it); else grupos.push({ itens: [it] });
  }
  if (grupos.length > 1 && podeMesclar(grupos[grupos.length - 1], grupos[0].itens[0])) {
    const u = grupos.pop(); grupos[0].itens = u.itens.concat(grupos[0].itens);
  }
  return grupos.map(gr => {
    const a = gr.itens[0], z = gr.itens[gr.itens.length - 1];
    const viz = [];
    for (const it of gr.itens) if (!viz.length || viz[viz.length - 1] !== it.viz) viz.push(it.viz);
    if (a.t === 'L') {
      const p = a.p, q = z.q, ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
      return { tipo: 'reta', t: 'L', p, q, comprimento: dist(p, q), ang, mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2],
        normal: [Math.sin(ang), -Math.cos(ang)], viz };
    }
    const d = gr.itens.reduce((s, i) => s + i.d, 0), tm = a.t0 + d / 2;
    const sg = Math.sign(d);
    return { tipo: 'curva', t: 'A', p: a.p, q: z.q, c: a.c, r: a.r, t0: a.t0, d, comprimento: a.r * Math.abs(d),
      mid: [a.c[0] + a.r * Math.cos(tm), a.c[1] + a.r * Math.sin(tm)],
      normal: [sg * Math.cos(tm), sg * Math.sin(tm)], viz };
  });
}

function montarAngulos(lados) {
  const r = [], n = lados.length;
  for (let i = 0; i < n; i++) {
    const s = lados[i], t = lados[(i + 1) % n];
    const turn = normPi(tangIni(t) - tangFim(s));
    if (Math.abs(turn) < 0.012) continue;           // continuidade (tangente)
    const interno = PI - turn;
    const u1 = tangFim(s) + PI, u2 = tangIni(t);
    let bx = Math.cos(u1) + Math.cos(u2), by = Math.sin(u1) + Math.sin(u2);
    const bl = Math.hypot(bx, by); if (bl < 1e-6) continue;
    bx /= bl; by /= bl; if (turn < 0) { bx = -bx; by = -by; }
    r.push({ p: s.q, interno, dir: [bx, by] });
  }
  return r;
}

export function detectar(dxf, op) {
  const tol = op.tol ?? 0.05, areaMin = op.areaMin ?? 5;
  const avisos = [];
  const segs = segmentosDasCamadas(dxf.ents, op.camadasLinhas);
  const g = construirGrafo(segs, tol);

  // textos
  const textos = dxf.ents.filter(e => e.t === 'T');
  const numeros = [];
  for (const t of textos) {
    const usar = op.camadasNumeros && op.camadasNumeros.size ? op.camadasNumeros.has(t.camada) : true;
    if (!usar) continue;
    const n = numeroDoTexto(t.s);
    if (n) numeros.push({ ...n, c: t.c, camada: t.camada, usado: false });
  }

  // faces candidatas
  const cand = [];
  for (const f of g.faces) {
    if (f.area < areaMin) continue;
    const poly = poligonoDaFace(g, f, 0.08);
    f.poly = poly; f.bbox = bbox(poly); f.nums = [];
    cand.push(f);
  }
  const cel = 20, grade = new Map();
  cand.forEach((f, i) => {
    for (let ix = Math.floor(f.bbox[0] / cel); ix <= Math.floor(f.bbox[2] / cel); ix++)
      for (let iy = Math.floor(f.bbox[1] / cel); iy <= Math.floor(f.bbox[3] / cel); iy++) {
        const k = ix + ',' + iy; let a = grade.get(k); if (!a) grade.set(k, a = []); a.push(i);
      }
  });
  const emFaces = p => {
    const a = grade.get(Math.floor(p[0] / cel) + ',' + Math.floor(p[1] / cel)) || [];
    return a.map(i => cand[i]).filter(f => p[0] >= f.bbox[0] && p[0] <= f.bbox[2] && p[1] >= f.bbox[1] && p[1] <= f.bbox[3] && dentro(p, f.poly));
  };
  for (const n of numeros) for (const f of emFaces(n.c)) f.nums.push(n);

  // lotes = faces com exatamente 1 número
  const lotes = [], lotePorFace = new Map();
  for (const f of cand) {
    if (f.nums.length !== 1) continue;
    const n = f.nums[0];
    if (n.usado) continue; // mesmo número em duas faces aninhadas: fica a primeira
    n.usado = true;
    const lote = { id: lotes.length, face: f.id, num: n.chave, n: n.n, suf: n.suf, anc: n.c, area: f.area, poly: f.poly, bbox: f.bbox };
    lotes.push(lote); lotePorFace.set(f.id, lote);
  }
  // se um número caiu em mais de uma face de 1 número, só a menor fica (já tratado pelo "usado")
  const semPoligono = numeros.filter(n => !n.usado).map(n => ({ num: n.chave, p: n.c }));
  const semNumero = cand.filter(f => f.nums.length === 0 && f.area < 30000).length;
  if (semPoligono.length) avisos.push(`${semPoligono.length} número(s) de lote sem polígono fechado (provável vão no desenho).`);
  if (semNumero) avisos.push(`${semNumero} polígono(s) fechado(s) sem número (praças, áreas verdes ou lotes sem número).`);

  // quadras = conjuntos de lotes que se encostam
  const pai = lotes.map((_, i) => i);
  const raiz = i => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  const faceAreaOutro = new Map(); // faceId -> face
  g.faces.forEach(f => faceAreaOutro.set(f.id, f));
  for (const l of lotes) {
    for (const he of g.faces[l.face].hes) {
      const v = lotePorFace.get(g.faceDeHe[he ^ 1]);
      if (v) pai[raiz(l.id)] = raiz(v.id);
    }
  }
  const comps = new Map();
  lotes.forEach(l => { const r = raiz(l.id); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(l); });
  const quadras = [...comps.values()].map((ls, i) => {
    const bb = ls.reduce((b, l) => [Math.min(b[0], l.bbox[0]), Math.min(b[1], l.bbox[1]), Math.max(b[2], l.bbox[2]), Math.max(b[3], l.bbox[3])], [Infinity, Infinity, -Infinity, -Infinity]);
    const ctr = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    return { id: i, nome: '', lotes: ls.map(l => l.id), bbox: bb, centro: ctr };
  });
  // nome da quadra: texto "QUADRA n" dentro/perto do conjunto
  const tq = textos.map(t => ({ q: quadraDoTexto(t.s), c: t.c })).filter(t => t.q);
  const usados = new Set();
  const pares = [];
  quadras.forEach(q => tq.forEach((t, j) => {
    const dentroBB = t.c[0] >= q.bbox[0] && t.c[0] <= q.bbox[2] && t.c[1] >= q.bbox[1] && t.c[1] <= q.bbox[3];
    const d = dist(t.c, q.centro);
    if (dentroBB || d < 60) pares.push({ q, j, d: dentroBB ? d : d + 1e6 });
  }));
  pares.sort((a, b) => a.d - b.d);
  for (const p of pares) {
    if (p.q.nome || usados.has(p.j)) continue;
    p.q.nome = tq[p.j].q; usados.add(p.j);
  }
  quadras.sort((a, b) => (b.centro[1] - a.centro[1]) || (a.centro[0] - b.centro[0]));
  quadras.forEach((q, i) => {
    q.id = i;
    if (!q.nome) { q.nome = String(i + 1); q.provisorio = true; }
    q.lotes.forEach(id => { lotes[id].quadraId = i; });
  });
  // ordem natural pelo nome (1, 2, 10, 10A...) e ids em sequência
  const nat = q => { const m = /^(\d+)(.*)$/.exec(q.nome); return m ? [parseInt(m[1], 10), m[2]] : [1e9, q.nome]; };
  quadras.sort((a, b) => { const x = nat(a), y = nat(b); return (x[0] - y[0]) || x[1].localeCompare(y[1]); });
  quadras.forEach((q, i) => { q.id = i; q.lotes.forEach(id => { lotes[id].quadraId = i; }); });
  if (quadras.some(q => q.provisorio)) avisos.push('Algumas quadras não tinham texto "QUADRA n": nomeadas em sequência. Edite os nomes na tabela de quadras.');

  // ruas (textos)
  const ruas = textos.filter(t => ehRua(t.s)).map(t => ({ s: t.s.toUpperCase(), p: t.c, rot: t.rot, alt: t.alt }));
  const ruaMaisPerto = (p, max = 80) => {
    let b = null, bd = max;
    for (const r of ruas) { const d = dist(r.p, p); if (d < bd) { bd = d; b = r; } }
    return b ? b.s : null;
  };

  // outros textos dentro de faces sem número (ex.: ÁREA VERDE)
  const rotuloDaFace = fid => {
    const f = g.faces[fid]; if (!f || !f.poly) return null;
    for (const t of textos) {
      if (numeroDoTexto(t.s) || quadraDoTexto(t.s) || ehRua(t.s)) continue;
      if (t.c[0] < f.bbox[0] || t.c[0] > f.bbox[2] || t.c[1] < f.bbox[1] || t.c[1] > f.bbox[3]) continue;
      if (dentro(t.c, f.poly)) return t.s.toUpperCase();
    }
    return null;
  };

  // lados, ângulos e confrontantes
  const cacheRotulo = new Map();
  for (const l of lotes) {
    const f = g.faces[l.face];
    l.lados = montarLados(g, f);
    l.angulos = montarAngulos(l.lados);
    l.perimetro = l.lados.reduce((s, x) => s + x.comprimento, 0);
    l.centroide = centroide(l.poly);
    l.quadra = quadras[l.quadraId].nome;
    l.vizinhos = new Set();
    for (const s of l.lados) {
      s.conf = [];
      for (const v of s.viz) {
        const lv = lotePorFace.get(v);
        if (lv) { s.conf.push({ tipo: 'lote', lote: lv.id }); l.vizinhos.add(lv.id); continue; }
        if (v === undefined || v < 0) { s.conf.push({ tipo: 'rua', nome: ruaMaisPerto(s.mid) || 'RUA' }); continue; }
        const ff = g.faces[v];
        if (!ff || ff.area < 0 || !ff.poly || (ff.nums && ff.nums.length > 1) || ff.area >= 30000) {
          s.conf.push({ tipo: 'rua', nome: ruaMaisPerto(s.mid) || 'RUA' }); continue;
        }
        if (!cacheRotulo.has(v)) cacheRotulo.set(v, rotuloDaFace(v));
        const rt = cacheRotulo.get(v);
        s.conf.push(rt ? { tipo: 'outro', nome: rt } : { tipo: 'rua', nome: ruaMaisPerto(s.mid) || 'RUA' });
      }
      // sem duplicatas consecutivas
      s.conf = s.conf.filter((c, i, a) => i === 0 || JSON.stringify(c) !== JSON.stringify(a[i - 1]));
    }
    // rua da frente: nome da rua do lado de rua mais próximo de uma rua nomeada
    let melhor = null, md = Infinity;
    for (const s of l.lados) for (const c of s.conf) if (c.tipo === 'rua' && c.nome !== 'RUA') {
      const d = ruas.length ? Math.min(...ruas.filter(r => r.s === c.nome).map(r => dist(r.p, s.mid))) : Infinity;
      if (d < md) { md = d; melhor = c.nome; }
    }
    l.rua = melhor || '';
  }
  lotes.sort((a, b) => (a.quadraId - b.quadraId) || (a.n - b.n) || a.suf.localeCompare(b.suf));
  lotes.forEach((l, i) => { l.ordem = i; });

  const porId = new Map(lotes.map(l => [l.id, l]));
  return { g, lotes, quadras, avisos, semPoligono, ruas, textos, segs, nSegs: segs.length, porId };
}

// confrontante -> texto "L3 / L4 - Q5", "AV. A"
export function textoConfrontante(det, lado, quadraDoLote) {
  const porQuadra = new Map(), outros = [];
  for (const c of lado.conf) {
    if (c.tipo === 'lote') {
      const v = det.porId.get(c.lote);
      if (!porQuadra.has(v.quadra)) porQuadra.set(v.quadra, []);
      porQuadra.get(v.quadra).push('L' + v.num);
    } else outros.push(c.nome);
  }
  const partes = [];
  for (const [q, ls] of porQuadra) partes.push(ls.join(' / ') + ' - Q' + q);
  for (const o of outros) if (!partes.includes(o)) partes.push(o);
  return partes.join(' / ');
}

// polilinhas (para o croqui) das camadas escolhidas; arcos amostrados e linhas repetidas removidas
export function polilinasCroqui(ents, camadas) {
  const out = [], vistos = new Set(), r2 = v => v.toFixed(2);
  for (const s of segmentosDasCamadas(ents, camadas)) {
    if (s.t === 'L') {
      const a = [r2(s.a[0]), r2(s.a[1])], b = [r2(s.b[0]), r2(s.b[1])];
      const k = (a[0] + a[1] < b[0] + b[1] || (a[0] + a[1] === b[0] + b[1] && a[0] < b[0])) ? a + '|' + b : b + '|' + a;
      if (vistos.has(k)) continue; vistos.add(k);
      out.push([s.a, s.b]);
    } else {
      let a1 = s.a1; while (a1 <= s.a0) a1 += 2 * PI;
      const k = 'A' + r2(s.c[0]) + r2(s.c[1]) + r2(s.r) + r2(s.a0) + r2(a1);
      if (vistos.has(k)) continue; vistos.add(k);
      const n = Math.max(2, Math.ceil((a1 - s.a0) / (PI / 45))), pts = [];
      for (let i = 0; i <= n; i++) { const t = s.a0 + (a1 - s.a0) * i / n; pts.push([s.c[0] + s.r * Math.cos(t), s.c[1] + s.r * Math.sin(t)]); }
      out.push(pts);
    }
  }
  return out;
}
