import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './base.css';
import './localizacao.css';
import {criarMapa,salvar} from './mapa.js';
import {$,preencherZonas,lerEntrada,mostrarAvisos,nomeBase} from './comum.js';
import {areaDeEstudo,analisar,localizacao} from '../engine/territorio/analise.js';
import {setoresNaCaixa,FONTE_SETORES} from './ibge.js';
import {buscarLogradouros} from './cnefe.js';
import {obterContextoSocioeconomico,obterContextoSocioeconomicoUF} from './sidra.js';
import {obterCustoM2UF} from './sinapi.js';
import {criarSeletorMunicipio} from './seletor-municipio.js';
import {comCarregamento} from './loading.js';

const mapa=criarMapa('mapa','satelite',true),gSetores=L.layerGroup().addTo(mapa),gTerreno=L.layerGroup().addTo(mapa);
preencherZonas($('zona'));
let estudo=null,estudoRaio=null,nome='ponto',nomeRaio='ponto',resultado=null,modoConsulta='raio',municipioSelecionado=null,seletorMunicipio=null;
let avisosEntrada=[];
const esc=s=>String(s??'').replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
const num=(v,d=0)=>v==null||!Number.isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const reais=v=>v==null?'—':'R$ '+num(v,0);
const FAIXAS=[[0,'#d73027','até R$ 1.500'],[1500,'#fc8d59','R$ 1.500 a 3.000'],[3000,'#fee08b','R$ 3.000 a 5.000'],[5000,'#91cf60','R$ 5.000 a 10.000'],[10000,'#1a9850','acima de R$ 10.000']];
const corRenda=r=>r==null?'#999':[...FAIXAS].reverse().find(([m])=>r>=m)[1];

async function carregar(){
  if(!$('arq').files.length)return;
  avisosEntrada=[];mostrarAvisos($('avisos'),[]);
  return comCarregamento($('info'),'Lendo e processando arquivo…',async()=>{
    try{
      const r=await lerEntrada($('arq'),+$('zona').value);
      estudo=areaDeEstudo(r.fc);nome=nomeBase($('arq'));
      if(modoConsulta==='raio'){estudoRaio=estudo;nomeRaio=nome}
      avisosEntrada=r.avisos;
      mostrarAvisos($('avisos'),avisosEntrada);
      if(!estudo)throw new Error('o arquivo não tem geometrias');
      desenharEstudo();
      $('info').textContent=estudo.poligono?'Terreno carregado. Toque em Analisar.':'O arquivo não tem polígono fechado: será analisado o ponto central. Toque em Analisar.';
      $('bAnalisar').disabled=false;
    }catch(e){$('info').textContent='Erro: '+e.message}
  });
}

function desenharEstudo(){
  gTerreno.clearLayers();gSetores.clearLayers();$('resultado').innerHTML='';
  const c=estudo.poligono
    ?L.geoJSON({type:'MultiPolygon',coordinates:estudo.poligono},{style:{color:'#ffd400',weight:3,fillOpacity:.15}})
    :L.circleMarker([estudo.ponto[1],estudo.ponto[0]],{radius:7,color:'#ffd400',weight:3});
  c.addTo(gTerreno);
  mapa.fitBounds(L.featureGroup([c]).getBounds().pad(.5),{maxZoom:16});
}

mapa.on('click',e=>{
  if(modoConsulta!=='raio')return;
  estudo={poligono:null,ponto:[e.latlng.lng,e.latlng.lat]};nome=`ponto_${e.latlng.lat.toFixed(5)}_${e.latlng.lng.toFixed(5)}`;
  estudoRaio=estudo;nomeRaio=nome;
  desenharEstudo();$('bAnalisar').disabled=false;
  $('info').textContent='Ponto escolhido. Toque em Analisar.';
});

