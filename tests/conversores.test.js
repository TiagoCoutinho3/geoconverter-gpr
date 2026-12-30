import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {DOMParser} from '@xmldom/xmldom';
import JSZip from 'jszip';
import {lerArquivos} from '../src/engine/readers/index.js';
import {converter} from '../src/engine/converters/index.js';
import {feicoesSimples} from '../src/engine/core/feature.js';

const dxfBuf=readFileSync(new URL('../examples/exemplo-lotes.dxf',import.meta.url));
const ler=(nome,buf)=>lerArquivos([{nome,buf:buf instanceof Uint8Array?buf:new TextEncoder().encode(buf)}],{zona:23,Parser:DOMParser});
const tipos=fc=>feicoesSimples(fc).map(f=>f.geometry.type).sort().join(',');
const perto=(a,b,tol=1e-6)=>a.every((v,i)=>Math.abs(v-b[i])<tol);

describe('conversões a partir do DXF de exemplo',async()=>{
  const {fc,formato}=await ler('a.dxf',new Uint8Array(dxfBuf));
  const ref=tipos(fc),c0=feicoesSimples(fc).find(f=>f.geometry.type==='Polygon').geometry.coordinates[0][0];
  const ida=async f=>(await converter(fc,f,{zona:23,nome:'teste'}));
  it('lê o DXF como WGS84',()=>{
    expect(formato).toBe('DXF');
    expect(Math.abs(c0[0])).toBeLessThan(180);
    expect(ref).toContain('Polygon');
  });
  for(const [f,nome] of [['geojson','teste.geojson'],['kml','teste.kml'],['kmz','teste.kmz'],['shp','teste.zip'],['dxf','teste.dxf']]){
    it(`ida e volta por ${f}`,async()=>{
      const r=await ida(f);
      expect(r.nome).toBe(nome);
      const dados=typeof r.dados==='string'?new TextEncoder().encode(r.dados):r.dados;
      const volta=await ler(nome,dados);
      expect(tipos(volta.fc)).toBe(ref);
      const pol=feicoesSimples(volta.fc).filter(x=>x.geometry.type==='Polygon').flatMap(x=>x.geometry.coordinates[0]);
      expect(pol.some(p=>perto(p,c0,1e-7))).toBe(true);
    });
  }
  it('Shapefile tem .shp, .shx, .dbf, .prj e .cpg com atributos',async()=>{
    const z=await JSZip.loadAsync((await ida('shp')).dados);
    expect(Object.keys(z.files)).toEqual(expect.arrayContaining(['poligonos.shp','poligonos.shx','poligonos.dbf','poligonos.prj','poligonos.cpg']));
    const volta=await ler('t.zip',(await ida('shp')).dados);
    expect(volta.fc.features.find(f=>f.geometry.type==='Polygon').properties.area_m2).toBeGreaterThan(0);
  });
});

describe('leitores',()=>{
  it('lê GeoJSON com geometria solta',async()=>{
    const {fc}=await ler('a.json',JSON.stringify({type:'Point',coordinates:[-44,-22]}));
    expect(fc.features[0].geometry.coordinates).toEqual([-44,-22]);
  });
  it('converte GeoJSON em UTM sem CRS para WGS84 e avisa',async()=>{
    const {fc,avisos}=await ler('a.geojson',JSON.stringify({type:'Point',coordinates:[500000,7500000]}));
    expect(fc.features[0].geometry.coordinates[0]).toBeCloseTo(-45,5);
    expect(avisos.join()).toMatch(/UTM 23S/);
  });
  it('lê nome do Placemark do KML',async()=>{
    const {fc}=await ler('a.kml','<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>Lote 1</name><Point><coordinates>-44,-22</coordinates></Point></Placemark></kml>');
    expect(fc.features[0].properties.texto).toBe('Lote 1');
  });
  it('recusa DWG com orientação',async()=>{
    await expect(ler('a.dwg',new Uint8Array(4))).rejects.toThrow(/DXF/);
  });
});
