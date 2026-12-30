import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {decodificarDxf,lerDxf,polilinha} from '../src/engine/readers/dxf.js';

const dxf=(...ents)=>['0','SECTION','2','ENTITIES',...ents.flat(),'0','ENDSEC','0','EOF'].join('\n');
const lw=(camada,pts,fechada=1,bulges=[])=>['0','LWPOLYLINE','8',camada,'90',String(pts.length),'70',String(fechada),
  ...pts.flatMap(([x,y],i)=>['10',String(x),'20',String(y),...(bulges[i]?['42',String(bulges[i])]:[])])];

describe('lerDxf',()=>{
  it('lê LWPOLYLINE fechada como polígono fechado',()=>{
    const {entidades}=lerDxf(dxf(lw('LOTES',[[0,0],[10,0],[10,10],[0,10]])));
    expect(entidades).toHaveLength(1);
    expect(entidades[0]).toMatchObject({camada:'LOTES',fechada:true});
    expect(entidades[0].pts).toEqual([[0,0],[10,0],[10,10],[0,10],[0,0]]);
  });
  it('lê LINE, TEXT e conta entidades não suportadas',()=>{
    const {entidades,ignorados}=lerDxf(dxf(
      ['0','LINE','8','RUA','10','0','20','0','11','5','21','0'],
      ['0','TEXT','8','TXT','10','1','20','2','1','Lote 1'],
      ['0','CIRCLE','8','X','10','0','20','0','40','1']));
    expect(entidades[0]).toMatchObject({camada:'RUA',pts:[[0,0],[5,0]],fechada:false});
    expect(entidades[1]).toMatchObject({camada:'TXT',pts:[[1,2]],texto:'Lote 1'});
    expect(ignorados).toEqual({CIRCLE:1});
  });
  it('limpa formatação de MTEXT',()=>{
    const {entidades}=lerDxf(dxf(['0','MTEXT','8','T','10','0','20','0','1','{\\fArial|b0;Quadra\\PA} \\U+00C1rea']));
    expect(entidades[0].texto).toBe('Quadra A Área');
  });
  it('lê POLYLINE com VERTEX/SEQEND e ignora espaço de papel',()=>{
    const v=(x,y)=>['0','VERTEX','8','L','10',String(x),'20',String(y)];
    const {entidades}=lerDxf(dxf(['0','POLYLINE','8','L','70','1'],v(0,0),v(4,0),v(4,4),['0','SEQEND'],
      ['0','LINE','8','P','67','1','10','0','20','0','11','1','21','1']));
    expect(entidades).toHaveLength(1);
    expect(entidades[0].fechada).toBe(true);
  });
  it('retorna camadas desligadas ou congeladas em ocultas',()=>{
    const t=['0','SECTION','2','TABLES','0','LAYER','2','DESL','62','-7','0','LAYER','2','CONG','70','1','62','7',
      '0','LAYER','2','OK','62','7','0','ENDSEC','0','EOF'].join('\n');
    expect([...lerDxf(t).ocultas].sort()).toEqual(['CONG','DESL']);
  });
  it('lê o exemplo do repositório',()=>{
    const t=decodificarDxf(readFileSync(new URL('../examples/exemplo-lotes.dxf',import.meta.url)));
    const {entidades}=lerDxf(t);
    expect(entidades.filter(e=>e.fechada)).toHaveLength(3);
    expect(entidades.filter(e=>e.texto)).toHaveLength(1);
  });
});

describe('polilinha',()=>{
  it('converte bulge 1 em semicírculo',()=>{
    const e=polilinha({camada:'A',v:[[0,0,1],[2,0,0]],f:0});
    for(const [x,y] of e.pts)expect(Math.hypot(x-1,y)).toBeCloseTo(1,9);
    expect(e.pts.at(-1)).toEqual([2,0]);
  });
  it('ignora polilinha com menos de 2 vértices',()=>{
    expect(polilinha({camada:'A',v:[[0,0,0]],f:1})).toBeNull();
  });
});

describe('decodificarDxf',()=>{
  it('recusa DXF binário',()=>{
    expect(decodificarDxf(new TextEncoder().encode('AutoCAD Binary DXF\r\n'))).toBeNull();
  });
  it('usa windows-1252 em versões antigas',()=>{
    const bytes=Uint8Array.from([...new TextEncoder().encode('9\n$ACADVER\n1\nAC1015\n1\nLote '),0xc1,0x0a]);
    expect(decodificarDxf(bytes)).toContain('Lote Á');
  });
});
