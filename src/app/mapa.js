import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Mapa com imagem de satélite Esri, usado pelas ferramentas.
export function criarMapa(id,modo='satelite'){
  const mapa=L.map(id).setView([-22.47,-44.45],12);
  if(modo==='cad'){
    // Fundo branco estilo CAD
    L.tileLayer('',{maxZoom:21,attribution:''}).addTo(mapa);
    mapa.getContainer().style.backgroundColor='#ffffff';
  }else{
    // Satélite Esri
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:21,maxNativeZoom:17,attribution:'Imagem: Esri'}).addTo(mapa);
  }
  return mapa;
}

export function salvar(blob,nome){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nome;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
