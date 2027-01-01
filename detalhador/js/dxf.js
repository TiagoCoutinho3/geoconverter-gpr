// Leitura de DXF ASCII -> entidades simples.
// Tipos: L (linha), A (arco anti-horário, radianos), C (círculo), P (polilinha com bulge), T (texto)

export function decodificar(buf) {
  let t = new TextDecoder('utf-8').decode(buf);
  if (t.startsWith('AC10') || t.startsWith('AutoCAD Binary'))
    throw new Error('Este não é um DXF em texto. No AutoCAD, salve como DXF (ASCII).');
  const ver = (t.match(/\$ACADVER\s+1\s+AC(\d+)/) || [])[1];
  if (ver && +ver < 1021) t = new TextDecoder('windows-1252').decode(buf);
  return t;
}

export function limparTexto(s) {
  return s
    .replace(/\\U\+([0-9A-F]{4})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%%[dD]/g, '°').replace(/%%[cC]/g, 'Ø').replace(/%%[pP]/g, '±').replace(/%%%/g, '%')
    .replace(/\\P/g, ' ')
    .replace(/\\[A-Za-z][^;\\{}]*;|[{}]|\\[LlOoKk~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const D2R = Math.PI / 180;

export function lerDXF(t) {
  const l = t.split(/\r?\n/);
  const blocos = [];
  let sec = '', cur = null;
  for (let i = 0; i + 1 < l.length; i += 2) {
    const c = parseInt(l[i], 10), v = l[i + 1].trim();
    if (c === 0) {
      cur = { tipo: v, sec, d: [] };
      blocos.push(cur);
      if (v === 'ENDSEC') sec = '';
    } else if (c === 2 && cur && cur.tipo === 'SECTION') sec = v;
    else if (cur) cur.d.push([c, v]);
  }
  const g = (e, c, def) => { const x = e.d.find(a => a[0] === c); return x ? x[1] : def; };
  const gn = (e, c, def) => { const x = e.d.find(a => a[0] === c); return x ? parseFloat(x[1]) : def; };

  const ocultas = new Set(blocos.filter(b => b.sec === 'TABLES' && b.tipo === 'LAYER')
    .filter(b => (+g(b, 70, 0) & 1) || +g(b, 62, 7) < 0).map(b => g(b, 2, '')));

  const ents = [], ignorados = {};
  let pl = null, ins = false;

  const fecharPoli = () => {
    if (pl && pl.v.length > 1) ents.push({ t: 'P', camada: pl.camada, v: pl.v, f: pl.f });
    pl = null;
  };

  for (const e of blocos.filter(b => b.sec === 'ENTITIES')) {
    const camada = g(e, 8, '0');
    if (e.tipo === 'VERTEX') {
      if (pl && !(+g(e, 70, 0) & 16)) pl.v.push([gn(e, 10, 0), gn(e, 20, 0), gn(e, 42, 0)]);
      continue;
    }
    if (e.tipo === 'SEQEND') { fecharPoli(); ins = false; continue; }
    if (e.tipo === 'ENDSEC') continue;
    if (g(e, 67, '0') === '1') continue; // espaço papel
    switch (e.tipo) {
      case 'LINE':
        ents.push({ t: 'L', camada, a: [gn(e, 10, 0), gn(e, 20, 0)], b: [gn(e, 11, 0), gn(e, 21, 0)] });
        break;
      case 'ARC': {
        const r = gn(e, 40, 0);
        if (r > 0) ents.push({ t: 'A', camada, c: [gn(e, 10, 0), gn(e, 20, 0)], r,
          a0: gn(e, 50, 0) * D2R, a1: gn(e, 51, 0) * D2R });
        break;
      }
      case 'CIRCLE': {
        const r = gn(e, 40, 0);
        if (r > 0) ents.push({ t: 'C', camada, c: [gn(e, 10, 0), gn(e, 20, 0)], r });
        break;
      }
      case 'LWPOLYLINE': {
        const v = [];
        for (const [c, val] of e.d) {
          if (c === 10) v.push([+val, 0, 0]);
          else if (c === 20 && v.length) v[v.length - 1][1] = +val;
          else if (c === 42 && v.length) v[v.length - 1][2] = +val;
        }
        if (v.length > 1) ents.push({ t: 'P', camada, v, f: !!(+g(e, 70, 0) & 1) });
        break;
      }
      case 'POLYLINE':
        if (+g(e, 70, 0) & (16 | 64)) { ignorados.POLYLINE_MALHA = (ignorados.POLYLINE_MALHA || 0) + 1; pl = null; }
        else pl = { camada, v: [], f: !!(+g(e, 70, 0) & 1) };
        break;
      case 'INSERT':
        ins = +g(e, 66, 0) === 1; // tem atributos
        ignorados.INSERT = (ignorados.INSERT || 0) + 1;
        break;
      case 'TEXT':
      case 'MTEXT':
      case 'ATTRIB': {
        let s = e.d.filter(a => a[0] === 3).map(a => a[1]).join('') + g(e, 1, '');
        s = limparTexto(s);
        if (!s) break;
        const h = gn(e, 40, 2.5) || 2.5;
        const w = s.length * 0.6 * h;
        let x = gn(e, 10, 0), y = gn(e, 20, 0), cx = x, cy = y, rot = gn(e, 50, 0);
        if (e.tipo === 'MTEXT') {
          const a = +g(e, 71, 1), col = (a - 1) % 3, lin = Math.floor((a - 1) / 3);
          cx = x + (col === 0 ? w / 2 : col === 2 ? -w / 2 : 0);
          cy = y + (lin === 0 ? -h / 2 : lin === 2 ? h / 2 : 0);
          if (g(e, 11, null) != null && g(e, 50, null) == null) rot = Math.atan2(gn(e, 21, 0), gn(e, 11, 1)) / D2R;
        } else {
          const j1 = +g(e, 72, 0), j2 = +g(e, 73, 0);
          if ((j1 || j2) && g(e, 11, null) != null) { x = gn(e, 11, x); y = gn(e, 21, y); }
          cx = x + (j1 === 1 || j1 === 4 ? 0 : j1 === 2 ? -w / 2 : w / 2);
          cy = y + (j2 === 3 ? -h / 2 : j2 === 2 || j1 === 4 ? 0 : h / 2);
        }
        ents.push({ t: 'T', camada, p: [x, y], c: [cx, cy], s, alt: h, rot });
        break;
      }
      default:
        ignorados[e.tipo] = (ignorados[e.tipo] || 0) + 1;
    }
  }
  if (ins) ins = false;

  // resumo por camada
  const camadas = new Map();
  for (const e of ents) {
    let c = camadas.get(e.camada);
    if (!c) camadas.set(e.camada, c = { linhas: 0, textos: 0, numeros: 0 });
    if (e.t === 'T') { c.textos++; if (/^\s*(?:L(?:OTE)?\.?\s*)?\d{1,4}\s*[A-Z]?\s*$/i.test(e.s)) c.numeros++; }
    else c.linhas++;
  }
  return { ents, camadas, ocultas, ignorados };
}

// bulge -> arco anti-horário {c, r, a0, a1}
function arcoBulge(p, q, b) {
  const [x1, y1] = p, [x2, y2] = q;
  const k = (1 - b * b) / (4 * b), cx = (x1 + x2) / 2 - k * (y2 - y1), cy = (y1 + y2) / 2 + k * (x2 - x1);
  const r = Math.hypot(x1 - cx, y1 - cy), th = 4 * Math.atan(b);
  if (b > 0) { const a0 = Math.atan2(y1 - cy, x1 - cx); return { t: 'A', c: [cx, cy], r, a0, a1: a0 + th }; }
  const a0 = Math.atan2(y2 - cy, x2 - cx);
  return { t: 'A', c: [cx, cy], r, a0, a1: a0 - th };
}

// entidade -> segmentos retos e arcos
export function segmentos(e) {
  const camada = e.camada;
  const out = [];
  if (e.t === 'L') out.push({ t: 'L', a: e.a, b: e.b });
  else if (e.t === 'A') out.push({ t: 'A', c: e.c, r: e.r, a0: e.a0, a1: e.a1 });
  else if (e.t === 'C') {
    out.push({ t: 'A', c: e.c, r: e.r, a0: 0, a1: Math.PI });
    out.push({ t: 'A', c: e.c, r: e.r, a0: Math.PI, a1: 2 * Math.PI });
  } else if (e.t === 'P') {
    const v = e.v, n = e.f ? v.length : v.length - 1;
    for (let i = 0; i < n; i++) {
      const p = v[i], q = v[(i + 1) % v.length];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-9) continue;
      out.push(p[2] ? arcoBulge(p, q, p[2]) : { t: 'L', a: [p[0], p[1]], b: [q[0], q[1]] });
    }
  }
  out.forEach(s => (s.camada = camada));
  return out;
}
