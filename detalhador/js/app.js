import '../../src/app/base.css';
import '../style.css';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import exemploUrl from '../exemplo.dxf?url';
import { decodificar, lerDXF } from './dxf.js';
import { detectar, polilinasCroqui, numeroDoTexto } from './lotes.js';
import { prepararCroqui, montarFolha, fmtArea } from './folha.js';
import { criarMedidor, folhaSVG, gerarPDF, gerarCSV } from './saida.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = s => (/^\d$/.test(s) ? '0' + s : s);
const jsPDFCtor = () => jsPDF;
const S = { dxf: null, nomes: [], det: null, polis: null, ctx: null, atual: null, sel: new Set(), medir: null, cache: new Map(), arquivo: 'loteamento' };
const CAMPOS = ['loteamento', 'cidade', 'rua', 'textoModelo', 'escala', 'croquiRaio', 'croquiAngulo', 'croquiGirar', 'croquiRuas', 'angulos', 'usarTabela', 'tol', 'areaMin'];
const MODELO = 'PLANTA BAIXA DO LOTE {lote} DA QUADRA {quadra}, LOCALIZADO NO LOTEAMENTO DENOMINADO {loteamento}, SITUADO NA {rua}, EM {cidade}';

// ---------- util ----------
function info(msg, erro) { const e = $('info'); e.textContent = msg; e.style.color = erro ? '#b3261e' : ''; }
function progresso(msg) { $('progresso').textContent = msg || ''; }
const respira = () => new Promise(r => setTimeout(r, 0));
function baixar(blob, nome) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function lerCampo(id) { const e = $(id); return e.type === 'checkbox' ? e.checked : e.value; }
function opcoes() {
  const o = {};
  CAMPOS.forEach(c => { o[c] = lerCampo(c); });
  o.croquiRaio = parseFloat(o.croquiRaio) || 4.5;
  o.croquiAngulo = (o.croquiAngulo || 'auto').trim() || 'auto';
  if (!/^-?\d+([.,]\d+)?$/.test(o.croquiAngulo)) o.croquiAngulo = 'auto'; else o.croquiAngulo = o.croquiAngulo.replace(',', '.');
  o.textoModelo = o.textoModelo.trim() || MODELO;
  return o;
}
function medidor() {
  if (!S.medir) S.medir = criarMedidor(jsPDFCtor());
  return S.medir;
}

// ---------- configurações guardadas ----------
function salvar() {
  const o = {}; CAMPOS.forEach(c => { o[c] = lerCampo(c); });
  try { localStorage.setItem('detalhador:v1', JSON.stringify(o)); } catch (e) { /* sem armazenamento */ }
}
function restaurar() {
  $('textoModelo').value = MODELO;
  try {
    const o = JSON.parse(localStorage.getItem('detalhador:v1') || '{}');
    for (const c of CAMPOS) if (c in o) { const e = $(c); if (e.type === 'checkbox') e.checked = !!o[c]; else e.value = o[c]; }
  } catch (e) { /* ignora */ }
}

// ---------- arquivo ----------
async function abrirTexto(texto, nome) {
  try {
    info('Lendo DXF…');
    await respira();
    S.dxf = lerDXF(texto); S.arquivo = nome.replace(/\.dxf$/i, '') || 'loteamento';
    S.det = null; S.cache.clear(); S.sel.clear();
    tabelaCamadas();
    $('s2').hidden = false; $('s3').hidden = true; $('s4').hidden = true; $('s5').hidden = true; $('dir').hidden = true;
    $('avisos').innerHTML = '';
    const n = S.dxf.ents.length, ign = Object.entries(S.dxf.ignorados).map(([k, v]) => `${k}:${v}`).join(' ');
    info(`${nome}: ${n} objetos lidos em ${S.dxf.camadas.size} camadas.` + (ign ? ` Ignorados: ${ign}.` : ''));
  } catch (e) { info(e.message, true); }
}
$('arq').addEventListener('change', async ev => {
  const f = ev.target.files[0]; if (!f) return;
  try { await abrirTexto(decodificar(await f.arrayBuffer()), f.name); } catch (e) { info(e.message, true); }
});
$('bExemplo').addEventListener('click', async () => {
  try {
    const r = await fetch(exemploUrl); if (!r.ok) throw new Error('Não achei exemplo.dxf');
    await abrirTexto(decodificar(await r.arrayBuffer()), 'exemplo.dxf');
  } catch (e) { info(e.message, true); }
});

