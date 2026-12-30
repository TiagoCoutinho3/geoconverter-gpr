import {describe,it,expect} from 'vitest';
import {azimute,gms,vertices,memorial,textoMemorial} from '../src/engine/reports/memorial.js';
import {identificarLotes,textosLivres} from '../src/engine/identification/lot.js';
import {docxMemorialBuffer} from '../src/engine/exporters/memorial-docx.js';

const ret=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
const X=600000,Y=7500000;
const poligonos=[ret(X,Y,10,20),ret(X+10,Y,10,20),ret(X+20,Y,10,20)].map(pts=>({pts}));
const textos=[
  {pt:[X+5,Y+10],texto:'LOTE 01'},{pt:[X+15,Y+10],texto:'LOTE 02'},{pt:[X+25,Y+10],texto:'LOTE 03'},
  {pt:[X+15,Y+12],texto:'200,00 m²'},{pt:[X+15,Y-6],texto:'RUA DAS FLORES'},
];

describe('ângulos',()=>{
  it('azimute a partir do norte, sentido horário',()=>{
    expect(azimute([0,0],[0,1])).toBe(0);
    expect(azimute([0,0],[1,0])).toBe(90);
    expect(azimute([0,0],[0,-1])).toBe(180);
    expect(azimute([0,0],[-1,0])).toBe(270);
  });
  it('formata graus, minutos e segundos',()=>{
    expect(gms(45.5)).toBe(`45°30'00"`);
    expect(gms(359.99999)).toBe(`0°00'00"`);
  });
  it('ordena vértices em sentido horário a partir do mais ao norte',()=>{
    expect(vertices(ret(0,0,10,20))).toEqual([[0,20],[10,20],[10,0],[0,0]]);
  });
});

describe('memorial com confrontantes',()=>{
  const lotes=identificarLotes(poligonos,textos);
  const ruas=textosLivres(lotes,textos);
  const m=memorial(lotes[1],{lotes,ruas});
  it('identifica lotes pelo texto interno, ignorando áreas escritas',()=>{
    expect(lotes.map(l=>l.nome)).toEqual(['LOTE 01','LOTE 02','LOTE 03']);
  });
  it('calcula área, perímetro, distâncias e azimutes',()=>{
    expect(m.area).toBeCloseTo(200,6);
    expect(m.perimetro).toBeCloseTo(60,6);
    expect(m.lados.map(l=>Math.round(l.azimute))).toEqual([90,180,270,0]);
    expect(m.lados.map(l=>l.distancia)).toEqual([10,20,10,20]);
  });
  it('encontra lotes vizinhos e logradouro',()=>{
    expect(m.lados.map(l=>l.confrontante.nome)).toEqual(['confrontante não identificado','LOTE 03','RUA DAS FLORES','LOTE 01']);
  });
  it('gera texto e DOCX',async()=>{
    const t=textoMemorial(m,23).join('\n');
    expect(t).toMatch(/vértice V1, de coordenadas N 7\.500\.020,000 m e E 600\.010,000 m/);
    expect(t).toMatch(/Meridiano Central -45°/);
    const b=await docxMemorialBuffer([m],23);
    expect(b.subarray(0,2).toString()).toBe('PK');
  });
});
