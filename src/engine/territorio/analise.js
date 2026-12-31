// Cruzamento de um terreno com setores censitários (IBGE) e estudo do entorno.
// Áreas calculadas em UTM SIRGAS 2000 na zona do centro do terreno.
import polygonClipping from 'polygon-clipping';
import proj4 from 'proj4';
import {geoParaUtm,zonaDaLongitude,utmSirgas} from '../core/crs.js';

export const multi=g=>!g?[]:g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
const projetar=(mp,f)=>mp.map(p=>p.map(a=>a.map(f)));

const areaAnel=a=>{let s=0;for(let i=0,j=a.length-1;i<a.length;j=i++)s+=(a[j][0]-a[i][0])*(a[j][1]+a[i][1]);return Math.abs(s)/2};
export const areaMulti=mp=>mp.reduce((t,p)=>t+areaAnel(p[0])-p.slice(1).reduce((s,h)=>s+areaAnel(h),0),0);
export const perimetroMulti=mp=>mp.reduce((t,p)=>t+p.reduce((s,a)=>{for(let i=1;i<a.length;i++)s+=Math.hypot(a[i][0]-a[i-1][0],a[i][1]-a[i-1][1]);return s},0),0);

function noAnel([x,y],a){let d=false;for(let i=0,j=a.length-1;i<a.length;j=i++){const [xi,yi]=a[i],[xj,yj]=a[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)d=!d}return d}
export const contem=(mp,p)=>mp.some(pol=>noAnel(p,pol[0])&&!pol.slice(1).some(h=>noAnel(p,h)));

function centroide(mp){
  let a=0,x=0,y=0;
  for(const pol of mp)for(const [k,anel] of pol.entries())for(let i=0,j=anel.length-1;i<anel.length;j=i++){
    const c=anel[j][0]*anel[i][1]-anel[i][0]*anel[j][1],s=k===0?1:-1;
    a+=c*s;x+=(anel[j][0]+anel[i][0])*c*s;y+=(anel[j][1]+anel[i][1])*c*s;
  }
  return a?[x/(3*a),y/(3*a)]:null;
}

export function circulo([x,y],r,n=72){
  const anel=Array.from({length:n},(_,i)=>[x+r*Math.cos(2*Math.PI*i/n),y+r*Math.sin(2*Math.PI*i/n)]);
  return [[[...anel,anel[0]]]];
}

const inter=(a,b)=>{try{return areaMulti(polygonClipping.intersection(a,b))}catch{return 0}};

// Polígonos e pontos de uma FeatureCollection WGS84 viram a "área de estudo".
export function areaDeEstudo(fc){
  const polis=[],coords=[];
  for(const f of fc.features){
    const g=f.geometry;if(!g)continue;
    if(g.type.endsWith('Polygon'))polis.push(...multi(g));
    const junta=c=>typeof c[0]==='number'?coords.push(c):c.forEach(junta);
    junta(g.coordinates??[]);
  }
  if(!coords.length)return null;
  const lon=coords.reduce((t,c)=>t+c[0],0)/coords.length,lat=coords.reduce((t,c)=>t+c[1],0)/coords.length;
  return {poligono:polis.length?polygonClipping.union(...polis.map(p=>[p])):null,ponto:[lon,lat]};
}

