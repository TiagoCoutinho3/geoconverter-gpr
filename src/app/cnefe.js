import getShapefile from 'shpjs';

const UF_POR_PREFIXO={
  '11':'RO','12':'AC','13':'AM','14':'RR','15':'PA','16':'AP','17':'TO',
  '21':'MA','22':'PI','23':'CE','24':'RN','25':'PB','26':'PE','27':'AL','28':'SE','29':'BA',
  '31':'MG','32':'ES','33':'RJ','35':'SP','41':'PR','42':'SC','43':'RS',
  '50':'MS','51':'MT','52':'GO','53':'DF',
};
const cacheUF=new Map(),cacheMunicipio=new Map();

function bounds(geometry){
  const b=[Infinity,Infinity,-Infinity,-Infinity];
  const visit=c=>{
    if(!Array.isArray(c))return;
    if(typeof c[0]==='number'){
      b[0]=Math.min(b[0],c[0]);b[1]=Math.min(b[1],c[1]);
      b[2]=Math.max(b[2],c[0]);b[3]=Math.max(b[3],c[1]);
    }else c.forEach(visit);
  };
  visit(geometry?.coordinates);
  return b;
}
const cruza=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];

async function carregarUF(uf){
  if(!cacheUF.has(uf))cacheUF.set(uf,(async()=>{
    const url=`/api/ibge-faces/${uf}_faces_de_logradouros_2022_shp.zip`,r=await fetch(url);
    if(!r.ok)throw new Error(`Não foi possível obter as Faces do IBGE para ${uf} (HTTP ${r.status}).`);
    if((r.headers.get('content-type')||'').includes('text/html'))throw new Error(`O servidor devolveu HTML no lugar do ZIP estadual do IBGE: ${r.url}`);
    const lido=await getShapefile(new Uint8Array(await r.arrayBuffer()));
    const colecoes=Array.isArray(lido)?lido:lido?.type==='FeatureCollection'?[lido]:Object.values(lido||{}).filter(v=>v?.type==='FeatureCollection');
    return colecoes.flatMap(fc=>fc.features||[]).filter(f=>f.geometry);
  })().catch(e=>{cacheUF.delete(uf);throw e}));
  return cacheUF.get(uf);
}

// As Faces 2022 têm geometria de linha. A biblioteca shpjs entrega coordenadas WGS84.
// A UF é carregada uma vez na sessão e reaproveitada ao trocar de município.
export async function buscarLogradouros({codigoMunicipio,caixa,codigoSetor,nome,limite=Infinity}={}){
  const codigo=String(codigoMunicipio??''),uf=UF_POR_PREFIXO[codigo.slice(0,2)];
  if(!/^\d{7}$/.test(codigo)||!uf)throw new Error('Informe um código IBGE de município válido para consultar logradouros.');
  if(!cacheMunicipio.has(codigo))cacheMunicipio.set(codigo,carregarUF(uf).then(features=>features.filter(f=>{
    const p=f.properties||{};
    return String(p.CD_MUN??p.CD_GEOCODM??'')===codigo||String(p.CD_SETOR??'').startsWith(codigo);
  })).then(features=>{
    if(!features.length)throw new Error(`O IBGE não retornou Faces de Logradouros para o município ${codigo}.`);
    return features;
  }).catch(e=>{cacheMunicipio.delete(codigo);throw e}));
  const todas=await cacheMunicipio.get(codigo),termo=String(nome||'').trim().toLocaleUpperCase('pt-BR');
  const features=todas.filter(f=>{
    const p=f.properties||{};
    if(codigoSetor&&String(p.CD_SETOR||'')!==String(codigoSetor))return false;
    if(termo&&!['NM_TIP_LOG','NM_TIT_LOG','NM_LOG','NM_TIPO_LO','NM_TITULO_LO','NM_NOME_LO'].some(k=>String(p[k]||'').toLocaleUpperCase('pt-BR').includes(termo)))return false;
    return !caixa||cruza(bounds(f.geometry),caixa);
  }).slice(0,limite);
  return{type:'FeatureCollection',features};
}
