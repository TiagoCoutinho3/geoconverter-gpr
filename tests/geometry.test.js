import {describe,it,expect} from 'vitest';
import {area,centroide,pontoDentro} from '../src/engine/geometry/polygon.js';
import {analisarPoligonos} from '../src/engine/analysis/duplicates.js';

const quad=(x,y,w)=>[[x,y],[x+w,y],[x+w,y+w],[x,y+w],[x,y]];

describe('polígono',()=>{
  it('calcula área em qualquer sentido e com coordenadas UTM grandes',()=>{
    expect(area(quad(520000,7515000,50))).toBeCloseTo(2500,6);
    expect(area([...quad(0,0,10)].reverse())).toBe(100);
  });
  it('calcula centroide',()=>{
    const [x,y]=centroide(quad(520000,7515000,50));
    expect(x).toBeCloseTo(520025,6);expect(y).toBeCloseTo(7515025,6);
  });
  it('testa ponto dentro',()=>{
    expect(pontoDentro([5,5],quad(0,0,10))).toBe(true);
    expect(pontoDentro([15,5],quad(0,0,10))).toBe(false);
  });
});

describe('analisarPoligonos',()=>{
  const p=pts=>({camada:'L',pts,fechada:true});
  it('remove repetidos',()=>{
    expect(analisarPoligonos([p(quad(0,0,10)),p(quad(0,0,10)),p(quad(20,0,10))])).toHaveLength(2);
  });
  it('marca contorno que abraça vários lotes',()=>{
    const [contorno,a,b]=analisarPoligonos([p(quad(0,0,20).map(([x,y])=>[x,y/2])),p(quad(0,0,10)),p(quad(10,0,10))]);
    expect(contorno.contorno).toBe(true);
    expect(a.contorno).toBe(false);expect(b.contorno).toBe(false);
  });
});
