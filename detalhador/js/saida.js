// Renderizadores: a mesma lista de primitivas vira SVG (preview) ou PDF (jsPDF).
import { A4, fmtArea } from './folha.js';
import { textoConfrontante } from './lotes.js';

const CAP = 0.716; // altura de maiúscula / corpo da fonte (Helvetica)
const emMM = h => h / CAP;
const ptDe = h => emMM(h) * 72 / 25.4;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = v => (Math.round(v * 1000) / 1000).toString();

// medidor de texto (largura em mm) usando as métricas da Helvetica do jsPDF
export function criarMedidor(jsPDF) {
  if (!jsPDF) return (s, h) => s.length * 0.55 * emMM(h);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'normal');
  return (s, h) => { doc.setFontSize(ptDe(h)); return doc.getTextWidth(s); };
}

// ---------- SVG ----------
function dLinhas(p) {
  if (p._d) return p._d;
  const s = p.segs, partes = [];
  for (let i = 0; i + 3 < s.length; i += 4)
    partes.push(`M${f(s[i])} ${f(A4.h - s[i + 1])}L${f(s[i + 2])} ${f(A4.h - s[i + 3])}`);
  if (p.id) p._d = partes.join('');
  return partes.join('');
}

export function folhaSVG(cena, medir, opc = {}) {
  const o = [];
  const stroke = p => `stroke="${p.cinza ? '#777' : '#000'}" stroke-width="${p.w || 0.2}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  for (const p of cena.prims) {
    if (p.k === 'linhas') o.push(`<path d="${dLinhas(p)}" ${stroke(p)}/>`);
    else if (p.k === 'poli') {
      const d = p.pts.map((q, i) => (i ? 'L' : 'M') + f(q[0]) + ' ' + f(A4.h - q[1])).join('') + (p.fechada ? 'Z' : '');
      o.push(`<path d="${d}" ${stroke(p)}/>`);
    } else if (p.k === 'circulo') o.push(`<circle cx="${f(p.x)}" cy="${f(A4.h - p.y)}" r="${f(p.r)}" ${stroke(p)}/>`);
    else if (p.k === 'text') {
      const sz = emMM(p.h), y = A4.h - p.y;
      if (p.fundo) {
        const w = medir(p.s, p.h) + 1.6;
        o.push(`<rect x="${f(p.x - 0.8)}" y="${f(y - p.h - 0.7)}" width="${f(w)}" height="${f(p.h + 1.6)}" fill="#fff"/>`);
      }
      const rot = p.rot ? ` transform="rotate(${f(-p.rot)} ${f(p.x)} ${f(y)})"` : '';
      o.push(`<text x="${f(p.x)}" y="${f(y)}" font-size="${f(sz)}" text-anchor="${p.ancora === 'c' ? 'middle' : 'start'}"` +
        `${p.negrito ? ' font-weight="bold"' : ''}${p.italico ? ' font-style="italic"' : ''} fill="${p.cinza ? '#555' : '#000'}"${rot}>${esc(p.s)}</text>`);
    }
  }
  const borda = opc.borda === false ? '' : `<rect x="0" y="0" width="${A4.w}" height="${A4.h}" fill="#fff" stroke="#c3cee0" stroke-width="0.4"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A4.w} ${A4.h}" font-family="Helvetica, Arial, sans-serif">${borda}${o.join('')}</svg>`;
}

// ---------- PDF ----------
export function desenharFolhaPDF(doc, cena, medir) {
  const Y = y => A4.h - y;
  doc.setLineCap('round'); doc.setLineJoin('round');
  for (const p of cena.prims) {
    doc.setDrawColor(p.cinza ? 119 : 0); doc.setTextColor(p.cinza ? 85 : 0);
    if (p.k === 'linhas') {
      doc.setLineWidth(p.w || 0.2);
      const s = p.segs;
      for (let i = 0; i + 3 < s.length; i += 4) doc.line(s[i], Y(s[i + 1]), s[i + 2], Y(s[i + 3]));
    } else if (p.k === 'poli') {
      doc.setLineWidth(p.w || 0.2);
      const n = p.fechada ? p.pts.length : p.pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = p.pts[i], b = p.pts[(i + 1) % p.pts.length];
        doc.line(a[0], Y(a[1]), b[0], Y(b[1]));
      }
    } else if (p.k === 'circulo') {
      doc.setLineWidth(p.w || 0.2); doc.circle(p.x, Y(p.y), p.r, 'S');
    } else if (p.k === 'text') {
      const estilo = p.negrito ? 'bold' : p.italico ? 'italic' : 'normal';
      doc.setFont('helvetica', estilo); doc.setFontSize(ptDe(p.h));
      const w = doc.getTextWidth(p.s), a = (p.rot || 0) * Math.PI / 180;
      if (p.fundo) { doc.setFillColor(255); doc.rect(p.x - 0.8, Y(p.y) - p.h - 0.7, w + 1.6, p.h + 1.6, 'F'); }
      let x = p.x, y = p.y;
      if (p.ancora === 'c') { x -= Math.cos(a) * w / 2; y -= Math.sin(a) * w / 2; }
      doc.text(p.s, x, Y(y), p.rot ? { angle: p.rot } : undefined);
    }
  }
}

export function gerarPDF(jsPDF, cenas, medir, titulo = 'Planta de lote') {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  doc.setProperties({ title: titulo });
  cenas.forEach((c, i) => { if (i) doc.addPage('a4', 'portrait'); desenharFolhaPDF(doc, c, medir); });
  return doc;
}

// ---------- CSV (base do memorial descritivo) ----------
const num = v => v.toFixed(2).replace('.', ',');
export function gerarCSV(det, lotes) {
  const linhas = [['Quadra', 'Lote', 'Area_geometria_m2', 'Area_projeto_m2', 'Diferenca_m2', 'Perimetro_m', 'Rua', 'Lados'].join(';')];
  for (const l of lotes) {
    const lados = l.lados.map((s, i) => {
      const m = s.tipo === 'reta' ? num(s.comprimento) + ' m' : 'curva R=' + num(s.r) + ' C=' + num(s.comprimento) + ' m';
      return `${i + 1}) ${m} - ${textoConfrontante(det, s)}`;
    }).join(' | ');
    const ap = l.areaTabela != null ? num(l.areaTabela) : '';
    const dif = l.areaTabela != null ? num(l.areaTabela - l.area) : '';
    linhas.push([l.quadra, l.num, num(l.area), ap, dif, num(l.perimetro), l.rua, '"' + lados.replace(/"/g, '""') + '"'].join(';'));
  }
  return '\ufeff' + linhas.join('\r\n');
}
export { fmtArea };
