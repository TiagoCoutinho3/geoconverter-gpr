import {describe,it,expect,vi,afterEach} from 'vitest';
import {geomGpkg,buscarRtree} from '../src/engine/territorio/gpkg.js';
import {analisar,areaDeEstudo,localizacao,areaMulti,circulo} from '../src/engine/territorio/analise.js';
import {geoParaUtm,utmParaGeo} from '../src/engine/core/crs.js';
import {obterMalhaEstado} from '../src/app/territorio.js';

vi.mock('leaflet',()=>({default:{}}));

function blobGpkg(aneis,le=true){
  const pts=aneis.reduce((t,a)=>t+a.length,0),n=8+32+18+4*aneis.length+16*pts;
  const b=new Uint8Array(n),v=new DataView(b.buffer);
  b.set([0x47,0x50,0,le?3:2]);v.setInt32(4,4674,le);
  let o=40;b[o]=le?1:0;v.setUint32(o+1,6,le);v.setUint32(o+5,1,le);o+=9;
  b[o]=le?1:0;v.setUint32(o+1,3,le);v.setUint32(o+5,aneis.length,le);o+=9;
  for(const a of aneis){v.setUint32(o,a.length,le);o+=4;for(const [x,y] of a){v.setFloat64(o,x,le);v.setFloat64(o+8,y,le);o+=16}}
  return b;
}

describe('GeoPackage',()=>{
  it('lê MultiPolygon com envelope, nas duas ordens de bytes',()=>{
    const anel=[[0,0],[1,0],[1,1],[0,0]];
    for(const le of [true,false])expect(geomGpkg(blobGpkg([anel],le))).toEqual({type:'MultiPolygon',coordinates:[[anel]]});
  });
  it('percorre o R-tree filtrando pela caixa',async()=>{
    const no=(nivel,cel)=>{const b=new Uint8Array(4+24*cel.length),v=new DataView(b.buffer);v.setUint16(0,nivel);v.setUint16(2,cel.length);
      cel.forEach(([id,x0,x1,y0,y1],i)=>{const o=4+24*i;v.setBigInt64(o,BigInt(id));[x0,x1,y0,y1].forEach((c,k)=>v.setFloat32(o+8+4*k,c))});return b};
    const nos={1:no(1,[[2,0,10,0,10],[3,20,30,20,30]]),2:no(0,[[11,0,1,0,1],[12,5,6,5,6]]),3:no(0,[[13,20,21,20,21]])};
    const lidos=[];
    const ids=await buscarRtree(async n=>{lidos.push(n);return nos[n]},[0.5,0.5,5.5,5.5]);
    expect(ids).toEqual([11,12]);
    expect(lidos).not.toContain(3);
  });
});

describe('malha estadual do IBGE',()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it('carrega o limite estadual em GeoJSON pelo código da UF',async()=>{
    const limite={type:'FeatureCollection',features:[]};
    const fetchMock=vi.fn(async()=>({ok:true,json:async()=>limite}));
    vi.stubGlobal('fetch',fetchMock);
    await expect(obterMalhaEstado(33)).resolves.toBe(limite);
    expect(fetchMock.mock.calls[0][0]).toContain('/malhas/estados/33?');
    expect(fetchMock.mock.calls[0][0]).toContain('formato=application/vnd.geo+json');
  });
});

