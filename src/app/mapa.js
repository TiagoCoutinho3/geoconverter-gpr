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
      const botao=L.DomUtil.create('button','mapa-botao-icone',div);
      botao.type='button';
      botao.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"></path><circle cx="12" cy="10" r="2.5"></circle></svg>';
      botao.setAttribute('aria-label','Ir para minha localização');
      botao.title='Ir para minha localização';
      botao.onclick=()=>{
        botao.disabled=true;
        botao.title='Obtendo sua localização…';
        mapa.once('locationfound',()=>{
          botao.disabled=false;
          botao.title='Ir para minha localização';
        });
        mapa.once('locationerror',e=>{
          botao.disabled=false;
          botao.title=`Não foi possível obter sua localização: ${e.message}`;
          console.error('Erro ao obter localização:',e.message);
        });
        mapa.locate({setView:true,maxZoom:16});
      };
      L.DomEvent.disableClickPropagation(div);
      return div;
    };
    controleLocalizacao.addTo(mapa);

    const controleBusca=L.control({position:'topleft'});
    controleBusca.onAdd=()=>{
      const div=L.DomUtil.create('div','busca-controle');
      const botao=L.DomUtil.create('button','mapa-botao-icone',div);
      botao.type='button';
      botao.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path></svg>';
      botao.setAttribute('aria-label','Abrir busca de endereço');
      botao.setAttribute('aria-expanded','false');
      botao.setAttribute('aria-controls','mapa-busca-painel');
      botao.title='Buscar endereço';
      const painel=L.DomUtil.create('div','mapa-busca-painel',div);
      painel.id='mapa-busca-painel';
      painel.hidden=true;
      const linha=L.DomUtil.create('div','mapa-busca-linha',painel);
      const input=L.DomUtil.create('input','',linha);
      input.type='search';
      input.placeholder='Buscar endereço...';
      input.setAttribute('aria-label','Buscar endereço');
      const botaoBuscar=L.DomUtil.create('button','mapa-busca-enviar',linha);
      botaoBuscar.type='button';
      botaoBuscar.textContent='Buscar';
      const resultados=L.DomUtil.create('div','mapa-busca-resultados',painel);
      resultados.hidden=true;
      resultados.setAttribute('role','status');
      let marcadorBusca=null;
      const fecharBusca=()=>{
        painel.hidden=true;
        botao.setAttribute('aria-expanded','false');
        botao.setAttribute('aria-label','Abrir busca de endereço');
        botao.title='Buscar endereço';
      };
      const buscarNoMapa=async()=>{
        const query=input.value.trim();
        if(!query)return;
        botaoBuscar.disabled=true;
        botaoBuscar.textContent='Buscando…';
        resultados.replaceChildren();
        resultados.setAttribute('role','status');
        resultados.removeAttribute('aria-label');
        resultados.hidden=false;
        resultados.textContent='Buscando endereços…';
        try{
          const encontrados=await buscar(query);
          resultados.replaceChildren();
          if(!encontrados.length){
            resultados.textContent='Nenhum resultado encontrado.';
            return;
          }
          resultados.setAttribute('role','region');
          resultados.setAttribute('aria-label','Resultados da busca');
          encontrados.forEach(r=>{
            const item=L.DomUtil.create('button','mapa-busca-item',resultados);
            item.type='button';
            item.textContent=r.titulo;
            item.onclick=()=>{
              if(marcadorBusca)marcadorBusca.remove();
              marcadorBusca=irPara(mapa,r.lat,r.lng);
              input.value='';
              resultados.hidden=true;
              fecharBusca();
            };
          });
        }catch(e){
          resultados.setAttribute('role','status');
          resultados.textContent='Erro na busca de endereço. Tente novamente.';
          console.error('Erro na busca:',e);
        }finally{
          botaoBuscar.disabled=false;
          botaoBuscar.textContent='Buscar';
        }
      };
      botao.onclick=()=>{
        if(!painel.hidden){
          fecharBusca();
          return;
        }
        painel.hidden=false;
        botao.setAttribute('aria-expanded','true');
        botao.setAttribute('aria-label','Fechar busca de endereço');
        botao.title='Fechar busca';
        input.focus();
      };
      botaoBuscar.onclick=buscarNoMapa;
      input.onkeydown=e=>{
        if(e.key==='Enter')buscarNoMapa();
        if(e.key==='Escape')fecharBusca();
      };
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