// ---------- camadas ----------
const NAO_CONTORNO = /(cota|dim|hach|hatch|eixo|texto|legenda|moldura|carimbo|folha|viewport|vp|ponto)/i;
function tabelaCamadas() {
  S.nomes = [...S.dxf.camadas.keys()].sort((a, b) => a.localeCompare(b));
  const linhas = S.nomes.map((nome, i) => {
    const c = S.dxf.camadas.get(nome);
    const contorno = c.linhas > 0 && !NAO_CONTORNO.test(nome);
    const numeros = c.numeros > 0 && c.numeros / Math.max(1, c.textos) >= 0.5;
    return `<tr><td>${esc(nome)}${S.dxf.ocultas.has(nome) ? ' <i>(oculta)</i>' : ''}</td><td class="n">${c.linhas}</td><td class="n">${c.textos}</td>` +
      `<td>${c.linhas ? `<input type="checkbox" data-t="c" data-i="${i}" ${contorno ? 'checked' : ''}>` : ''}</td>` +
      `<td>${c.textos ? `<input type="checkbox" data-t="n" data-i="${i}" ${numeros ? 'checked' : ''}>` : ''}</td>` +
      `<td>${c.linhas ? `<input type="checkbox" data-t="r" data-i="${i}" ${contorno ? 'checked' : ''}>` : ''}</td></tr>`;
  });
  $('camadas').innerHTML = `<table><thead><tr><th>Camada</th><th>Linhas</th><th>Textos</th><th>Contorno</th><th>Números</th><th>Croqui</th></tr></thead><tbody>${linhas.join('')}</tbody></table>`;
}
function camadasMarcadas(t) {
  return new Set([...document.querySelectorAll(`#camadas input[data-t=${t}]:checked`)].map(e => S.nomes[+e.dataset.i]));
}

// ---------- detecção ----------
$('bDetectar').addEventListener('click', () => {
  if (!S.dxf) return;
  const camadasLinhas = camadasMarcadas('c');
  if (!camadasLinhas.size) { $('avisos').innerHTML = '<p>Marque ao menos uma camada de contorno.</p>'; return; }
  $('avisos').innerHTML = '<p class="ok">Detectando lotes…</p>';
  setTimeout(() => {
    try {
      const t0 = performance.now();
      const o = opcoes();
      const det = detectar(S.dxf, { camadasLinhas, camadasNumeros: camadasMarcadas('n'), tol: parseFloat(o.tol) || 0.05, areaMin: parseFloat(o.areaMin) || 5 });
      S.det = det; S.cache.clear(); S.sel.clear();
      S.polis = polilinasCroqui(S.dxf.ents, camadasMarcadas('r').size ? camadasMarcadas('r') : camadasLinhas);
      const av = det.avisos.map(a => `<p>${esc(a)}</p>`);
      av.unshift(`<p class="ok">${det.lotes.length} lotes em ${det.quadras.length} quadra(s) — ${Math.round(performance.now() - t0)} ms.</p>`);
      $('avisos').innerHTML = av.join('');
      if (!det.lotes.length) return;
      ['s3', 's4', 's5'].forEach(i => { $(i).hidden = false; }); $('dir').hidden = false;
      desenharQuadras(); reconstruirCroqui(); desenharGeral(); desenharFiltro(); desenharGrade(); desenharTabela();
      selecionar(det.lotes[0].id);
    } catch (e) { console.error(e); $('avisos').innerHTML = `<p>Erro: ${esc(e.message)}</p>`; }
  }, 30);
});

function reconstruirCroqui() {
  if (!S.det) return;
  S.ctx = { croqui: prepararCroqui(S.det, opcoes(), S.polis) };
  S.cache.clear();
}

// ---------- quadras ----------
function desenharQuadras() {
  $('quadras').innerHTML = S.det.quadras.map(q =>
    `<div class="q"><span>${q.lotes.length} lotes</span><input data-q="${q.id}" value="${esc(q.nome)}" aria-label="Nome da quadra"></div>`).join('');
}
$('quadras').addEventListener('change', ev => {
  const i = ev.target.dataset.q; if (i == null) return;
  const v = ev.target.value.trim() || String(+i + 1);
  S.det.quadras[+i].nome = v;
  S.det.lotes.forEach(l => { if (l.quadraId === +i) l.quadra = v; });
  S.cache.clear(); desenharFiltro(); desenharGrade(); desenharTabela(); refrescar();
});

