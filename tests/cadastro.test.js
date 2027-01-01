import {describe,it,expect,vi,afterEach} from 'vitest';
import {urlWfsGetFeature,parsearWfsJson,normalizarSigef,normalizarCar} from '../src/engine/cadastro/wfs.js';
import {camadaCar,ufAproximada,buscarCar,buscarSigef} from '../src/engine/cadastro/fontes.js';

describe('urlWfsGetFeature',()=>{
  it('monta URL com typeName, BBOX e outputFormat json',()=>{
    const u=urlWfsGetFeature({base:'https://x/wfs',typeName:'geonode:sigef_geo',bbox:[-45,-23,-44,-22],maxFeatures:100});
    expect(u).toContain('service=WFS');
    expect(u).toContain('typeName=geonode%3Asigef_geo');
    expect(u).toContain('outputFormat=application%2Fjson');
    expect(u).toContain('BBOX=-45%2C-23%2C-44%2C-22');
    expect(u).toContain('maxFeatures=100');
  });
  it('inclui CQL_FILTER quando informado',()=>{
    const u=urlWfsGetFeature({base:'https://x/wfs',typeName:'t',cqlFilter:"uf_id=33"});
    expect(u).toContain('CQL_FILTER=uf_id%3D33');
  });
  it('inclui o índice inicial da paginação quando informado',()=>{
    const u=urlWfsGetFeature({base:'https://x/wfs',typeName:'t',startIndex:500});
    expect(u).toContain('startIndex=500');
  });
});

describe('parsearWfsJson',()=>{
  it('aceita FeatureCollection, Feature solta e lista',()=>{
    const f={type:'Feature',geometry:null,properties:{}};
    expect(parsearWfsJson({type:'FeatureCollection',features:[f]}).features).toHaveLength(1);
    expect(parsearWfsJson(f).features).toHaveLength(1);
    expect(parsearWfsJson({features:[f,f]}).features).toHaveLength(2);
    expect(parsearWfsJson(null).features).toHaveLength(0);
  });
});

describe('normalização',()=>{
  it('normalizarSigef mapeia matrícula, CNS e área',()=>{
    const i=normalizarSigef({properties:{codigo_imovel:'SP-3550308-ABC',registro_matricula:'12345',registro_cns:'678',status:'Certificada',area_hectares:'12,5',municipio_id:3550308,uf_id:35,natureza:'Imóvel Rural'}});
    expect(i.fonte).toBe('SIGEF/INCRA');
    expect(i.codigo).toBe('SP-3550308-ABC');
    expect(i.matricula).toBe('12345');
    expect(i.areaHa).toBe(12.5);
    expect(i.municipioId).toBe(3550308);
  });
  it('normalizarCar mapeia código, status e município',()=>{
    const i=normalizarCar({properties:{cod_imovel:'SP-3550308-0CDD',status_imovel:'AT',area:'7.25',municipio:'São Paulo',uf:'SP',cod_municipio_ibge:3550308,tipo_imovel:'IRU'}});
    expect(i.fonte).toBe('CAR/SICAR');
    expect(i.codigo).toBe('SP-3550308-0CDD');
    expect(i.status).toBe('AT');
    expect(i.areaHa).toBe(7.25);
    expect(i.municipio).toBe('São Paulo');
  });
});

describe('ufAproximada e camadaCar',()=>{
  it('reconhece UFs por coordenada',()=>{
    expect(ufAproximada(-46.6,-23.5)).toBe('SP'); // São Paulo
    expect(ufAproximada(-43.2,-22.9)).toBe('RJ'); // Rio
    expect(ufAproximada(-51.9,-27.6)).toBe('RS'); // Porto Alegre
    expect(ufAproximada(-49,-27)).toBe('SC');     // Santa Catarina
    expect(ufAproximada(-60,-3)).toBe('AM');     // Manaus
  });
  it('camadaCar monta nome da camada por UF',()=>{
    expect(camadaCar('RJ')).toBe('sicar:sicar_imoveis_rj');
    expect(camadaCar('sp')).toBe('sicar:sicar_imoveis_sp');
  });
});

