import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Mapa com imagem de satélite Esri, usado pelas ferramentas.
export function criarMapa(id,modo='satelite',comControles=true){
  const mapa=L.map(id).setView([-22.47,-44.45],12);
  
  // Camadas de fundo
  const camadas={
    satelite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:21,maxNativeZoom:17,attribution:'Imagem: Esri'}),
    ruas: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}),
    cad: L.tileLayer('',{maxZoom:21,attribution:''})
  };
  
  // Adicionar camada inicial
  if(modo==='cad'){
    camadas.cad.addTo(mapa);
    mapa.getContainer().style.backgroundColor='#ffffff';
  }else{
    camadas.satelite.addTo(mapa);
  }
  
  // Controles de mapa
  if(comControles){
    // Controle de camadas
    const controleCamadas=L.control.layers({
      'Satélite':camadas.satelite,
      'Ruas':camadas.ruas,
      'Fundo CAD':camadas.cad
    },null,{position:'topright'}).addTo(mapa);
    
    // Botão de localização
    L.control.locate({
      position:'topleft',
      flyTo:true,
      maxZoom:16
    }).addTo(mapa);
  }
  
  mapa.camadas=camadas;
  return mapa;
}

export function mudarFundo(mapa,tipo){
  if(!mapa.camadas)return;
  const camadas=mapa.camadas;
  // Remover apenas tile layers (camadas de fundo)
  Object.values(camadas).forEach(c=>{
    if(mapa.hasLayer(c))mapa.removeLayer(c);
  });
  if(tipo==='cad'){
    camadas.cad.addTo(mapa);
    mapa.getContainer().style.backgroundColor='#ffffff';
  }else if(tipo==='ruas'){
    camadas.ruas.addTo(mapa);
    mapa.getContainer().style.backgroundColor='';
  }else{
    camadas.satelite.addTo(mapa);
    mapa.getContainer().style.backgroundColor='';
  }
}

export function salvar(blob,nome){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nome;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
