import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {buscar,irPara} from './busca.js';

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
    // Controle de camadas customizado
    const controleCamadas=L.control({position:'topright'});
    controleCamadas.onAdd=function(){
      const div=L.DomUtil.create('div','camadas-controle');
      div.style.cssText='background:#fff;border:2px solid #c3cee0;border-radius:4px;padding:4px;min-width:120px';
      div.innerHTML=`
        <select id="seletorFundo" style="width:100%;padding:4px;font-size:14px">
          <option value="satelite">Satélite</option>
          <option value="ruas">Ruas</option>
          <option value="cad">Fundo CAD</option>
        </select>
      `;
      L.DomEvent.disableClickPropagation(div);
      return div;
    };
    controleCamadas.addTo(mapa);
    
    // Evento de mudança de fundo
    mapa.on('layeradd',function(){
      const sel=document.getElementById('seletorFundo');
      if(sel){
        sel.onchange=function(){
          mudarFundo(mapa,this.value);
        };
      }
    });
    
    // Botão de localização
    L.control.locate({
      position:'topleft',
      flyTo:true,
      maxZoom:16
    }).addTo(mapa);
    
    // Botão de busca
    const controleBusca=L.control({position:'topleft'});
    controleBusca.onAdd=function(){
      const div=L.DomUtil.create('div','busca-controle');
      div.style.cssText='background:#fff;border:2px solid #c3cee0;border-radius:4px;padding:4px;margin-top:8px';
      div.innerHTML=`
        <input type="text" id="buscaMapa" placeholder="Buscar endereço..." style="width:200px;padding:4px;font-size:14px">
        <button id="btnBuscaMapa" style="padding:4px 8px;margin-left:4px;font-size:14px">Buscar</button>
        <div id="resultadosBuscaMapa" style="display:none;max-height:200px;overflow:auto;margin-top:4px"></div>
      `;
      L.DomEvent.disableClickPropagation(div);
      return div;
    };
    controleBusca.addTo(mapa);
    
    // Lógica de busca no mapa
    let marcadorBusca=null;
    mapa.on('layeradd',function(){
      const btn=document.getElementById('btnBuscaMapa');
      const input=document.getElementById('buscaMapa');
      const div=document.getElementById('resultadosBuscaMapa');
      if(btn&&input&&div){
        btn.onclick=async()=>{
          const query=input.value.trim();
          if(!query)return;
          btn.disabled=true;
          btn.textContent='Buscando…';
          try{
            const resultados=await buscar(query);
            div.style.display=resultados.length?'block':'none';
            div.innerHTML='';
            if(!resultados.length){
              div.innerHTML='<p style="padding:8px;color:#666">Nenhum resultado encontrado.</p>';
            }else{
              resultados.forEach((r,i)=>{
                const btn=document.createElement('button');
                btn.style.cssText='width:100%;text-align:left;padding:8px;margin:2px 0;background:#fff;border:1px solid #c3cee0;cursor:pointer;font-size:14px';
                btn.textContent=r.titulo;
                btn.onclick=()=>{
                  if(marcadorBusca)marcadorBusca.remove();
                  marcadorBusca=irPara(mapa,r.lat,r.lng);
                  div.style.display='none';
                  input.value='';
                };
                div.appendChild(btn);
              });
            }
          }catch(e){
            console.error('Erro na busca:',e);
          }finally{
            btn.disabled=false;
            btn.textContent='Buscar';
          }
        };
        input.onkeypress=ev=>{
          if(ev.key==='Enter')btn.click();
        };
      }
    });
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
