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
const TOLERANCIA_CONFRONTANTE=2;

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
function alvoUtm(geometria,raio=5000){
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

function bboxWgs84(alvo,expansao=0){
  const [x0,y0,x1,y1]=caixaGeo(alvo.mp);
  const inv=utmParaGeo(alvo.zona);
  const [w0,s0]=inv([x0-expansao,y0-expansao]),[w1,n1]=inv([x1+expansao,y1+expansao]);
  return[w0,s0,w1,n1].map(v=>+v.toFixed(7));
}

const distanciaPontoSegmento2=(p,a,b)=>{
  const dx=b[0]-a[0],dy=b[1]-a[1],len=dx*dx+dy*dy;
  const t=len?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/len)):0;
  return(p[0]-a[0]-t*dx)**2+(p[1]-a[1]-t*dy)**2;
};

function limitesProximos(a,b,tolerancia){
  const caixaA=caixaGeo(a),caixaB=caixaGeo(b);
  const dx=Math.max(0,caixaA[0]-caixaB[2],caixaB[0]-caixaA[2]);
  const dy=Math.max(0,caixaA[1]-caixaB[3],caixaB[1]-caixaA[3]);
  const limite2=tolerancia*tolerancia;
  if(dx*dx+dy*dy>limite2)return false;
  const segmentos=mp=>mp.flatMap(pol=>pol.flatMap(ring=>{
    const out=[];
    for(let i=1;i<ring.length;i++){
      const a=ring[i-1],b=ring[i];
      out.push({a,b,x0:Math.min(a[0],b[0]),y0:Math.min(a[1],b[1]),x1:Math.max(a[0],b[0]),y1:Math.max(a[1],b[1])});
    }
    return out;
  }));
  const segmentosA=segmentos(a),segmentosB=segmentos(b);
  for(const sa of segmentosA)for(const sb of segmentosB){
    const sx=Math.max(0,sa.x0-sb.x1,sb.x0-sa.x1),sy=Math.max(0,sa.y0-sb.y1,sb.y0-sa.y1);
    if(sx*sx+sy*sy>limite2)continue;
    if(Math.min(
      distanciaPontoSegmento2(sa.a,sb.a,sb.b),
      distanciaPontoSegmento2(sa.b,sb.a,sb.b),
      distanciaPontoSegmento2(sb.a,sa.a,sa.b),
      distanciaPontoSegmento2(sb.b,sa.a,sa.b),
    )<=limite2)return true;
  }
  return false;
}

// Inclui interseções e imóveis que encostam ou quase encostam na divisa.
function intersecta(alvo,geom,tolerancia=0){
  const mp=multi(geom).map(p=>p.map(a=>a.map(alvo.u)));
  if(!mp.length)return false;
  try{if(areaMulti(polygonClipping.intersection(alvo.mp,mp))>0.5)return true}catch{}
  return tolerancia>0&&limitesProximos(alvo.mp,mp,tolerancia);
}

async function getJson(url){
  let r;
  try{r=await fetch(url)}
  catch(e){throw new Error(`falha de rede, CORS ou TLS em ${new URL(url).host}: ${e.message}`)}
  if(!r.ok)throw new Error(`WFS respondeu HTTP ${r.status}`);
  return r.json();
}

async function buscarFeicoes(urlDaPagina,maxFeatures,paginar){
  const feicoes=[],vistos=new Set();
  for(let startIndex=0;;startIndex+=maxFeatures){
    const fc=parsearWfsJson(await getJson(urlDaPagina(startIndex)));
    feicoes.push(...fc.features);
    if(!paginar||fc.features.length<maxFeatures)break;
    const assinaturas=fc.features.map(f=>f.id??JSON.stringify([f.properties,f.geometry]));
    if(assinaturas.every(a=>vistos.has(a)))throw new Error('o WFS não avançou a paginação de resultados');
    assinaturas.forEach(a=>vistos.add(a));
  }
  return feicoes;
}

