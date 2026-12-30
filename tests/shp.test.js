import {describe,it,expect} from 'vitest';
import {shapefile,dbf,prjSirgasUtm} from '../src/engine/exporters/shp.js';

const quad=(x,y,w)=>[[x,y],[x,y+w],[x+w,y+w],[x+w,y],[x,y]];
const be=(u,o)=>new DataView(u.buffer).getInt32(o);
const le=(u,o)=>new DataView(u.buffer).getInt32(o,true);

describe('shapefile',()=>{
  const lista=[{pts:quad(0,0,10)},{pts:quad(20,0,10)}];
  const {shp,shx}=shapefile(lista,5);
  it('grava cabeçalho válido',()=>{
    expect(be(shp,0)).toBe(9994);
    expect(be(shp,24)*2).toBe(shp.length);
    expect(le(shp,28)).toBe(1000);
    expect(le(shp,32)).toBe(5);
    const d=new DataView(shp.buffer);
    expect([36,44,52,60].map(o=>d.getFloat64(o,true))).toEqual([0,0,30,10]);
  });
  it('grava um registro por feição e índice .shx coerente',()=>{
    expect(shx.length).toBe(100+8*2);
    expect(be(shx,100)).toBe(50);
    expect(be(shp,100)).toBe(1);
    const o2=be(shx,108)*2;
    expect(be(shp,o2)).toBe(2);
  });
  it('grava pontos (tipo 1)',()=>{
    const {shp}=shapefile([{pts:[[1,2]]}],1);
    expect(shp.length).toBe(100+8+20);
    expect(new DataView(shp.buffer).getFloat64(112,true)).toBe(1);
  });
});

describe('dbf',()=>{
  it('grava campos camada, texto e area_m2',()=>{
    const u=dbf([{camada:'LOTES',texto:'Area 1',area:2500}]);
    const d=new DataView(u.buffer);
    expect(d.getUint32(4,true)).toBe(1);
    expect(d.getUint16(8,true)).toBe(129);
    expect(d.getUint16(10,true)).toBe(373);
    const reg=new TextDecoder().decode(u.subarray(129,129+373));
    expect(reg.slice(1,6)).toBe('LOTES');
    expect(reg.slice(101,107)).toBe('Area 1');
    expect(reg.slice(355).trim()).toBe('2500.00');
    expect(u.at(-1)).toBe(26);
  });
});

describe('prjSirgasUtm',()=>{
  it('usa o meridiano central da zona',()=>{
    expect(prjSirgasUtm(23)).toContain('Zone_23S');
    expect(prjSirgasUtm(23)).toContain('PARAMETER["Central_Meridian",-45.0]');
    expect(prjSirgasUtm(22)).toContain('PARAMETER["Central_Meridian",-51.0]');
  });
});