function caixa(raio){
  let [x0,y0,x1,y1]=[estudo.ponto[0],estudo.ponto[1],estudo.ponto[0],estudo.ponto[1]];
  for(const pol of estudo.poligono??[])for(const [x,y] of pol[0]){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  const m=raio*1.05,lat=(y0+y1)/2,dx=m/(111320*Math.cos(lat*Math.PI/180)),dy=m/110540;
  return [x0-dx,y0-dy,x1+dx,y1+dy];
}

async function rodar(){
  const porMunicipio=modoConsulta==='municipio';
  if(!estudo||porMunicipio&&!municipioSelecionado)return;
  const porEstado=porMunicipio&&municipioSelecionado.tipo==='estado';
  const raio=+$('raio').value;
  $('info').textContent=`Consultando a malha de setores do IBGE…${porEstado?' A consulta estadual pode levar mais tempo.':' (pode levar alguns segundos)'}`;
  const avisosBase=modoConsulta==='raio'?avisosEntrada:[];
  mostrarAvisos($('avisos'),avisosBase);
  try{
    const t0=performance.now();
    let caixaConsulta;
    if(porMunicipio){
      const bounds=L.geoJSON(municipioSelecionado.limite).getBounds();
      caixaConsulta=[bounds.getWest(),bounds.getSouth(),bounds.getEast(),bounds.getNorth()];
    }else caixaConsulta=caixa(raio);
    const setores=await setoresNaCaixa(caixaConsulta,porMunicipio&&!porEstado?municipioSelecionado.codigo:undefined,porEstado?municipioSelecionado.codigoUF:undefined);
    if(!setores.length)throw new Error(porMunicipio?`nenhum setor censitário encontrado para ${porEstado?'este estado':'este município'}.`:'nenhum setor censitário encontrado aqui. O local fica no Brasil?');
    resultado=porEstado?analisarEstado(estudo,setores,raio):analisar(estudo,setores,{raio});
    
    const codigoMunicipio=porMunicipio&&!porEstado?municipioSelecionado.codigo:setores[0]?.props?.CD_MUN;
    const codigoUF=porMunicipio?municipioSelecionado.codigoUF:setores[0]?.props?.CD_UF;
    let contextoSocioeconomico=null;
    let custoConstrucao=null;
    const avisosConsulta=[];

    let logradouros=[];
    if(!porEstado&&codigoMunicipio){
      try{
        const fc=await buscarLogradouros({codigoMunicipio,caixa:caixaConsulta,limite:10000});
        logradouros=fc.features;
      }catch(e){
        avisosConsulta.push(`Logradouros CNEFE/Faces indisponíveis: ${e.message}`);
      }
    }
    
    if(porEstado){
      $('info').textContent=`Consultando dados socioeconômicos de ${municipioSelecionado.uf.sigla}…`;
      try{
        contextoSocioeconomico=await obterContextoSocioeconomicoUF(codigoUF);
      }catch(e){
        avisosConsulta.push(`Dados socioeconômicos do estado indisponíveis: ${e.message}`);
      }
    }else if(codigoMunicipio){
      $('info').textContent='Consultando dados socioeconômicos do município…';
      try{
        contextoSocioeconomico=await obterContextoSocioeconomico(codigoMunicipio);
      }catch(e){
        avisosConsulta.push(`Dados socioeconômicos do município indisponíveis: ${e.message}`);
      }
    }
    
    if(codigoUF){
      $('info').textContent='Consultando custos de construção (SINAPI)…';
      try{
        custoConstrucao=await obterCustoM2UF(codigoUF);
      }catch(e){
        avisosConsulta.push(`Custos SINAPI indisponíveis para a UF ${codigoUF}: ${e.message}`);
      }
    }
    
    mostrar(resultado,contextoSocioeconomico,custoConstrucao,{porMunicipio,porEstado,municipio:municipioSelecionado,setores,logradouros});
    mostrarAvisos($('avisos'),[...avisosBase,...avisosConsulta]);
    $('info').textContent=`Pronto: ${setores.length} setores ${porEstado?'do estado':porMunicipio?'do município':'consultados'} em ${num((performance.now()-t0)/1000,1)} s.`;
  }catch(e){$('info').textContent='Erro: '+e.message}
}

function resumirSetores(setores,areaM2,contextoSocioeconomico){
  const soma=k=>setores.reduce((t,s)=>t+(Number(s.props[k])||0),0);
  const totalDomiciliosSetores=soma('v0002');
  let responsaveis=0,rendaTotal=0;
  for(const s of setores){
    const r=s.props.renda;
    if(r&&r[0]!=null&&r[2]!=null){responsaveis+=Number(r[0])||0;rendaTotal+=(Number(r[0])||0)*(Number(r[2])||0)}
  }
  const totalDomicilios=contextoSocioeconomico?.indicadores?.totalDomicilios||soma('v0002');
  return {
    populacao:soma('v0001'),
    domicilios:totalDomicilios,
    domiciliosOcupados:contextoSocioeconomico?.indicadores?.ocupados??soma('v0007'),
    densidade:areaM2>0?soma('v0001')/(areaM2/1e6):null,
    rendaMedia:responsaveis?rendaTotal/responsaveis:null,
    taxaVacancia:contextoSocioeconomico?.indicadores?.taxaVacanciaMunicipal??null,
    mediaMoradores:contextoSocioeconomico?.MEDIA_MORADORES?.valor??null,
    proporcaoParticulares:totalDomiciliosSetores>0?soma('v0003')/totalDomiciliosSetores*100:null,
    proporcaoColetivos:totalDomiciliosSetores>0?soma('v0004')/totalDomiciliosSetores*100:null,
    domiciliosVagos:contextoSocioeconomico?.DOMICILIOS_VAGOS?.valor??null,
    domiciliosOcasional:contextoSocioeconomico?.DOMICILIOS_OCASIONAL?.valor??null,
    setores:setores.map(s=>s.props),
  };
}

function analisarEstado(estado,setores,raio){
  const resultado=analisar(estado,[],{raio});
  const areaTotal=setores.reduce((total,s)=>total+(Number(s.props.AREA_KM2)||0),0);
  resultado.setores=setores.map(s=>({
    props:s.props,
    area:0,
    pct:areaTotal?(Number(s.props.AREA_KM2)||0)*100/areaTotal:0,
  }));
  return resultado;
}

function mostrar(r,contextoSocioeconomico=null,custoConstrucao=null,{porMunicipio=false,porEstado=false,municipio=null,setores=[],logradouros=[]}={}){
  gSetores.clearLayers();
  const setoresMapa=porMunicipio?setores:r.entorno.setores;
  if(setoresMapa.length){
    const noTerreno=new Set(porMunicipio?[]:r.setores.map(s=>s.props.CD_SETOR));
    const fc={type:'FeatureCollection',features:setoresMapa.map(s=>({type:'Feature',properties:s.props,geometry:s.geometry}))};
    L.geoJSON(fc,{
      renderer:porEstado?L.canvas({padding:.5}):undefined,
      style:f=>{
        const emTerreno=noTerreno.has(f.properties.CD_SETOR);
        return{color:emTerreno?'#00e5ff':'#ffffff',weight:emTerreno?3:1,fillColor:corRenda(f.properties.renda?.[2]),fillOpacity:.45};
      },
      onEachFeature:(f,l)=>{
        const p=f.properties;
        l.bindTooltip(`Setor ${esc(p.CD_SETOR)}<br>${esc(p.NM_BAIRRO||p.NM_DIST)} · ${esc(p.SITUACAO)}<br>${num(p.v0001)} pessoas · ${num(p.v0002)} domicílios<br>Renda média: ${reais(p.renda?.[2])}`);
      },
    }).addTo(gSetores);
  }
  if(!porMunicipio){
    const [lon,lat]=r.terreno.centro;
    const circ=L.circle([lat,lon],{radius:r.entorno.raio,color:'#193d77',weight:2,dashArray:'6 4',fill:false}).addTo(gSetores);
    mapa.fitBounds(circ.getBounds(),{maxZoom:17,animate:false});
  }
  gTerreno.eachLayer(l=>l.bringToFront?.());

  const locCompleta=localizacao(r.setores);
  const loc=porEstado?locCompleta.filter(l=>l.rotulo==='UF'):locCompleta;
  const e=porMunicipio?resumirSetores(setores,r.terreno.area,contextoSocioeconomico):r.entorno;
  const [lon,lat]=r.terreno.centro;
  const linhaLoc=l=>l.valores.length?l.valores.map(v=>`${esc(v.nome)}${l.valores.length>1?` (${num(v.pct,1)}%)`:''}`).join('; '):'—';
  
  // Seção de contexto socioeconômico
  let secaoSocioeconomica='';
  if(contextoSocioeconomico){
    const ind=contextoSocioeconomico.indicadores;
    const dom=contextoSocioeconomico.DOMICILIOS_OCUPADOS?.valor;
    const vag=contextoSocioeconomico.DOMICILIOS_VAGOS?.valor;
    const ocas=contextoSocioeconomico.DOMICILIOS_OCASIONAL?.valor;
    const moradores=contextoSocioeconomico.MORADORES_OCUPADOS?.valor;
    const mediaMor=contextoSocioeconomico.MEDIA_MORADORES?.valor;
    
    secaoSocioeconomica=`
    <section><h2>Contexto Socioeconômico do ${porEstado?'Estado':'Município'}</h2>
    <div class="indicadores">
      <div><b>${num(ind?.totalDomicilios,0)}</b><span>total de domicílios (${porEstado?'estado':'município'})</span></div>
      <div><b>${num(dom,0)}</b><span>domicílios ocupados</span></div>
      <div><b>${num(vag,0)}</b><span>domicílios vagos</span></div>
      <div><b>${num(ocas,0)}</b><span>domicílios de uso ocasional</span></div>
      <div><b>${ind?.taxaVacanciaMunicipal!=null?num(ind.taxaVacanciaMunicipal,1)+'%':'—'}</b><span>taxa de vacância ${porEstado?'estadual':'municipal'}</span></div>
      <div><b>${num(moradores,0)}</b><span>moradores em domicílios ocupados</span></div>
      <div><b>${mediaMor!=null?num(mediaMor,2):'—'}</b><span>média de moradores por domicílio</span></div>
      <div><b>${ind?.densidadeDomiciliar!=null?num(ind.densidadeDomiciliar,2):'—'}</b><span>densidade domiciliar</span></div>
    </div>
    <p class="aviso">Dados agregados ${porEstado?'do estado':'do município'} via API SIDRA do IBGE (Censo 2022).${porMunicipio?'':' Valores municipais podem diferir das estimativas por setor no raio.'}</p>
    </section>`;
  }
  
  // Seção de custos de construção
  let secaoCustos='';
  if(custoConstrucao){
    secaoCustos=`
    <section><h2>Custos de Construção (SINAPI)</h2>
    <div class="indicadores">
      <div><b>${reais(custoConstrucao.custoTotal)}</b><span>custo médio do m² (${esc(custoConstrucao.uf)})</span></div>
      <div><b>${reais(custoConstrucao.custoMaterial)}</b><span>componente material</span></div>
      <div><b>${reais(custoConstrucao.custoMaoObra)}</b><span>componente mão-de-obra</span></div>
      <div><b>${custoConstrucao.periodo||'—'}</b><span>período de referência</span></div>
    </div>
    <p class="aviso">Custos médios por m² de construção civil por UF, conforme SINAPI/IBGE. Valores em moeda corrente, sem desoneração da folha de pagamento. <strong>Nota:</strong> O SINAPI disponibiliza dados apenas por UF, não por município.</p>
    <p><small>Fonte: SINAPI/IBGE - Sistema Nacional de Pesquisa de Custos e Índices da Construção Civil.</small></p>
    </section>`;
  }
  
  const tituloEntorno=porMunicipio?(porEstado?`Estado: ${esc(municipio.uf.sigla)}`:`Município: ${esc(municipio.nome)} / ${esc(municipio.uf?.sigla)}`):`Entorno: raio de ${num(e.raio/1000,1)} km`;
  const avisoEntorno=porMunicipio
    ?`Totais demográficos e domicílios por ${porEstado?'estado':'município'}: Censo 2022/IBGE; indicadores consultados via SIDRA. A Grade Estatística não está integrada.`
    :`Estimativa: cada setor cortado pelo raio entra na proporção da área dele que fica dentro do raio, como se a população fosse espalhada por igual no setor. ${e.setoresSemRenda?`${e.setoresSemRenda} setores não têm renda divulgada pelo IBGE (sigilo) e ficaram fora da média de renda. `:''}Os limites são do Censo 2022 (IBGE) e não substituem os limites oficiais do município, o zoneamento nem o levantamento topográfico.`;
  const secaoSetores=porMunicipio
    ?`<p>${num(setores.length)} setores censitários ${porEstado?'do estado':'do município'} foram agregados nos indicadores abaixo.</p>`
    :`<h2 style="margin-top:12px">Setores censitários no terreno</h2><div class="tabela"><table><thead><tr><th>Setor</th><th>Situação</th><th>Bairro / distrito</th><th>% do terreno</th><th>Pessoas</th><th>Domicílios</th><th>Renda média</th></tr></thead><tbody>
      ${r.setores.map(s=>{const p=s.props;return`<tr><td>${esc(p.CD_SETOR)}</td><td>${esc(p.SITUACAO)}</td><td>${esc(p.NM_BAIRRO||p.NM_DIST)}</td><td class="n">${num(s.pct,1)}%</td><td class="n">${num(p.v0001)}</td><td class="n">${num(p.v0002)}</td><td class="n">${reais(p.renda?.[2])}</td></tr>`}).join('')}
    </tbody></table></div>`;
  const logradourosPorSetor=new Map();
  for(const f of logradouros){
    const p=f.properties||{},setor=p.CD_SETOR,nomeLog=[p.NM_TIPO_LO||p.NM_TIP_LOG,p.NM_TITULO_LO||p.NM_TIT_LOG,p.NM_NOME_LO||p.NM_LOG||p.LOGRADOURO||p.NOME].filter(Boolean).join(' ');
    if(!nomeLog)continue;
    const key=setor||'Setor não informado';
    if(!logradourosPorSetor.has(key))logradourosPorSetor.set(key,new Set());
    logradourosPorSetor.get(key).add(String(nomeLog));
  }
  const secaoLogradouros=logradourosPorSetor.size?`<section><h2>Logradouros oficiais por setor</h2><div class="tabela"><table><thead><tr><th>Setor censitário</th><th>Logradouros</th></tr></thead><tbody>${[...logradourosPorSetor].map(([setor,nomes])=>`<tr><td>${esc(setor)}</td><td>${[...nomes].sort((a,b)=>a.localeCompare(b,'pt-BR')).map(esc).join('; ')}</td></tr>`).join('')}</tbody></table></div><p><small>Fonte: GeoPackage municipal do IBGE (CNEFE/Faces de Logradouros).</small></p></section>`:'';
  $('resultado').innerHTML=`
  <section><h2>Ficha de localização</h2><div class="tabela"><table><tbody>
    ${loc.map(l=>`<tr><th>${l.rotulo}</th><td>${linhaLoc(l)}</td></tr>`).join('')}
    <tr><th>${porEstado?'Código da UF':'Código do município'}</th><td>${esc(porMunicipio?(porEstado?municipio.codigoUF:municipio.codigo):[...new Set(r.setores.map(s=>s.props.CD_MUN))].join('; '))}</td></tr>
    <tr><th>${porEstado?'Área do estado':porMunicipio?'Área do município':'Área do terreno'}</th><td>${r.terreno.area?num(r.terreno.area,2)+' m² · perímetro '+num(r.terreno.perimetro,2)+' m':'— (ponto)'}</td></tr>
    <tr><th>Coordenada central</th><td>${num(lat,6)}, ${num(lon,6)} (SIRGAS 2000)</td></tr>
  </tbody></table></div>
  ${secaoSetores}</section>
  ${secaoLogradouros}
  <section><h2>${tituloEntorno}</h2>
  <div class="indicadores">
    <div><b>${num(e.populacao)}</b><span>pessoas (${porMunicipio?`Censo ${porEstado?'estadual':'municipal'}`:'estimativa'})</span></div>
    <div><b>${num(e.domicilios)}</b><span>domicílios (${porMunicipio?`Censo ${porEstado?'estadual':'municipal'}`:'estimativa'})</span></div>
    <div><b>${num(e.domiciliosOcupados)}</b><span>domicílios particulares ocupados</span></div>
    <div><b>${num(e.densidade,1)}</b><span>habitantes por km²</span></div>
    <div><b>${reais(e.rendaMedia)}</b><span>renda média mensal do responsável pelo domicílio</span></div>
    <div><b>${num(porMunicipio?setores.length:e.setores.length)}</b><span>setores censitários ${porEstado?'no estado':porMunicipio?'no município':'no raio'}</span></div>
  </div>
  <h3 style="margin-top:16px">Viabilidade Imobiliária</h3>
  <div class="indicadores">
    <div><b>${e.taxaVacancia!=null?num(e.taxaVacancia,1)+'%':'—'}</b><span>taxa de vacância (vagos + uso ocasional)</span></div>
    <div><b>${e.mediaMoradores!=null?num(e.mediaMoradores,2):'—'}</b><span>média de moradores por domicílio ocupado</span></div>
    <div><b>${e.proporcaoParticulares!=null?num(e.proporcaoParticulares,1)+'%':'—'}</b><span>domicílios particulares</span></div>
    <div><b>${e.proporcaoColetivos!=null?num(e.proporcaoColetivos,1)+'%':'—'}</b><span>domicílios coletivos</span></div>
    <div><b>${e.domiciliosVagos!=null?num(e.domiciliosVagos):'—'}</b><span>domicílios vagos</span></div>
    <div><b>${e.domiciliosOcasional!=null?num(e.domiciliosOcasional):'—'}</b><span>domicílios de uso ocasional</span></div>
  </div>
  <div class="legenda">${FAIXAS.map(([,c,t])=>`<span><i style="background:${c}"></i>${t}</span>`).join('')}<span><i style="background:#999"></i>sem dado</span></div>
  <div class="ferr"><button id="bCsv">Baixar planilha (.csv)</button></div>
  <p class="aviso">${avisoEntorno}</p>
  <p><small>Fonte: IBGE, Censo Demográfico 2022: malha de setores com atributos e agregados de rendimento do responsável por setor.</small></p></section>
  ${secaoSocioeconomica}
  ${secaoCustos}`;
  $('bCsv').onclick=()=>comCarregamento($('bCsv'),'Gerando planilha…',()=>baixarCsv(r,loc,contextoSocioeconomico,custoConstrucao,{porMunicipio,porEstado,municipio,setores}));
}

function baixarCsv(r,loc,contextoSocioeconomico=null,custoConstrucao=null,{porMunicipio=false,porEstado=false,municipio=null,setores=[]}={}){
  const q=x=>`"${String(x??'').replace(/"/g,'""')}"`,n=(v,d=2)=>v==null||!Number.isFinite(v)?'':v.toFixed(d).replace('.',',');
  const e=porMunicipio?resumirSetores(setores,r.terreno.area,contextoSocioeconomico):r.entorno;
  const L_=[[porEstado?'Consulta por estado':porMunicipio?'Consulta por município':'Ficha de localização'],...loc.map(l=>[l.rotulo,l.valores.map(v=>`${v.nome} (${n(v.pct,1)}%)`).join('; ')]),
    [porEstado?'Área do estado (m²)':porMunicipio?'Área do município (m²)':'Área do terreno (m²)',n(r.terreno.area)],['Latitude',n(r.terreno.centro[1],6)],['Longitude',n(r.terreno.centro[0],6)],[],
    [porEstado?`Estado ${municipio.uf.sigla} · IBGE ${municipio.codigoUF}`:porMunicipio?`Município ${municipio.nome} / ${municipio.uf?.sigla} · IBGE ${municipio.codigo}`:`Entorno (raio ${r.entorno.raio} m) - estimativas por proporção de área`],
    ['Pessoas',n(e.populacao,0)],['Domicílios',n(e.domicilios,0)],
    ['Domicílios particulares ocupados',n(e.domiciliosOcupados,0)],['Densidade (hab/km²)',n(e.densidade,1)],['Renda média do responsável (R$)',n(e.rendaMedia)],[],
    ['Viabilidade Imobiliária'],['Taxa de vacância (%)',n(e.taxaVacancia,1)],['Média de moradores por domicílio',n(e.mediaMoradores,2)],
    ['Domicílios particulares (%)',n(e.proporcaoParticulares,1)],['Domicílios coletivos (%)',n(e.proporcaoColetivos,1)],
    ['Domicílios vagos',n(e.domiciliosVagos,0)],['Domicílios de uso ocasional',n(e.domiciliosOcasional,0)],[]];
  
  // Adicionar dados socioeconômicos se disponíveis
  if(contextoSocioeconomico){
    const ind=contextoSocioeconomico.indicadores;
    const moradores=contextoSocioeconomico.MORADORES_OCUPADOS?.valor;
    const mediaMor=contextoSocioeconomico.MEDIA_MORADORES?.valor;
    L_.push([`Contexto Socioeconômico do ${porEstado?'Estado':'Município'} (API SIDRA)`],
      [`Total de domicílios (${porEstado?'estado':'município'})`,n(ind?.totalDomicilios,0)],
      ['Domicílios ocupados',n(contextoSocioeconomico.DOMICILIOS_OCUPADOS?.valor,0)],
      ['Domicílios vagos',n(contextoSocioeconomico.DOMICILIOS_VAGOS?.valor,0)],
      ['Domicílios de uso ocasional',n(contextoSocioeconomico.DOMICILIOS_OCASIONAL?.valor,0)],
      [`Taxa de vacância ${porEstado?'estadual':'municipal'} (%)`,n(ind?.taxaVacanciaMunicipal,1)],
      ['Moradores em domicílios ocupados',n(moradores,0)],
      ['Média de moradores por domicílio',n(mediaMor,2)],
      ['Densidade domiciliar',n(ind?.densidadeDomiciliar,2)],[]);
  }
  
  // Adicionar custos de construção se disponíveis
  if(custoConstrucao){
    L_.push(['Custos de Construção (SINAPI/IBGE)'],
      ['UF',q(custoConstrucao.uf)],
      ['Custo médio do m² (R$)',n(custoConstrucao.custoTotal)],
      ['Componente material (R$)',n(custoConstrucao.custoMaterial)],
      ['Componente mão-de-obra (R$)',n(custoConstrucao.custoMaoObra)],
      ['Período de referência',q(custoConstrucao.periodo)],[]);
  }
  
  L_.push(['Setor','Situação','UF','Município','Distrito','Subdistrito','Bairro',porEstado?'% da área dos setores no estado':porMunicipio?'% do município':'% do terreno',porEstado?'Setor estadual':porMunicipio?'Setor municipal':'Fração do setor no raio','Pessoas no setor','Domicílios no setor','Média de moradores','Responsáveis','Renda média (R$)','Renda mediana (R$)']);
  const pct=new Map(r.setores.map(s=>[s.props.CD_SETOR,s.pct]));
  const setoresCsv=porMunicipio?setores.map(s=>({...s,fracao:1})):r.entorno.setores;
  for(const s of setoresCsv){const p=s.props;L_.push([p.CD_SETOR,p.SITUACAO,p.NM_UF,p.NM_MUN,p.NM_DIST,p.NM_SUBDIST,p.NM_BAIRRO,n(pct.get(p.CD_SETOR),1),n(s.fracao,4),p.v0001,p.v0002,n(p.v0005),p.renda?.[0],n(p.renda?.[2]),n(p.renda?.[3])])}
  L_.push([],['Fonte: IBGE, Censo Demográfico 2022.'],[FONTE_SETORES]);
  salvar(new Blob(['\ufeff'+L_.map(l=>l.map(q).join(';')).join('\r\n')],{type:'text/csv'}),`viabilidade_${nome.normalize('NFD').replace(/[^\w-]+/g,'_').slice(0,60)}.csv`);
  $('info').textContent='Planilha CSV gerada.';
}

$('arq').onchange=carregar;
$('zona').onchange=carregar;
$('bAnalisar').onclick=()=>comCarregamento($('bAnalisar'),'Consultando…',rodar);

document.querySelectorAll('input[name="modoConsulta"]').forEach(input=>input.onchange=()=>{
  modoConsulta=input.value;
  const porMunicipio=modoConsulta==='municipio';
  $('seletorMunicipio').hidden=!porMunicipio;
  $('entradaRaio').hidden=porMunicipio;
  $('raio').closest('label').hidden=porMunicipio;
  seletorMunicipio?.mostrar(porMunicipio);
  gSetores.clearLayers();$('resultado').innerHTML='';
  if(porMunicipio){
    if(municipioSelecionado){
      estudo=areaDeEstudo(municipioSelecionado.limite);
      nome=`${municipioSelecionado.nome}_${municipioSelecionado.uf?.sigla}`;
      desenharEstudo();$('bAnalisar').disabled=false;
      $('info').textContent=`${municipioSelecionado.tipo==='estado'?'Estado':'Município'} ${municipioSelecionado.nome} selecionado. Toque em Analisar.`;
    }else{
      estudo=null;gTerreno.clearLayers();$('bAnalisar').disabled=true;
      $('info').textContent='Selecione um estado e um município ou a UF inteira para consultar.';
    }
  }else{
    if($('arq').files.length)carregar();
    else if(estudoRaio){
      estudo=estudoRaio;nome=nomeRaio;
      desenharEstudo();$('bAnalisar').disabled=false;
      $('info').textContent='Ponto/terreno pronto. Toque em Analisar.';
    }else{
      gTerreno.clearLayers();$('bAnalisar').disabled=true;
      $('info').textContent='Abra o arquivo do terreno ou toque no mapa para analisar um ponto.';
    }
  }
});

criarSeletorMunicipio($('seletorMunicipio'),mapa,m=>{
  municipioSelecionado=m;
  if(modoConsulta!=='municipio')return;
  gSetores.clearLayers();$('resultado').innerHTML='';
  if(!m){
    estudo=null;gTerreno.clearLayers();$('bAnalisar').disabled=true;
    $('info').textContent='Selecione um estado e um município ou a UF inteira para consultar.';
    return;
  }
  estudo=areaDeEstudo(m.limite);nome=`${m.nome}_${m.uf?.sigla}`;
  desenharEstudo();$('bAnalisar').disabled=false;
  $('info').textContent=`${m.tipo==='estado'?'Estado':'Município'} ${m.nome} selecionado. Toque em Analisar.`;
}).then(api=>{seletorMunicipio=api});
