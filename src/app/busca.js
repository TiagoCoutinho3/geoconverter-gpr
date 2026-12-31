import L from 'leaflet';

// Módulo de busca unificada: cidades IBGE + endereços OpenStreetMap

const NOMINATIM_API='https://nominatim.openstreetmap.org/search';

// Lista de municípios do IBGE (simplificada para exemplo - em produção carregar via API)
const MUNICIPIOS_IBGE=[
  {nome:'Volta Redonda',uf:'RJ',lat:-22.515,lng:-44.107},
  {nome:'Resende',uf:'RJ',lat:-22.468,lng:-44.447},
  {nome:'Barra Mansa',uf:'RJ',lat:-22.547,lng:-44.172},
  {nome:'Rio de Janeiro',uf:'RJ',lat:-22.906,lng:-43.173},
  {nome:'São Paulo',uf:'SP',lat:-23.55,lng:-46.633}
];

// Buscar municípios por nome
export function buscarMunicipios(query){
  const q=query.toLowerCase();
  return MUNICIPIOS_IBGE.filter(m=>m.nome.toLowerCase().includes(q)||`${m.nome} ${m.uf}`.toLowerCase().includes(q))
    .map(m=>({
      tipo:'municipio',
      titulo:`${m.nome}, ${m.uf}`,
      lat:m.lat,
      lng:m.lng
    }));
}

// Buscar endereço via Nominatim (OpenStreetMap)
export async function buscarEndereco(query){
  const url=`${NOMINATIM_API}?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=br`;
  const resp=await fetch(url,{headers:{'Accept-Language':'pt-BR'}});
  if(!resp.ok)throw new Error(`Nominatim respondeu com HTTP ${resp.status}`);
  const data=await resp.json();
  if(!Array.isArray(data))throw new Error('Resposta inválida do Nominatim');
  return data.map(r=>({
    tipo:'endereco',
    titulo:r.display_name,
    lat:parseFloat(r.lat),
    lng:parseFloat(r.lon)
  })).filter(r=>r.titulo&&Number.isFinite(r.lat)&&Number.isFinite(r.lng));
}

// Busca unificada (municípios + endereços)
export async function buscar(query){
  const municipios=buscarMunicipios(query);
  const enderecos=await buscarEndereco(query);
  return [...municipios,...enderecos];
}

// Ir para localização no mapa
export function irPara(mapa,lat,lng,zoom=15){
  mapa.setView([lat,lng],zoom);
  // Adicionar marcador temporário
  const marcador=L.marker([lat,lng]).addTo(mapa);
  marcador.bindPopup('Localização encontrada').openPopup();
  return marcador;
}