describe('buscarSigef (fetch mockado)',()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it('filtra por interseção real e normaliza',async()=>{
    // Polígono pequeno em UTM 23S ~ Volta Redonda; feature SIGEF que intersecta e outra longe.
    const geo={type:'Polygon',coordinates:[[[-44.10,-22.51],[-44.09,-22.51],[-44.09,-22.50],[-44.10,-22.50],[-44.10,-22.51]]]};
    // Resposta fake: uma feature dentro (bbox do alvo) e uma fora.
    const dentro={type:'Feature',properties:{codigo_imovel:'RJ-3301709-X',registro_matricula:'1',area_hectares:'1'},geometry:{type:'Polygon',coordinates:[[[-44.095,-22.505],[-44.085,-22.505],[-44.085,-22.495],[-44.095,-22.495],[-44.095,-22.505]]]}};
    const fora={type:'Feature',properties:{codigo_imovel:'RJ-3301709-Y'},geometry:{type:'Polygon',coordinates:[[[-40,-20],[-39.9,-20],[-39.9,-19.9],[-40,-19.9],[-40,-20]]]}};
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({type:'FeatureCollection',features:[dentro,fora]})})));
    const r=await buscarSigef(geo,{raio:50});
    expect(r).toHaveLength(1);
    expect(r[0].codigo).toBe('RJ-3301709-X');
    expect(r[0].fonte).toBe('SIGEF/INCRA');
  });
  it('inclui confrontantes a até 2 m da divisa e ignora os mais distantes',async()=>{
    const geo={type:'Polygon',coordinates:[[[-44.10,-22.51],[-44.09,-22.51],[-44.09,-22.50],[-44.10,-22.50],[-44.10,-22.51]]]};
    const vizinho={type:'Feature',properties:{codigo_imovel:'VIZINHO'},geometry:{type:'Polygon',coordinates:[[[-44.08999,-22.51],[-44.08,-22.51],[-44.08,-22.50],[-44.08999,-22.50],[-44.08999,-22.51]]]}};
    const distante={type:'Feature',properties:{codigo_imovel:'DISTANTE'},geometry:{type:'Polygon',coordinates:[[[-44.0899,-22.51],[-44.08,-22.51],[-44.08,-22.50],[-44.0899,-22.50],[-44.0899,-22.51]]]}};
    const fetchMock=vi.fn(async()=>({ok:true,json:async()=>({type:'FeatureCollection',features:[vizinho,distante]})}));
    vi.stubGlobal('fetch',fetchMock);
    const r=await buscarSigef(geo,{raio:2});
    expect(r.map(i=>i.codigo)).toEqual(['VIZINHO']);
    const bbox=new URL(fetchMock.mock.calls[0][0]).searchParams.get('BBOX').split(',').map(Number);
    expect(bbox[2]).toBeGreaterThan(-44.09);
  });
  it('usa o raio escolhido como tolerância para vizinhos de polígonos',async()=>{
    const geo={type:'Polygon',coordinates:[[[-44.10,-22.51],[-44.09,-22.51],[-44.09,-22.50],[-44.10,-22.50],[-44.10,-22.51]]]};
    const feature={type:'Feature',properties:{codigo_imovel:'PROXIMO'},geometry:{type:'Polygon',coordinates:[[[-44.088,-22.51],[-44.08,-22.51],[-44.08,-22.50],[-44.088,-22.50],[-44.088,-22.51]]]}};
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({type:'FeatureCollection',features:[feature]})})));
    expect(await buscarSigef(geo,{raio:250})).toHaveLength(1);
    expect(await buscarSigef(geo,{raio:100})).toHaveLength(0);
  });
  it('consulta todos os imóveis SIGEF de um município e pagina por código IBGE',async()=>{
    const geo={type:'Polygon',coordinates:[[[-44.10,-22.51],[-44.09,-22.51],[-44.09,-22.50],[-44.10,-22.50],[-44.10,-22.51]]]};
    const feat=(id,codigo)=>({type:'Feature',id,properties:{codigo_imovel:id,municipio_id:codigo},geometry:{type:'Polygon',coordinates:[[[-44.099,-22.509],[-44.098,-22.509],[-44.098,-22.508],[-44.099,-22.508],[-44.099,-22.509]]]}});
    const fetchMock=vi.fn(async url=>{
      const start=new URL(url).searchParams.get('startIndex');
      const features=start==='2'?[feat('B',3301709)]:[feat('A',3301709),feat('OUTRO',3301808)];
      return{ok:true,json:async()=>({type:'FeatureCollection',features})};
    });
    vi.stubGlobal('fetch',fetchMock);
    const r=await buscarSigef(geo,{municipioId:3301709,maxFeatures:2});
    expect(r.map(i=>i.codigo)).toEqual(['A','B']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for(const [url] of fetchMock.mock.calls){
      const params=new URL(url).searchParams;
      expect(params.get('CQL_FILTER')).toBe('municipio_id=3301709');
      expect(params.has('BBOX')).toBe(false);
    }
  });
  it('consulta imóveis SIGEF por UF, filtra o código estadual e pagina sem BBOX',async()=>{
    const geo={type:'Polygon',coordinates:[[[-44.10,-22.51],[-44.09,-22.51],[-44.09,-22.50],[-44.10,-22.50],[-44.10,-22.51]]]};
    const feat=(id,uf_id)=>({type:'Feature',id,properties:{codigo_imovel:id,uf_id},geometry:{type:'Polygon',coordinates:[[[-44.099,-22.509],[-44.098,-22.509],[-44.098,-22.508],[-44.099,-22.508],[-44.099,-22.509]]]}});
    const fetchMock=vi.fn(async url=>{
      const start=new URL(url).searchParams.get('startIndex');
      return{ok:true,json:async()=>({type:'FeatureCollection',features:start==='2'?[]:[feat('RJ',33),feat('SP',35)]})};
    });
    vi.stubGlobal('fetch',fetchMock);
    const r=await buscarSigef(geo,{ufId:33,maxFeatures:2});
    expect(r.map(i=>i.codigo)).toEqual(['RJ']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for(const [url] of fetchMock.mock.calls){
      const params=new URL(url).searchParams;
      expect(params.get('CQL_FILTER')).toBe('uf_id=33');
      expect(params.has('BBOX')).toBe(false);
    }
  });
  it('filtra CAR pelo código IBGE do município e pelo polígono',async()=>{
    const geo={type:'Polygon',coordinates:[[[-44.10,-22.51],[-44.09,-22.51],[-44.09,-22.50],[-44.10,-22.50],[-44.10,-22.51]]]};
    const feat=(id,codigo)=>({type:'Feature',properties:{cod_imovel:id,cod_municipio_ibge:codigo},geometry:{type:'Polygon',coordinates:[[[-44.099,-22.509],[-44.098,-22.509],[-44.098,-22.508],[-44.099,-22.508],[-44.099,-22.509]]]}});
    const fetchMock=vi.fn(async()=>({ok:true,json:async()=>({type:'FeatureCollection',features:[feat('A',3301709),feat('OUTRO',3301808)]})}));
    vi.stubGlobal('fetch',fetchMock);
    const r=await buscarCar(geo,{uf:'RJ',municipioId:3301709});
    expect(r.map(i=>i.codigo)).toEqual(['A']);
    const params=new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(params.get('CQL_FILTER')).toBe('cod_municipio_ibge=3301709');
    expect(params.has('BBOX')).toBe(false);
  });
  it('consulta CAR na camada estadual selecionada e filtra pelo limite da UF',async()=>{
    const geo={type:'Polygon',coordinates:[[[-44.10,-22.51],[-44.09,-22.51],[-44.09,-22.50],[-44.10,-22.50],[-44.10,-22.51]]]};
    const feat={type:'Feature',properties:{cod_imovel:'RJ-ESTADO',uf:'RJ'},geometry:{type:'Polygon',coordinates:[[[-44.099,-22.509],[-44.098,-22.509],[-44.098,-22.508],[-44.099,-22.508],[-44.099,-22.509]]]}};
    const fetchMock=vi.fn(async()=>({ok:true,json:async()=>({type:'FeatureCollection',features:[feat]})}));
    vi.stubGlobal('fetch',fetchMock);
    const r=await buscarCar(geo,{uf:'RJ',ufId:33});
    expect(r.map(i=>i.codigo)).toEqual(['RJ-ESTADO']);
    const params=new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(params.get('typeName')).toBe('sicar:sicar_imoveis_rj');
    expect(params.has('CQL_FILTER')).toBe(false);
    expect(params.has('BBOX')).toBe(false);
  });
});
