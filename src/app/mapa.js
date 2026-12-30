import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Mapa com imagem de satélite Esri, usado pelas ferramentas.
export function criarMapa(id){
  const mapa=L.map(id).setView([-22.47,-44.45],12);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:21,maxNativeZoom:17,attribution:'Imagem: Esri'}).addTo(mapa);
  return mapa;
}

export function salvar(blob,nome){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nome;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
