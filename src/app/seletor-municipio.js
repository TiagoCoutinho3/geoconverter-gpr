import L from 'leaflet';
import {listarEstados,listarMunicipios,obterMalhaEstado,obterMalhaMunicipio} from './territorio.js';

export async function criarSeletorMunicipio(container,mapa,onChange){
  container.innerHTML=`
    <label>Estado (UF) <select id="ufMunicipio"><option value="">Carregando estados…</option></select></label>
    <label>Município ou Estado inteiro <select id="codigoMunicipio" disabled><option value="">Selecione um estado</option></select></label>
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
    status.removeAttribute('aria-busy');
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
    status.setAttribute('aria-busy','true');
    try{
      const lista=await listarMunicipios(ufSelect.value);
      if(atual!==sequencia)return;
      municipios=lista;
      escolherOpcao(municipioSelect,'Selecione município ou UF inteira',[
        {id:'__estado__',nome:`Estado inteiro — ${estados.find(u=>String(u.id)===ufSelect.value)?.nome}`},
        ...municipios,
      ]);
      municipioSelect.disabled=false;
      status.textContent=`${municipios.length} municípios carregados. Você também pode selecionar o estado inteiro.`;
    }catch(e){
      if(atual!==sequencia)return;
      escolherOpcao(municipioSelect,'Erro ao carregar municípios',[]);
      status.textContent=`Não foi possível carregar municípios: ${e.message}`;
    }finally{
      if(atual===sequencia)status.removeAttribute('aria-busy');
    }
  };

  municipioSelect.onchange=async()=>{
    const atual=++sequencia;
    status.removeAttribute('aria-busy');
    selecionado=null;
    resetarCamada();
    onChange(null);
    if(!municipioSelect.value){
      status.textContent='Selecione um município.';
      return;
    }
    const uf=estados.find(u=>String(u.id)===ufSelect.value);
    const estadoInteiro=municipioSelect.value==='__estado__';
    const municipio=municipios.find(m=>String(m.id)===municipioSelect.value);
    if(!estadoInteiro&&!municipio)return;
    const nome=estadoInteiro?`Estado de ${uf.nome}`:municipio.nome;
    status.textContent=`Carregando limite de ${nome}…`;
    status.setAttribute('aria-busy','true');
    try{
      const codigo=estadoInteiro?uf.id:municipio.id;
      const limite=estadoInteiro?await obterMalhaEstado(codigo):await obterMalhaMunicipio(codigo);
      if(atual!==sequencia)return;
      const bounds=L.geoJSON(limite).getBounds();
      if(!bounds.isValid())throw new Error('o IBGE não retornou um limite geográfico válido');
      camada.addData(limite).addTo(mapa);
      mapa.fitBounds(bounds.pad(.05),{maxZoom:estadoInteiro?8:14});
      selecionado=estadoInteiro
        ?{tipo:'estado',codigoUF:String(uf.id),nome:uf.nome,uf,limite}
        :{tipo:'municipio',codigo:String(municipio.id),codigoUF:String(uf.id),nome:municipio.nome,uf,limite};
      status.textContent=estadoInteiro
        ?`Estado de ${uf.nome} selecionado (${uf.sigla}, código ${uf.id}).`
        :`${municipio.nome} selecionado (${municipio.id}).`;
      onChange(selecionado);
    }catch(e){
      if(atual!==sequencia)return;
      status.textContent=`Não foi possível carregar o limite de ${estadoInteiro?'estado':'município'}: ${e.message}`;
    }finally{
      if(atual===sequencia)status.removeAttribute('aria-busy');
    }
  };

  status.setAttribute('aria-busy','true');
  try{
    estados=await listarEstados();
    escolherOpcao(ufSelect,'Selecione um estado',estados);
    status.textContent='Selecione um estado e um município.';
  }catch(e){
    escolherOpcao(ufSelect,'Erro ao carregar estados',[]);
    ufSelect.disabled=true;
    status.textContent=`Não foi possível carregar estados: ${e.message}`;
  }finally{
    status.removeAttribute('aria-busy');
  }

  return {
    get selecionado(){return selecionado},
    mostrar(visible){
      if(visible&&selecionado){
        camada.addTo(mapa);
        const bounds=camada.getBounds();
        if(bounds.isValid())mapa.fitBounds(bounds.pad(.05),{maxZoom:selecionado.tipo==='estado'?8:14});
      }else limparCamada();
    },
  };
}