// ---------- folha de um lote ----------
function areaFinal(l) { return $('usarTabela').checked && l.areaTabela != null ? l.areaTabela : l.area; }
function cenaDe(l) {
  l.areaFinal = areaFinal(l);
  return montarFolha(l, S.det, S.ctx, opcoes(), medidor());
}
function svgDe(l) {
  let s = S.cache.get(l.id);
  if (!s) { s = folhaSVG(cenaDe(l), medidor()); S.cache.set(l.id, s); }
  return s;
}
function nomeArquivo(l, ext) { return `Q${String(l.quadra).replace(/[^\w-]/g, '')}_L${pad2(l.num)}.${ext}`; }

function selecionar(id) {
  S.atual = id;
  const l = S.det.porId.get(id); if (!l) return;
  $('tituloPrevia').textContent = `Quadra ${l.quadra} · Lote ${l.num} · ${fmtArea(areaFinal(l))}`;
  $('previa').innerHTML = svgDe(l);
  document.querySelectorAll('#geral path.lote').forEach(p => p.classList.toggle('atual', +p.dataset.id === id));
  document.querySelectorAll('.mini').forEach(m => m.classList.toggle('atual', +m.dataset.id === id));
}
function refrescar() { if (S.atual != null) selecionar(S.atual); recarregarMiniaturas(); }

