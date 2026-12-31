// Consultas WFS 1.0.0 (OGC) a GeoServers públicos: SIGEF/INCRA e CAR/SICAR.
// Funções puras de URL e parsing — sem DOM, testáveis.

// Monta URL de GetFeature. bbox em EPSG:4326 [minLon,minLat,maxLon,maxLat].
export function urlWfsGetFeature({base,typeName,bbox,cqlFilter,maxFeatures=500,startIndex,srsName='EPSG:4326'}){
  const p=new URLSearchParams({
    service:'WFS',version:'1.0.0',request:'GetFeature',
    typeName,outputFormat:'application/json',maxFeatures:String(maxFeatures),
  });
  if(srsName)p.set('srsName',srsName);
  if(bbox)p.set('BBOX',bbox.join(','));
  if(cqlFilter)p.set('CQL_FILTER',cqlFilter);
  if(startIndex!=null)p.set('startIndex',String(startIndex));
  return `${base}?${p}`;
}

// Resposta application/json do GeoServer -> FeatureCollection.
// Aceita {type:'FeatureCollection'} ou {features:[...]} ou Feature solta.
export function parsearWfsJson(json){
  if(!json)return{type:'FeatureCollection',features:[]};
  if(json.type==='FeatureCollection')return json;
  if(json.type==='Feature')return{type:'FeatureCollection',features:[json]};
  if(Array.isArray(json.features))return{type:'FeatureCollection',features:json.features};
  return{type:'FeatureCollection',features:[]};
}

const txt=v=>v==null?'':String(v).trim();
const num=v=>{const n=typeof v==='number'?v:parseFloat(String(v).replace(',','.'));return Number.isFinite(n)?n:null};
const data=v=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d)?null:d.toISOString().slice(0,10)};

// SIGEF/INCRA (geonode:sigef_geo) -> objeto normalizado.
export function normalizarSigef(f){
  const p=f.properties||{};
  return{
    fonte:'SIGEF/INCRA',
    codigo:txt(p.codigo_imovel)||txt(p.parcela_codigo),
    matricula:txt(p.registro_matricula),
    cns:txt(p.registro_cns),
    status:txt(p.status),
    situacao:txt(p.situacao_informada),
    natureza:txt(p.natureza),
    nomeArea:txt(p.nome_area),
    areaHa:num(p.area_hectares),
    municipioId:num(p.municipio_id),
    ufId:num(p.uf_id),
    dataRegistro:data(p.data_registro),
    dataAprovacao:data(p.data_aprovacao),
    geometry:f.geometry,
    props:p,
  };
}

// CAR/SICAR (sicar:sicar_imoveis_{uf}) -> objeto normalizado.
export function normalizarCar(f){
  const p=f.properties||{};
  return{
    fonte:'CAR/SICAR',
    codigo:txt(p.cod_imovel),
    status:txt(p.status_imovel),
    condicao:txt(p.condicao),
    areaHa:num(p.area),
    municipio:txt(p.municipio),
    uf:txt(p.uf),
    municipioIbge:num(p.cod_municipio_ibge),
    modulosFiscais:num(p.m_fiscal),
    tipo:txt(p.tipo_imovel),
    dataCriacao:data(p.dat_criacao),
    dataAtualizacao:data(p.data_atualizacao),
    geometry:f.geometry,
    props:p,
  };
}