// estudo: {poligono: MultiPolygon WGS84 ou null, ponto:[lon,lat]}
// setores: [{props, geometry}] em WGS84; props com v0001.. e renda [resp,morad,media,mediana].
export function analisar(estudo,setores,{raio=1000}={}){
  const zona=zonaDaLongitude(estudo.ponto[0]),u=geoParaUtm(zona);
  const pol=estudo.poligono&&projetar(estudo.poligono,u);
  const area=pol?areaMulti(pol):0;
  const centroUtm=(pol&&centroide(pol))||u(estudo.ponto);
  const ss=setores.map(s=>({...s,utm:projetar(multi(s.geometry),u)})).map(s=>({...s,area:areaMulti(s.utm)}));

  const noTerreno=pol
    ?ss.map(s=>({props:s.props,area:inter(pol,s.utm)})).filter(s=>s.area>area*1e-6).map(s=>({...s,pct:100*s.area/area})).sort((a,b)=>b.area-a.area)
    :ss.filter(s=>contem(s.utm,centroUtm)).map(s=>({props:s.props,area:0,pct:100}));

  const circ=circulo(centroUtm,raio),areaCirc=areaMulti(circ);
  const entorno=ss.map(s=>{const a=inter(circ,s.utm);return {props:s.props,geometry:s.geometry,area:a,fracao:s.area?Math.min(1,a/s.area):0}}).filter(s=>s.area>0);
  const soma=k=>entorno.reduce((t,s)=>t+(+s.props[k]||0)*s.fracao,0);
  let resp=0,rendaTot=0,setoresSemRenda=0;
  for(const s of entorno){
    const r=s.props.renda;
    if(r&&r[0]!=null&&r[2]!=null){resp+=r[0]*s.fracao;rendaTot+=r[0]*r[2]*s.fracao}else setoresSemRenda++;
  }
  const populacao=soma('v0001');
  const domicilios=soma('v0002');
  const domiciliosOcupados=soma('v0007');
  // Campos v0008 e v0009 podem não existir no GeoPackage - usar 0 como fallback
  const domiciliosVagos=soma('v0008')||0;
  const domiciliosOcasional=soma('v0009')||0;
  const domiciliosPermanentes=soma('v0003');
  const domiciliosImprovisados=soma('v0004');
  const moradoresPermanentes=soma('v0005');
  const moradoresImprovisados=soma('v0006');
  
  // Indicadores de edificações em construção/reforma e estabelecimentos
  // Campos v0010-v0020 podem não existir - usar 0 como fallback
  const edificacoesConstrucao=soma('v0010')||0;
  const edificacoesReforma=soma('v0011')||0;
  const estabelecimentosEnsino=soma('v0012')||0;
  const estabelecimentosSaude=soma('v0013')||0;
  const estabelecimentosOutras=soma('v0014')||0;
  const estabelecimentosReligiosos=soma('v0015')||0;
  const estabelecimentosAgropecuarios=soma('v0016')||0;
  
  const taxaVacancia=domicilios>0?((domiciliosVagos+domiciliosOcasional)/domicilios)*100:null;
  const mediaMoradores=domiciliosOcupados>0?moradoresPermanentes/domiciliosOcupados:null;
  const proporcaoPermanentes=domicilios>0?(domiciliosPermanentes/domicilios)*100:null;
  const proporcaoImprovisados=domicilios>0?(domiciliosImprovisados/domicilios)*100:null;
  
  // Índice de atividade econômica (estabelecimentos por km²)
  const indiceAtividade=(estabelecimentosEnsino+estabelecimentosSaude+estabelecimentosOutras+estabelecimentosReligiosos+estabelecimentosAgropecuarios)/(areaCirc/1e6);
  
  return {
    zona,
    terreno:{area,perimetro:pol?perimetroMulti(pol):0,centro:geoInv(zona,centroUtm)},
    setores:noTerreno,
    entorno:{
      raio,area:areaCirc,setores:entorno.sort((a,b)=>b.area-a.area),
      populacao,domicilios,domiciliosOcupados,
      densidade:populacao/(areaCirc/1e6),
      responsaveis:resp,rendaMedia:resp?rendaTot/resp:null,setoresSemRenda,
      taxaVacancia,mediaMoradores,proporcaoPermanentes,proporcaoImprovisados,
      domiciliosVagos,domiciliosOcasional,domiciliosPermanentes,domiciliosImprovisados,
      moradoresPermanentes,moradoresImprovisados,
      edificacoesConstrucao,edificacoesReforma,
      estabelecimentosEnsino,estabelecimentosSaude,estabelecimentosOutras,estabelecimentosReligiosos,estabelecimentosAgropecuarios,
      indiceAtividade,
    },
  };
}

const geoInv=(zona,p)=>proj4(utmSirgas(zona),'WGS84').forward([p[0],p[1]]);

// Resume a localização (UF, município, distrito...) pela participação de cada nome no terreno.
export function localizacao(setores){
  const campos={UF:'NM_UF',Município:'NM_MUN',Distrito:'NM_DIST',Subdistrito:'NM_SUBDIST',Bairro:'NM_BAIRRO',Situação:'SITUACAO'};
  return Object.entries(campos).map(([rotulo,c])=>{
    const m=new Map();
    for(const s of setores){const v=s.props[c];if(v)m.set(v,(m.get(v)||0)+s.pct)}
    return {rotulo,valores:[...m].sort((a,b)=>b[1]-a[1]).map(([nome,pct])=>({nome,pct}))};
  });
}
