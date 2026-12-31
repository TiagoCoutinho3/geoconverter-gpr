import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {buscar,irPara} from './busca.js';

const FUNDOS={
  satelite:()=>L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:21,maxNativeZoom:17,attribution:'Imagem: Esri'}),
  ruas:()=>L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}),
  cad:()=>L.layerGroup()
};

export function criarMapa(id,modo='satelite',comControles=true){
  const mapa=L.map(id).setView([-22.47,-44.45],12);
  const camadas=Object.fromEntries(Object.entries(FUNDOS).map(([nome,criar])=>[nome,criar()]));
  mapa.camadas=camadas;
  mudarFundo(mapa,FUNDOS[modo]?modo:'satelite');

  if(comControles){
    const controleCamadas=L.control({position:'topright'});
    controleCamadas.onAdd=()=>{
      const div=L.DomUtil.create('div','camadas-controle');
      div.style.cssText='background:#fff;border:2px solid #c3cee0;border-radius:4px;padding:4px;min-width:120px';
      const rotulo=L.DomUtil.create('label','',div);
      rotulo.textContent='Fundo do mapa';
      const seletor=L.DomUtil.create('select','',div);
      seletor.setAttribute('aria-label','Fundo do mapa');
      seletor.style.cssText='width:100%;padding:4px;font-size:14px';
      seletor.innerHTML='<option value="satelite">Satélite</option><option value="ruas">OpenStreetMap</option><option value="cad">Fundo CAD</option>';
      seletor.value=FUNDOS[modo]?modo:'satelite';
      seletor.onchange=()=>mudarFundo(mapa,seletor.value);
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.disableScrollPropagation(div);
      return div;
    };
    controleCamadas.addTo(mapa);

    const controleLocalizacao=L.control({position:'topleft'});
    controleLocalizacao.onAdd=()=>{
      const div=L.DomUtil.create('div','localizacao-controle');
      const botao=L.DomUtil.create('button','',div);
      botao.type='button';
      botao.textContent='Minha localização';
      botao.setAttribute('aria-label','Ir para minha localização');
      botao.onclick=()=>{
        botao.disabled=true;
        botao.textContent='Localizando…';
        mapa.once('locationfound',()=>{
          botao.disabled=false;
          botao.textContent='Minha localização';
        });
        mapa.once('locationerror',e=>{
          botao.disabled=false;
          botao.textContent='Minha localização';
          botao.title=`Não foi possível obter sua localização: ${e.message}`;
          console.error('Erro ao obter localização:',e.message);
        });
        mapa.locate({setView:true,maxZoom:16});
      };
      botao.style.cssText='background:#fff;border:2px solid #c3cee0;border-radius:4px;padding:6px;cursor:pointer';
      L.DomEvent.disableClickPropagation(div);
      return div;
    };
    controleLocalizacao.addTo(mapa);

    const controleBusca=L.control({position:'topleft'});
    controleBusca.onAdd=()=>{
      const div=L.DomUtil.create('div','busca-controle');
      div.style.cssText='background:#fff;border:2px solid #c3cee0;border-radius:4px;padding:4px;margin-top:8px';
      const linha=L.DomUtil.create('div','',div);
      const input=L.DomUtil.create('input','',linha);
      input.type='search';
      input.placeholder='Buscar endereço...';
      input.setAttribute('aria-label','Buscar endereço');
      input.style.cssText='width:200px;padding:4px;font-size:14px';
      const botao=L.DomUtil.create('button','',linha);
      botao.type='button';
      botao.innerHTML='🔍';
      botao.setAttribute('aria-label','Buscar endereço');
      botao.style.cssText='padding:4px 8px;margin-left:4px;font-size:16px;background:none;border:none;cursor:pointer';
      const resultados=L.DomUtil.create('div','',div);
      resultados.style.cssText='display:none;max-height:200px;overflow:auto;margin-top:4px';
      let marcadorBusca=null;
      const buscarNoMapa=async()=>{
        const query=input.value.trim();
        if(!query)return;
        botao.disabled=true;
        botao.innerHTML='⏳';
        resultados.replaceChildren();
        resultados.style.display='block';
        try{
          const encontrados=await buscar(query);
          if(!encontrados.length){
            resultados.textContent='Nenhum resultado encontrado.';
            return;
          }
          encontrados.forEach(r=>{
            const item=L.DomUtil.create('button','',resultados);
            item.type='button';
            item.textContent=r.titulo;
            item.style.cssText='display:block;width:100%;text-align:left;padding:8px;margin:2px 0;background:#fff;border:1px solid #c3cee0;cursor:pointer;font-size:14px;color:#333;line-height:1.4';
            item.onmouseover=()=>{item.style.background='#f0f0f0'};
            item.onmouseout=()=>{item.style.background='#fff'};
            item.onclick=()=>{
              if(marcadorBusca)marcadorBusca.remove();
              marcadorBusca=irPara(mapa,r.lat,r.lng);
              resultados.style.display='none';
              input.value='';
            };
          });
        }catch(e){
          resultados.textContent='Erro na busca de endereço. Tente novamente.';
          console.error('Erro na busca:',e);
        }finally{
          botao.disabled=false;
          botao.innerHTML='🔍';
        }
      };
      botao.onclick=buscarNoMapa;
      input.onkeydown=e=>{if(e.key==='Enter')buscarNoMapa()};
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.disableScrollPropagation(div);
      return div;
    };
    controleBusca.addTo(mapa);
  }

  return mapa;
}

export function mudarFundo(mapa,tipo){
  if(!mapa.camadas)return;
  const selecionada=mapa.camadas[tipo]?tipo:'satelite';
  Object.values(mapa.camadas).forEach(c=>{
    if(mapa.hasLayer(c))mapa.removeLayer(c);
  });
  mapa.camadas[selecionada].addTo(mapa);
  mapa.getContainer().style.backgroundColor=selecionada==='cad'?'#ffffff':'';
}

export function salvar(blob,nome){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nome;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