// Busca no SIGEF/INCRA. Retorna itens normalizados.
export async function buscarSigef(geometria,{raio=5000,maxFeatures=500,municipioId,ufId}={}){
  const alvo=ufId==null?alvoUtm(geometria,raio):null;
  const filtroTerritorio=municipioId!=null||ufId!=null;
  const tolerancia=filtroTerritorio?0:geometria.type==='Point'?0:Math.max(raio,TOLERANCIA_CONFRONTANTE);
  const cqlFilter=municipioId!=null?`municipio_id=${Number(municipioId)}`:ufId!=null?`uf_id=${Number(ufId)}`:undefined;
  const feicoes=await buscarFeicoes(startIndex=>urlWfsGetFeature({
    base:WFS_SIGEF,typeName:CAMADA_SIGEF,bbox:filtroTerritorio?undefined:bboxWgs84(alvo,tolerancia),cqlFilter,maxFeatures,
    startIndex:filtroTerritorio?startIndex:undefined,
  }),maxFeatures,filtroTerritorio);
  // Com ufId, SIGEF/CAR já restringem à UF; recortar cada imóvel contra o estado inteiro seria redundante.
  return feicoes.filter(f=>
    (municipioId==null||String(f.properties?.municipio_id)===String(municipioId))&&
    (ufId==null||String(f.properties?.uf_id)===String(ufId))&&
    (ufId!=null||intersecta(alvo,f.geometry,tolerancia))
  ).map(normalizarSigef);
}

// Busca no CAR/SICAR. `uf` = sigla ('RJ') ou id IBGE; se omitida, usa a do centroide via aproximacao por longitude.
// Simplificacao: CAR exige camada por UF; derivamos a UF pelo municipioId mais proximo nao e possivel sem tabela.
// Portanto o chamador (app) informa a UF; se nao souber, tenta a UF do ponto via tabela IBGE embutida simples por longitude.
export async function buscarCar(geometria,{uf,raio=5000,maxFeatures=500,municipioId,ufId}={}){
  if(!uf)throw new Error('UF necessária para consultar o CAR/SICAR');
  const alvo=ufId==null?alvoUtm(geometria,raio):null;
  const filtroTerritorio=municipioId!=null||ufId!=null;
  const tolerancia=filtroTerritorio?0:geometria.type==='Point'?0:Math.max(raio,TOLERANCIA_CONFRONTANTE);
  const cqlFilter=municipioId==null?undefined:`cod_municipio_ibge=${Number(municipioId)}`;
  const feicoes=await buscarFeicoes(startIndex=>urlWfsGetFeature({
    base:WFS_CAR,typeName:camadaCar(uf),bbox:filtroTerritorio?undefined:bboxWgs84(alvo,tolerancia),cqlFilter,maxFeatures,
    startIndex:filtroTerritorio?startIndex:undefined,
  }),maxFeatures,filtroTerritorio);
  return feicoes.filter(f=>
    (municipioId==null||String(f.properties?.cod_municipio_ibge)===String(municipioId))&&
    (ufId!=null||intersecta(alvo,f.geometry,tolerancia))
  ).map(normalizarCar);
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
export async function buscarImoveis(geometria,{raio=5000,uf,maxFeatures=500,municipioId,ufId}={}){
  const avisos=[],sigef=[],car=[];
  const c=centroideGeo(geometria);
  const ufFinal=(uf||ufAproximada(c[0],c[1])).toUpperCase();
  try{sigef.push(...await buscarSigef(geometria,{raio,maxFeatures,municipioId,ufId}))}
  catch(e){avisos.push(`SIGEF/INCRA indisponível: ${e.message}`)}
  try{car.push(...await buscarCar(geometria,{uf:ufFinal,raio,maxFeatures,municipioId,ufId}))}
  catch(e){avisos.push(`CAR/SICAR (${ufFinal}) indisponível: ${e.message}`)}
  return{sigef,car,avisos};
}
