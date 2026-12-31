import L from 'leaflet';
import {listarEstados,listarMunicipios,obterMalhaMunicipio} from './territorio.js';

export async function criarSeletorMunicipio(container,mapa,onChange){
  container.innerHTML=`
    <label>Estado (UF) <select id="ufMunicipio"><option value="">Carregando estados…</option></select></label>
    <label>Município <select id="codigoMunicipio" disabled><option value="">Selecione um estado</option></select></label>
    <p class="status-municipio" role="status" aria-live="polite">Carregando estados do IBGE…</p>`;
  const ufSelect=container.querySelector('#ufMunicipio');
  const municipioSelect=container.querySelector('#codigoMunicipio');
  const status=container.querySelector('.status-municipio');
  const camada=L.geoJSON(null,{style:{color:'#00e5ff',weight:3,fillColor:'#00e5ff',fillOpacity:.08}});
  let estados=[],municipios=[],selecionado=null,sequencia=0;

  const limparCamada=()=>{
    if(mapa.hasLayer(camada))mapa.removeLayer(camada);
  };
  const resetarCamada=()=>{
    limparCamada();
    camada.clearLayers();
  };
  const escolherOpcao=(select,label,items)=>{
    select.replaceChildren(new Option(label,''));
    for(const item of items)select.add(new Option(item.nome,item.id));
  };

  ufSelect.onchange=async()=>{
    const atual=++sequencia;
    selecionado=null;
    municipios=[];
    resetarCamada();
    onChange(null);
    municipioSelect.disabled=true;
    escolherOpcao(municipioSelect,'Carregando municípios…',[]);
    if(!ufSelect.value){
      status.textContent='Selecione um estado.';
      escolherOpcao(municipioSelect,'Selecione um estado',[]);
      return;
    }
    status.textContent='Carregando municípios do IBGE…';
    try{
      const lista=await listarMunicipios(ufSelect.value);
      if(atual!==sequencia)return;
      municipios=lista;
      escolherOpcao(municipioSelect,'Selecione um município',municipios);
      municipioSelect.disabled=false;
      status.textContent=`${municipios.length} municípios carregados.`;
    }catch(e){
      if(atual!==sequencia)return;
      escolherOpcao(municipioSelect,'Erro ao carregar municípios',[]);
      status.textContent=`Não foi possível carregar municípios: ${e.message}`;
    }
  };

  municipioSelect.onchange=async()=>{
    const atual=++sequencia;
    selecionado=null;
    resetarCamada();
    onChange(null);
    if(!municipioSelect.value){
      status.textContent='Selecione um município.';
      return;
    }
    const municipio=municipios.find(m=>String(m.id)===municipioSelect.value);
    if(!municipio)return;
    status.textContent=`Carregando limite de ${municipio.nome}…`;
    try{
      const limite=await obterMalhaMunicipio(municipio.id);
      if(atual!==sequencia)return;
      const bounds=L.geoJSON(limite).getBounds();
      if(!bounds.isValid())throw new Error('o IBGE não retornou um limite geográfico válido');
      camada.addData(limite).addTo(mapa);
      mapa.fitBounds(bounds.pad(.05),{maxZoom:14});
      selecionado={codigo:String(municipio.id),nome:municipio.nome,uf:estados.find(u=>String(u.id)===ufSelect.value),limite};
      status.textContent=`${municipio.nome} selecionado (${municipio.id}).`;
      onChange(selecionado);
    }catch(e){
      if(atual!==sequencia)return;
      status.textContent=`Não foi possível carregar o limite municipal: ${e.message}`;
    }
  };

  try{
    estados=await listarEstados();
    escolherOpcao(ufSelect,'Selecione um estado',estados);
    status.textContent='Selecione um estado e um município.';
  }catch(e){
    escolherOpcao(ufSelect,'Erro ao carregar estados',[]);
    ufSelect.disabled=true;
    status.textContent=`Não foi possível carregar estados: ${e.message}`;
  }

  return {
    get selecionado(){return selecionado},
    mostrar(visible){
      if(visible&&selecionado){
        camada.addTo(mapa);
        const bounds=camada.getBounds();
        if(bounds.isValid())mapa.fitBounds(bounds.pad(.05),{maxZoom:14});
      }else limparCamada();
    },
  };
}