describe('análise territorial',()=>{
  const z=23,u=geoParaUtm(z),g=utmParaGeo(z),E=600000,N=7500000;
  const quad=(x0,y0,x1,y1)=>({type:'Polygon',coordinates:[[[x0,y0],[x1,y0],[x1,y1],[x0,y1],[x0,y0]].map(p=>g([E+p[0],N+p[1]]))]});
  const setor=(cod,geom,pop,renda,extra={})=>({props:{CD_SETOR:cod,NM_UF:'Rio de Janeiro',NM_MUN:'Teste',SITUACAO:'Urbana',v0001:pop,v0002:pop/2,v0003:pop/2*0.8,v0004:pop/2*0.2,v0005:pop/2*0.9,v0006:pop/2*0.1,v0007:pop/3,v0008:pop/2*0.1,v0009:pop/2*0.05,renda,...extra},geometry:geom});
  const setores=[
    setor('A',quad(-5000,-5000,0,5000),1000,[100,300,2000,1500],{NM_BAIRRO:'Centro'}),
    setor('B',quad(0,-5000,5000,5000),3000,[300,900,4000,3000],{NM_BAIRRO:'Norte'}),
  ];
  const terreno={type:'FeatureCollection',features:[{type:'Feature',properties:{},geometry:quad(-100,-50,300,50)}]};

  it('divide o terreno entre setores pela área',()=>{
    const r=analisar(areaDeEstudo(terreno),setores,{raio:1000});
    expect(r.terreno.area).toBeCloseTo(40000,0);
    expect(r.setores.map(s=>s.props.CD_SETOR)).toEqual(['B','A']);
    expect(r.setores[0].pct).toBeCloseTo(75,1);
    const loc=localizacao(r.setores);
    expect(loc.find(l=>l.rotulo==='Bairro').valores.map(v=>v.nome)).toEqual(['Norte','Centro']);
  });

  it('estima o entorno pela fração de área de cada setor',()=>{
    const r=analisar(areaDeEstudo(terreno),setores,{raio:1000});
    const circ=areaMulti(circulo([0,0],1000)),frac=circ/2/5e7;
    // centro do terreno em x=100: um pouco mais de metade do círculo no setor B
    expect(r.entorno.populacao).toBeGreaterThan(frac*4000*0.9);
    expect(r.entorno.populacao).toBeLessThan(frac*4000*1.4);
    expect(r.entorno.rendaMedia).toBeGreaterThan(2000);
    expect(r.entorno.rendaMedia).toBeLessThan(4000);
    expect(r.entorno.densidade).toBeCloseTo(r.entorno.populacao/(r.entorno.area/1e6),6);
  });

  it('calcula indicadores de viabilidade imobiliária',()=>{
    const r=analisar(areaDeEstudo(terreno),setores,{raio:1000});
    const e=r.entorno;
    
    // Verificar que os novos campos existem
    expect(e.taxaVacancia).toBeDefined();
    expect(e.mediaMoradores).toBeDefined();
    expect(e.proporcaoParticulares).toBeDefined();
    expect(e.proporcaoColetivos).toBeDefined();
    expect(e.domiciliosVagos).toBeDefined();
    expect(e.domiciliosOcasional).toBeDefined();
    
    // Verificar cálculos básicos
    expect(e.domicilios).toBeGreaterThan(0);
    expect(e.domiciliosOcupados).toBeGreaterThan(0);
    
    // Taxa de vacância deve ser entre 0 e 100
    if(e.taxaVacancia!=null){
      expect(e.taxaVacancia).toBeGreaterThanOrEqual(0);
      expect(e.taxaVacancia).toBeLessThanOrEqual(100);
    }
    
    // Média de moradores deve ser positiva
    if(e.mediaMoradores!=null){
      expect(e.mediaMoradores).toBeGreaterThan(0);
    }
    
    // Proporções devem somar 100% (ou ser null se não houver dados)
    if(e.proporcaoParticulares!=null&&e.proporcaoColetivos!=null){
      expect(e.proporcaoParticulares+e.proporcaoColetivos).toBeCloseTo(100,1);
    }
  });

  it('aceita um ponto como área de estudo',()=>{
    const p=g([E-10,N]);
    const r=analisar(areaDeEstudo({type:'FeatureCollection',features:[{type:'Feature',properties:{},geometry:{type:'Point',coordinates:p}}]}),setores,{raio:500});
    expect(r.terreno.area).toBe(0);
    expect(r.setores.map(s=>s.props.CD_SETOR)).toEqual(['A']);
    expect(u(r.terreno.centro)[0]).toBeCloseTo(E-10,3);
  });
});