// ---------- visão geral ----------
function desenharGeral() {
  const { lotes, semPoligono, quadras } = S.det;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lotes) { x0 = Math.min(x0, l.bbox[0]); y0 = Math.min(y0, l.bbox[1]); x1 = Math.max(x1, l.bbox[2]); y1 = Math.max(y1, l.bbox[3]); }
  for (const p of semPoligono) { x0 = Math.min(x0, p.p[0]); y0 = Math.min(y0, p.p[1]); x1 = Math.max(x1, p.p[0]); y1 = Math.max(y1, p.p[1]); }
  const m = Math.max(x1 - x0, y1 - y0) * 0.02, w = x1 - x0 + 2 * m, h = y1 - y0 + 2 * m;
  const X = x => (x - x0 + m).toFixed(2), Y = y => (y1 - y + m).toFixed(2);
  const tams = lotes.map(l => Math.min(l.bbox[2] - l.bbox[0], l.bbox[3] - l.bbox[1])).sort((a, b) => a - b);
  const fs = (tams[Math.floor(tams.length / 2)] || 5) * 0.38;
  const cor = q => { // cor pastel por quadra, em hexadecimal
    const h = ((q * 67) % 360) / 360, sat = 0.65, lum = 0.82;
    const a = sat * Math.min(lum, 1 - lum), k = n => (n + h * 12) % 12;
    const c = n => Math.round(255 * (lum - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return '#' + [c(0), c(8), c(4)].map(v => v.toString(16).padStart(2, '0')).join('');
  };
  const o = [];
  for (const l of lotes) {
    const d = 'M' + l.poly.map(p => X(p[0]) + ' ' + Y(p[1])).join('L') + 'Z';
    o.push(`<path class="lote" data-id="${l.id}" d="${d}" fill="${cor(l.quadraId)}"><title>Q${esc(l.quadra)} L${esc(l.num)} — ${fmtArea(l.area)}</title></path>`);
  }
  for (const l of lotes) o.push(`<text x="${X(l.anc[0])}" y="${Y(l.anc[1])}" font-size="${fs.toFixed(2)}" text-anchor="middle" dominant-baseline="central" fill="#13284f" pointer-events="none">${esc(l.num)}</text>`);
  for (const q of quadras)
    o.push(`<text x="${X(q.centro[0])}" y="${Y(q.centro[1])}" font-size="${(fs * 2.1).toFixed(2)}" text-anchor="middle" fill="#193d77" fill-opacity=".2" font-weight="bold" pointer-events="none">Q${esc(q.nome)}</text>`);
  for (const p of semPoligono) o.push(`<circle cx="${X(p.p[0])}" cy="${Y(p.p[1])}" r="${(fs * 0.9).toFixed(2)}" fill="#d9261c" fill-opacity=".85"><title>Número ${esc(p.num)} sem polígono fechado</title></circle>`);
  $('geral').innerHTML = `<svg viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" xmlns="http://www.w3.org/2000/svg">${o.join('')}</svg>`;
}
$('geral').addEventListener('click', ev => {
  const p = ev.target.closest('path.lote'); if (p) selecionar(+p.dataset.id);
});

// ---------- todas as folhas ----------
let obs = null;
function desenharFiltro() {
  const v = $('filtroQuadra').value;
  $('filtroQuadra').innerHTML = '<option value="">Todas</option>' + S.det.quadras.map(q => `<option value="${esc(q.nome)}">${esc(q.nome)}</option>`).join('');
  if ([...$('filtroQuadra').options].some(o => o.value === v)) $('filtroQuadra').value = v;
}
function lotesVisiveis() {
  const f = $('filtroQuadra').value;
  return S.det.lotes.filter(l => !f || l.quadra === f);
}
function desenharGrade() {
  const g = $('grade');
  if (obs) obs.disconnect();
  g.innerHTML = lotesVisiveis().map(l =>
    `<div class="mini" data-id="${l.id}"><div class="cab"><input type="checkbox" ${S.sel.has(l.id) ? 'checked' : ''} aria-label="Selecionar"><span>Q${esc(l.quadra)} · L${esc(l.num)} · ${fmtArea(areaFinal(l))}</span></div><div class="svg"></div></div>`).join('');
  obs = new IntersectionObserver(es => {
    for (const e of es) {
      const id = +e.target.dataset.id, alvo = e.target.querySelector('.svg');
      if (e.isIntersecting) { if (!alvo.firstChild) alvo.innerHTML = svgDe(S.det.porId.get(id)); }
      else alvo.innerHTML = '';
    }
  }, { rootMargin: '800px 0px' });
  g.querySelectorAll('.mini').forEach(m => obs.observe(m));
  $('selTodos').checked = false;
}
function recarregarMiniaturas() {
  document.querySelectorAll('.mini').forEach(m => {
    const l = S.det.porId.get(+m.dataset.id), alvo = m.querySelector('.svg');
    m.querySelector('.cab span').textContent = `Q${l.quadra} · L${l.num} · ${fmtArea(areaFinal(l))}`;
    if (alvo.firstChild) alvo.innerHTML = svgDe(l);
  });
}
$('grade').addEventListener('click', ev => {
  const m = ev.target.closest('.mini'); if (!m) return;
  const id = +m.dataset.id;
  if (ev.target.matches('input[type=checkbox]')) { ev.target.checked ? S.sel.add(id) : S.sel.delete(id); return; }
  selecionar(id); document.querySelector('.previa').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('selTodos').addEventListener('change', ev => {
  for (const l of lotesVisiveis()) ev.target.checked ? S.sel.add(l.id) : S.sel.delete(l.id);
  document.querySelectorAll('.mini input[type=checkbox]').forEach(c => { c.checked = ev.target.checked; });
});
$('filtroQuadra').addEventListener('change', desenharGrade);

// ---------- tabela ----------
function desenharTabela() {
  const linhas = S.det.lotes.map(l => {
    const dif = l.areaTabela != null ? l.areaTabela - l.area : null;
    const ruim = dif != null && Math.abs(dif) > Math.max(0.5, l.area * 0.005);
    return `<tr data-id="${l.id}"><td>${esc(l.quadra)}</td><td>${esc(l.num)}</td><td class="n">${l.area.toFixed(2).replace('.', ',')}</td>` +
      `<td><input data-a="${l.id}" value="${l.areaTabela != null ? l.areaTabela.toFixed(2).replace('.', ',') : ''}" inputmode="decimal"></td>` +
      `<td class="n" ${ruim ? 'style="color:#b3261e;font-weight:bold"' : ''}>${dif != null ? dif.toFixed(2).replace('.', ',') : ''}</td>` +
      `<td class="n">${l.perimetro.toFixed(2).replace('.', ',')}</td><td>${esc(l.rua)}</td></tr>`;
  });
  $('tabela').innerHTML = `<table><thead><tr><th>Quadra</th><th>Lote</th><th>Área desenho</th><th>Área projeto</th><th>Dif.</th><th>Perím.</th><th>Rua</th></tr></thead><tbody>${linhas.join('')}</tbody></table>`;
}
const num = s => {
  s = String(s).replace(/\s|m²|m2/gi, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const v = parseFloat(s); return isNaN(v) ? null : v;
};
$('tabela').addEventListener('click', ev => {
  const tr = ev.target.closest('tr[data-id]'); if (tr && !ev.target.matches('input')) selecionar(+tr.dataset.id);
});
$('tabela').addEventListener('change', ev => {
  const id = ev.target.dataset.a; if (id == null) return;
  const l = S.det.porId.get(+id); l.areaTabela = num(ev.target.value);
  S.cache.delete(l.id); desenharTabela(); refrescar();
});
const normQ = s => String(s).toUpperCase().replace(/^0+(?=\d)/, '');
$('bAreas').addEventListener('click', () => {
  if (!S.det) return;
  const unica = S.det.quadras.length === 1;
  let ok = 0; const falhas = [];
  for (const linha of $('areasTxt').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
    let p = linha.split(/[;\t]/).map(s => s.trim());
    if (p.length === 1) p = linha.split(/\s+/);
    let q = null, n, a;
    if (p.length >= 3) [q, n, a] = p; else [n, a] = p;
    const nn = numeroDoTexto(n || ''), area = num(a || '');
    if (!nn || area == null) { falhas.push(linha); continue; }
    const cands = S.det.lotes.filter(l => l.num === nn.chave && (q != null ? normQ(l.quadra) === normQ(q) : true));
    if (cands.length !== 1 || (q == null && !unica && cands.length > 1)) { falhas.push(linha); continue; }
    cands[0].areaTabela = area; ok++;
  }
  $('infoAreas').textContent = `${ok} área(s) aplicada(s).` + (falhas.length ? ` Não reconhecidas: ${falhas.slice(0, 5).join(' | ')}${falhas.length > 5 ? '…' : ''}` : '');
  S.cache.clear(); desenharTabela(); desenharGrade(); refrescar();
});

// ---------- abas ----------
function aba(qual) {
  [['aGeral', 'pGeral'], ['aFolhas', 'pFolhas'], ['aTabela', 'pTabela']].forEach(([a, p]) => {
    $(a).setAttribute('aria-pressed', String(a === qual)); $(p).hidden = a !== qual;
  });
}
$('aGeral').onclick = () => aba('aGeral'); $('aFolhas').onclick = () => { aba('aFolhas'); recarregarMiniaturas(); }; $('aTabela').onclick = () => aba('aTabela');

// ---------- opções ----------
let tmr = 0;
function aoMudar() {
  clearTimeout(tmr);
  tmr = setTimeout(() => {
    salvar();
    if (!S.det) return;
    reconstruirCroqui(); recarregarMiniaturas(); selecionar(S.atual ?? S.det.lotes[0].id); desenharGrade(); desenharTabela();
  }, 250);
}
['s3'].forEach(s => $(s).addEventListener('input', aoMudar));
['tol', 'areaMin'].forEach(i => $(i).addEventListener('input', salvar));

// ---------- downloads ----------
function escolhidos() {
  if (S.sel.size) return S.det.lotes.filter(l => S.sel.has(l.id));
  return null;
}
$('bPdf').addEventListener('click', () => {
  const J = jsPDFCtor(); if (!J) { progresso('jsPDF não carregou (sem internet?).'); return; }
  const l = S.det.porId.get(S.atual); if (!l) return;
  const doc = gerarPDF(J, [cenaDe(l)], medidor(), `Q${l.quadra} L${l.num}`);
  baixar(doc.output('blob'), nomeArquivo(l, 'pdf'));
});
$('bZip').addEventListener('click', async () => {
  const J = jsPDFCtor(); if (!J || !JSZip) { progresso('Bibliotecas não carregaram.'); return; }
  const ls = escolhidos(); if (!ls) { progresso('Marque as folhas em "Todas as folhas".'); return; }
  const zip = new JSZip(); let i = 0;
  for (const l of ls) {
    const doc = gerarPDF(J, [cenaDe(l)], medidor(), `Q${l.quadra} L${l.num}`);
    zip.file(nomeArquivo(l, 'pdf'), doc.output('arraybuffer'));
    if (++i % 3 === 0) { progresso(`Gerando PDFs ${i}/${ls.length}…`); await respira(); }
  }
  progresso('Compactando…'); await respira();
  baixar(await zip.generateAsync({ type: 'blob' }), `${S.arquivo}_lotes.zip`);
  progresso(`${ls.length} PDF(s) gerado(s).`);
});
$('bPdfUnico').addEventListener('click', async () => {
  const J = jsPDFCtor(); if (!J) { progresso('jsPDF não carregou (sem internet?).'); return; }
  const ls = escolhidos(); if (!ls) { progresso('Marque as folhas em "Todas as folhas".'); return; }
  progresso('Gerando PDF…'); await respira();
  const doc = gerarPDF(J, ls.map(cenaDe), medidor(), S.arquivo);
  baixar(doc.output('blob'), `${S.arquivo}_lotes.pdf`);
  progresso(`${ls.length} folha(s) em um PDF.`);
});
$('bCsv').addEventListener('click', () => {
  if (!S.det) return;
  const ls = escolhidos() || S.det.lotes;
  ls.forEach(l => { l.areaFinal = areaFinal(l); });
  baixar(new Blob([gerarCSV(S.det, ls)], { type: 'text/csv;charset=utf-8' }), `${S.arquivo}_lotes.csv`);
});

restaurar();
