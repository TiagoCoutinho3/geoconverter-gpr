// Busca imóveis/cadastros públicos (SIGEF/INCRA e CAR/SICAR) por ponto ou polígono.
// Recebe geometria GeoJSON WGS84; devolve itens normalizados com geometria.
import polygonClipping from 'polygon-clipping';
import proj4 from 'proj4';
import {geoParaUtm,utmParaGeo,zonaDaLongitude,utmSirgas} from '../core/crs.js';
import {multi,areaMulti} from '../territorio/analise.js';
import {urlWfsGetFeature,parsearWfsJson,normalizarSigef,normalizarCar} from './wfs.js';

export const WFS_SIGEF='https://geoportal.incra.gov.br/geoserver/wfs';
export const WFS_CAR='https://geoserver.car.gov.br/geoserver/sicar/wfs';
export const CAMADA_SIGEF='geonode:sigef_geo';
export const camadaCar=uf=>`sicar:sicar_imoveis_${String(uf).toLowerCase()}`;

const UF_SIGLA={11:'ro',12:'ac',13:'am',14:'rr',15:'pa',16:'ap',17:'to',21:'ma',22:'pi',23:'ce',24:'rn',25:'pb',26:'pe',27:'al',28:'se',29:'ba',31:'mg',32:'es',33:'rj',35:'sp',41:'pr',42:'sc',43:'rs',50:'ms',51:'mt',52:'go',53:'df'};

// Centroide aproximado de uma geometria GeoJSON (média dos vértices externos).
function centroideGeo(g){
  const pts=[];
  const junta=c=>{if(typeof c[0]==='number')pts.push(c);else c.forEach(junta)};
  junta(g?.coordinates??[]);
  if(!pts.length)return null;
  return[pts.reduce((t,p)=>t+p[0],0)/pts.length,pts.reduce((t,p)=>t+p[1],0)/pts.length];
}

// Polígono de busca em UTM: o próprio polígono ou um círculo de `raio` m ao redor do ponto.
function alvoUtm(geometria,raio=50){
  const c=centroideGeo(geometria);
  if(!c)throw new Error('geometria vazia');
  const zona=zonaDaLongitude(c[0]),u=geoParaUtm(zona);
  if(geometria.type==='Point'){
    const [x,y]=u(geometria.coordinates),n=64;
    const anel=Array.from({length:n},(_,i)=>[x+raio*Math.cos(2*Math.PI*i/n),y+raio*Math.sin(2*Math.PI*i/n)]);
    return{mp:[[[...anel,anel[0]]]],zona,u,g:c};
  }
  const mp=multi(geometria).map(p=>p.map(a=>a.map(u)));
  return{mp,zona,u,g:c};
}

const caixaGeo=mp=>{
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const p of mp)for(const a of p)for(const [x,y] of a){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}
  return[x0,y0,x1,y1];
};

// Interseção real (não só bbox) entre o alvo e a geometria da feature, em UTM.
function intersecta(alvo,geom){
  const mp=multi(geom).map(p=>p.map(a=>a.map(alvo.u)));
  if(!mp.length)return false;
  try{return areaMulti(polygonClipping.intersection(alvo.mp,mp))>0.5}catch{return false}
}

async function getJson(url){
  const r=await fetch(url);
  if(!r.ok)throw new Error(`WFS respondeu HTTP ${r.status}`);
  return r.json();
}

// Busca no SIGEF/INCRA. Retorna itens normalizados.
export async function buscarSigef(geometria,{raio=50,maxFeatures=500}={}){
  const alvo=alvoUtm(geometria,raio);
  const [x0,y0,x1,y1]=caixaGeo(alvo.mp);
  const inv=utmParaGeo(alvo.zona);
  const [w0,s0]=inv([x0,y0]),[w1,n1]=inv([x1,y1]);
  const url=urlWfsGetFeature({base:WFS_SIGEF,typeName:CAMADA_SIGEF,bbox:[w0,s0,w1,n1].map(v=>+v.toFixed(7)),maxFeatures});
  const fc=parsearWfsJson(await getJson(url));
  return fc.features.filter(f=>intersecta(alvo,f.geometry)).map(normalizarSigef);
}

// Busca no CAR/SICAR. `uf` = sigla ('RJ') ou id IBGE; se omitida, usa a do centroide via aproximacao por longitude.
// Simplificacao: CAR exige camada por UF; derivamos a UF pelo municipioId mais proximo nao e possivel sem tabela.
// Portanto o chamador (app) informa a UF; se nao souber, tenta a UF do ponto via tabela IBGE embutida simples por longitude.
export async function buscarCar(geometria,{uf,raio=50,maxFeatures=500}={}){
  if(!uf)throw new Error('UF necessária para consultar o CAR/SICAR');
  const alvo=alvoUtm(geometria,raio);
  const [x0,y0,x1,y1]=caixaGeo(alvo.mp);
  const inv=utmParaGeo(alvo.zona);
  const [w0,s0]=inv([x0,y0]),[w1,n1]=inv([x1,y1]);
  const url=urlWfsGetFeature({base:WFS_CAR,typeName:camadaCar(uf),bbox:[w0,s0,w1,n1].map(v=>+v.toFixed(7)),maxFeatures});
  const fc=parsearWfsJson(await getJson(url));
  return fc.features.filter(f=>intersecta(alvo,f.geometry)).map(normalizarCar);
}

// UF aproximada por longitude/latitude. Suficiente para escolher a camada CAR
// (sicar_imoveis_{uf}); bordas entre estados podem errar — o app pode refinar
// usando o municipio_id do SIGEF quando disponível.
export function ufAproximada(lon,lat){
  // Norte/Centro-Oeste e faixa norte do Sudeste.
  if(lat>=-15){
    if(lat>-10&&lon<-54)return'AM';
    if(lon<-60)return'MT';
    if(lon<-57.6)return'MS';
    if(lon<-53.6)return'PR';
    if(lon<-53.1)return'SP';
    if(lon<-48.6)return'SC';
    if(lon<-44.9)return'RJ';
    if(lon<-40.9)return'ES';
    if(lon>-48&&lon<-46&&lat>-16)return'DF';
    return'MG';
  }
  // 15S-35S: longitude bands overlap; use latitude to separate southern states.
  if(lon<-48.6&&lat<-27)return'RS';
  if(lon<-53.6)return'PR';
  if(lon<-53.1)return'SP';
  if(lon<-48.6)return lat<-25.5?'SC':'PR';
  if(lon<-44.9)return'SP';
  if(lon<-40.9)return lat<-21.5?'RJ':'ES';
  if(lon>-41.5&&lat>-21.5)return'ES';
  return'MG';
}
// Orquestra SIGEF + CAR. Retorna {sigef:[], car:[], avisos:[]}.
// `uf` opcional (sigla); se omitida, estima por ufAproximada do centroide.
export async function buscarImoveis(geometria,{raio=50,uf,maxFeatures=500}={}){
  const avisos=[],sigef=[],car=[];
  const c=centroideGeo(geometria);
  const ufFinal=(uf||ufAproximada(c[0],c[1])).toUpperCase();
  try{sigef.push(...await buscarSigef(geometria,{raio,maxFeatures}))}
  catch(e){avisos.push(`SIGEF/INCRA indisponível: ${e.message}`)}
  try{car.push(...await buscarCar(geometria,{uf:ufFinal,raio,maxFeatures}))}
  catch(e){avisos.push(`CAR/SICAR (${ufFinal}) indisponível: ${e.message}`)}
  return{sigef,car,avisos};
}
