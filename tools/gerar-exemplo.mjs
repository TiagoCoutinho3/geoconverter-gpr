// Gera detalhador/exemplo.dxf: loteamento FICTÍCIO (sem dados reais) para teste e demonstração.
// Uso: node tools/gerar-exemplo.mjs
import { writeFileSync } from 'node:fs';

const OX = 282000, OY = 7445000; // coordenadas tipo UTM
const out = [];
const g = (c, v) => out.push(String(c), String(v));
const linha = (camada, x1, y1, x2, y2) => { g(0, 'LINE'); g(8, camada); g(10, x1 + OX); g(20, y1 + OY); g(30, 0); g(11, x2 + OX); g(21, y2 + OY); g(31, 0); };
const arco = (camada, cx, cy, r, a0, a1) => { g(0, 'ARC'); g(8, camada); g(10, cx + OX); g(20, cy + OY); g(30, 0); g(40, r); g(50, a0); g(51, a1); };
const texto = (camada, x, y, s, h = 2.5, rot = 0) => { g(0, 'TEXT'); g(8, camada); g(10, x + OX); g(20, y + OY); g(30, 0); g(40, h); g(1, s); g(50, rot); g(72, 1); g(73, 2); g(11, x + OX); g(21, y + OY); g(31, 0); };

// bloco retangular com cantos arredondados (raio R), duas fileiras de lotes
function quadra(x0, y0, nCol, largLote, profLote, R, numero, primeiro, buracos = []) {
  const W = nCol * largLote, H = 2 * profLote, L = 'LOTES';
  // contorno
  linha(L, x0 + R, y0, x0 + W - R, y0);
  linha(L, x0 + W, y0 + R, x0 + W, y0 + H - R);
  linha(L, x0 + W - R, y0 + H, x0 + R, y0 + H);
  linha(L, x0, y0 + H - R, x0, y0 + R);
  arco(L, x0 + W - R, y0 + R, R, 270, 360);
  arco(L, x0 + W - R, y0 + H - R, R, 0, 90);
  arco(L, x0 + R, y0 + H - R, R, 90, 180);
  arco(L, x0 + R, y0 + R, R, 180, 270);
  // divisa entre fileiras
  linha(L, x0, y0 + profLote, x0 + W, y0 + profLote);
  // divisas dos lotes
  for (let i = 1; i < nCol; i++) {
    const x = x0 + i * largLote, gap = buracos.includes(i) ? 0.03 : 0;
    linha(L, x, y0, x, y0 + profLote - gap);
    linha(L, x, y0 + profLote + gap, x, y0 + H);
  }
  // números: fileira de baixo 1..n (esq->dir), de cima n+1..2n (dir->esq)
  for (let i = 0; i < nCol; i++) {
    texto('NUM_LOTES', x0 + (i + 0.5) * largLote, y0 + profLote / 2, String(primeiro + i));
    texto('NUM_LOTES', x0 + (nCol - i - 0.5) * largLote, y0 + profLote * 1.5, String(primeiro + nCol + i));
  }
  texto('QUADRAS', x0 + W / 2, y0 + profLote + 0.0, 'QUADRA ' + numero, 3.5);
  return { x0, y0, W, H };
}

g(0, 'SECTION'); g(2, 'ENTITIES');
const q1 = quadra(0, 0, 8, 10, 25, 6, 1, 1, [3]);        // 16 lotes, 1 vão de 3 cm
const q2 = quadra(0, 80, 6, 12, 22, 5, 2, 1);            // 12 lotes
const q3 = quadra(110, 0, 5, 14, 28, 0.001, 3, 1);       // 10 lotes, quase sem arredondamento (R mínimo)
// perímetro do loteamento
linha('PERIMETRO', -15, -15, 200, -15); linha('PERIMETRO', 200, -15, 200, 140);
linha('PERIMETRO', 200, 140, -15, 140); linha('PERIMETRO', -15, 140, -15, -15);
// nomes de rua
texto('RUAS', 40, 62, 'RUA A', 3.5);
texto('RUAS', 140, 66, 'AV. PRINCIPAL', 3.5);
texto('RUAS', 90, 30, 'RUA B', 3.5, 90);
texto('RUAS', 90, 110, 'RUA B', 3.5, 90);
texto('RUAS', 60, -8, 'RUA DAS FLORES', 3.5);
// cotas e lixo (devem ser ignorados)
texto('COTAS', 5, 12, '10.00', 1.5);
g(0, 'POINT'); g(8, 'PONTOS'); g(10, OX); g(20, OY);
g(0, 'ENDSEC'); g(0, 'EOF');

// monta pares de linhas no formato DXF
let s = '';
for (let i = 0; i < out.length; i += 2) s += String(out[i]).padStart(3) + '\n' + out[i + 1] + '\n';
writeFileSync(new URL('../detalhador/exemplo.dxf', import.meta.url), s);
console.log('exemplo.dxf gerado:', out.length / 2, 'pares');
