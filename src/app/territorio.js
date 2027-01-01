import L from 'leaflet';

// Módulo para carregar recortes territoriais do IBGE
const IBGE_API='https://servicodados.ibge.gov.br/api/v3/malhas';
const LOCALIDADES_API='https://servicodados.ibge.gov.br/api/v1/localidades';

let camadaEstados=null;
let camadaMunicipios=null;

export {camadaEstados,camadaMunicipios};

async function jsonDaApi(url){
  const resp=await fetch(url);
  if(!resp.ok)throw new Error(`IBGE respondeu HTTP ${resp.status}`);
  return resp.json();
}

export async function listarEstados(){
  return jsonDaApi(`${LOCALIDADES_API}/estados?orderBy=nome`);
}

export async function listarMunicipios(codigoUF){
  return jsonDaApi(`${LOCALIDADES_API}/estados/${encodeURIComponent(codigoUF)}/municipios?orderBy=nome`);
}

export async function obterMalhaMunicipio(codigoMunicipio){
  return jsonDaApi(`${IBGE_API}/municipios/${encodeURIComponent(codigoMunicipio)}?formato=application/vnd.geo+json&qualidade=intermediaria`);
}

export async function obterMalhaEstado(codigoUF){
  return jsonDaApi(`${IBGE_API}/estados/${encodeURIComponent(codigoUF)}?formato=application/vnd.geo+json&qualidade=intermediaria`);
}

// Carregar contorno dos estados do Brasil
export async function carregarEstados(mapa){
  if(camadaEstados){
    camadaEstados.addTo(mapa);
    return camadaEstados;
  }
  try{
    const resp=await fetch(`${IBGE_API}/?formato=application/vnd.geo+json&qualidade=intermediaria&intrarregiao=BR`);
    const geojson=await resp.json();
    camadaEstados=L.geoJSON(geojson,{
      style:{color:'#193d77',weight:2,fillOpacity:0.05},
      interactive:false
    }).addTo(mapa);
    return camadaEstados;
  }catch(e){
    console.error('Erro ao carregar estados:',e);
    return null;
  }
}

// Carregar municípios de um estado específico
export async function carregarMunicipiosEstado(mapa,codigoUF){
  if(camadaMunicipios){
    mapa.removeLayer(camadaMunicipios);
  }
  try{
    const resp=await fetch(`${IBGE_API}/?formato=application/vnd.geo+json&qualidade=intermediaria&intrarregiao=${codigoUF}`);
    const geojson=await resp.json();
    camadaMunicipios=L.geoJSON(geojson,{
      style:{color:'#ff5a36',weight:1,fillOpacity:0.1},
      onEachFeature:(f,l)=>{
        l.bindTooltip(f.properties?.nome||'');
      }
    }).addTo(mapa);
    return camadaMunicipios;
  }catch(e){
    console.error('Erro ao carregar municípios:',e);
    return null;
  }
}

// Destacar um município específico
export function destacarMunicipio(mapa,codigoMunicipio){
  // Implementação futura: carregar e destacar apenas um município
}

// Limpar camadas territoriais
export function limparTerritorios(mapa){
  if(camadaEstados)mapa.removeLayer(camadaEstados);
  if(camadaMunicipios)mapa.removeLayer(camadaMunicipios);
  camadaEstados=null;
  camadaMunicipios=null;
}
