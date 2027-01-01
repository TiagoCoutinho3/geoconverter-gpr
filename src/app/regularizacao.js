import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './base.css';
import './regularizacao.css';
import {criarMapa} from './mapa.js';
import {$,preencherZonas,lerEntrada,mostrarAvisos,nomeBase} from './comum.js';
import {feicoesSimples,primeiraCoord} from '../engine/core/feature.js';
import {zonaDaLongitude,ZONAS} from '../engine/core/crs.js';
import {buscarImoveis} from '../engine/cadastro/fontes.js';
import {buscarLogradouros} from './cnefe.js';
import {criarSeletorMunicipio} from './seletor-municipio.js';
import {comCarregamento} from './loading.js';

const mapa=criarMapa('mapa','satelite',true);
const gAlvo=L.layerGroup().addTo(mapa),gResultado=L.featureGroup().addTo(mapa),gPonto=L.layerGroup().addTo(mapa),gCnefe=L.layerGroup();
preencherZonas($('zona'));

let geometria=null,geometriaRaio=null,modoConsulta='raio',municipioSelecionado=null,seletorMunicipio=null; // GeoJSON geometry usada na busca
let resultados={sigef:[],car:[]};
let logradouros={type:'FeatureCollection',features:[]};
let paginaResultados=0;
const ITENS_POR_PAGINA=100;
const esc=s=>String(s??'').replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
const num=(v,d=2)=>v==null||!Number.isFinite(v)?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
function corImovel(indice){
  const faixa=(indice*137.508)%240;
  const matiz=faixa<=60?faixa:180+faixa-60;
  return`hsl(${matiz.toFixed(1)} 88% 48%)`;
}

// Extrai geometrias Polygon/MultiPolygon de uma FeatureCollection.
function poligonosDe(fc){
  const out=[];
  for(const f of feicoesSimples(fc)){
    const g=f.geometry;
    if(!g)continue;
    if(g.type==='Polygon')out.push(g);
    else if(g.type==='MultiPolygon')out.push(g);
  }
  return out;
}

function geometriaDePoligonos(polys){
  if(!polys.length)return null;
  if(polys.length===1)return polys[0];
  return{type:'MultiPolygon',coordinates:polys.flatMap(g=>g.type==='Polygon'?[g.coordinates]:g.coordinates)};
}

async function carregar(){
  mostrarAvisos($('avisos'),[]);resultados={sigef:[],car:[]};gResultado.clearLayers();$('resultado').innerHTML='';
  if(!$('arq').files.length){geometria=null;gAlvo.clearLayers();return}
  return comCarregamento($('info'),'Lendo e processando arquivo…',async()=>{
    try{
      const r=await lerEntrada($('arq'),+$('zona').value);
      if(r.formato!=='DXF'&&!r.avisos.some(a=>a.includes('projetadas'))){
        const c=primeiraCoord(r.fc),z=c&&zonaDaLongitude(c[0]);
        if(ZONAS.includes(z))$('zona').value=z;
      }
      mostrarAvisos($('avisos'),r.avisos);
      const polys=poligonosDe(r.fc);
      if(!polys.length){$('info').textContent='O arquivo não tem polígono fechado. Envie DXF/SHP/GeoJSON com área.';geometria=null;gAlvo.clearLayers();return}
      geometria=geometriaDePoligonos(polys);
      if(modoConsulta==='raio')geometriaRaio=geometria;
      desenharAlvo();
      const area=polys.reduce((t,g)=>t+(g.type==='Polygon'?areaGeo(g):g.coordinates.reduce((s,c)=>s+areaGeo({type:'Polygon',coordinates:c}),0)),0);
      $('info').textContent=`Polígono carregado (${polys.length} parte(s), ~${num(area/10000,2)} ha). Toque em Buscar imóveis.`;
      $('bBuscar').disabled=false;
    }catch(e){$('info').textContent='Erro: '+e.message}
  });
}

// Área aproximada em m² de um Polygon GeoJSON (graus) — só para exibição; a busca usa o polígono real.
function areaGeo(g){
  const ring=g.coordinates[0];if(!ring||ring.length<4)return 0;
  let a=0;for(let i=0;i<ring.length-1;i++)a+=ring[i][0]*ring[i+1][1]-ring[i+1][0]*ring[i][1];
  return Math.abs(a/2)*111320*111320*Math.cos(ring[0][1]*Math.PI/180);
}

function desenharAlvo(){
  gAlvo.clearLayers();gPonto.clearLayers();
  if(!geometria)return;
  const cor=geometria.type==='Point'?'#00e5ff':'#ffd400';
  const layer=geometria.type==='Point'
    ?L.circleMarker([geometria.coordinates[1],geometria.coordinates[0]],{radius:8,color:cor,weight:3,fillOpacity:.4}).addTo(gAlvo)
    :L.geoJSON(geometria,{style:{color:cor,weight:3,fillOpacity:.15}}).addTo(gAlvo);
  if(geometria.type==='Point')mapa.setView(layer.getLatLng(),Math.max(mapa.getZoom(),15));
  else{const b=layer.getBounds();if(b.isValid())mapa.fitBounds(b.pad(.3),{maxZoom:17})}
}

mapa.on('click',e=>{
  if(modoConsulta!=='raio')return;
  geometria={type:'Point',coordinates:[e.latlng.lng,e.latlng.lat]};
  geometriaRaio=geometria;
  desenharAlvo();
  $('info').textContent=`Ponto escolhido (${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}). Toque em Buscar imóveis.`;
  $('bBuscar').disabled=false;
});

async function buscar(){
  if(!geometria)return;
  $('info').textContent=modoConsulta==='municipio'&&municipioSelecionado?.tipo==='estado'
    ?'Consultando imóveis de todo o estado em SIGEF/INCRA e CAR/SICAR… a busca pode levar mais tempo.'
    :'Consultando SIGEF/INCRA e CAR/SICAR…';
  mostrarAvisos($('avisos'),[]);paginaResultados=0;
  try{
    const raio=+$('raio').value;
    const consultaImoveis=buscarImoveis(geometria,{
      raio,maxFeatures:500,
      ...(modoConsulta==='municipio'?{
        uf:municipioSelecionado.uf.sigla,
        ...(municipioSelecionado.tipo==='estado'?{ufId:municipioSelecionado.codigoUF}:{municipioId:municipioSelecionado.codigo}),
      }:{}),
    });
    let avisoCnefe='';
    const consultaLogradouros=$('mostrarLogradouros').checked&&modoConsulta==='municipio'&&municipioSelecionado?.tipo==='municipio'
      ?buscarLogradouros({codigoMunicipio:municipioSelecionado.codigo,caixa:(()=>{const b=L.geoJSON(municipioSelecionado.limite).getBounds();return[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]})()})
        .catch(e=>{avisoCnefe=`Logradouros IBGE indisponíveis: ${e.message}`;return{type:'FeatureCollection',features:[]}})
      :Promise.resolve({type:'FeatureCollection',features:[]});
    const [r,fcLogradouros]=await Promise.all([consultaImoveis,consultaLogradouros]);
    logradouros=fcLogradouros;
    desenharLogradouros();
    resultados={sigef:r.sigef,car:r.car};
    mostrarAvisos($('avisos'),[...r.avisos,...(avisoCnefe?[avisoCnefe]:[])]);
    desenharResultados();
    const total=r.sigef.length+r.car.length;
    if(total)$('info').textContent=`${total} imóvel(is) encontrado(s)${modoConsulta==='municipio'?` em ${municipioSelecionado.tipo==='estado'?'Estado ':''}${municipioSelecionado.nome} / ${municipioSelecionado.uf.sigla}`:''}: ${r.sigef.length} SIGEF, ${r.car.length} CAR.`;
    else if(r.avisos.length===2)$('info').textContent='Não foi possível consultar SIGEF/INCRA nem CAR/SICAR. Veja os avisos das fontes.';
    else if(r.avisos.length)$('info').textContent='Nenhum imóvel encontrado nas fontes disponíveis dentro da distância escolhida. Veja o aviso da fonte indisponível.';
    else $('info').textContent='Nenhum imóvel encontrado nas fontes consultadas. Isso não confirma ausência de imóveis na região.';
    renderTabela();
  }catch(e){$('info').textContent='Erro: '+e.message}
}

function desenharLogradouros(){
  gCnefe.clearLayers();
  if(!logradouros.features.length)return;
  L.geoJSON(logradouros,{
    style:{color:'#ff6b6b',weight:2,opacity:.85},
    pointToLayer:(_f,latlng)=>L.circleMarker(latlng,{radius:4,color:'#ff6b6b',fillOpacity:.8}),
    onEachFeature:(f,l)=>{
      const p=f.properties||{},nome=[p.NM_TIPO_LO||p.NM_TIP_LOG,p.NM_TITULO_LO||p.NM_TIT_LOG,p.NM_NOME_LO||p.NM_LOG||p.LOGRADOURO||p.NOME].filter(Boolean).join(' ');
      if(nome)l.bindPopup(`<b>Logradouro:</b> ${esc(nome)}`);
    },
  }).addTo(gCnefe);
}

$('mostrarLogradouros').onchange=()=>{
  if($('mostrarLogradouros').checked)gCnefe.addTo(mapa);
  else mapa.removeLayer(gCnefe);
};

function desenharResultados(){
  gResultado.clearLayers();
  const todos=[
    ...resultados.sigef.map((i,n)=>({...i,_g:i.geometry,_cor:corImovel(n)})),
    ...resultados.car.map((i,n)=>({...i,_g:i.geometry,_cor:corImovel(resultados.sigef.length+n)})),
  ];
  if(municipioSelecionado?.tipo==='estado'){
    const fc={type:'FeatureCollection',features:todos.map((it,_indice)=>it._g?{type:'Feature',properties:{_indice},geometry:it._g}:null).filter(Boolean)};
    L.geoJSON(fc,{
      renderer:L.canvas({padding:.5}),
      style:f=>({color:todos[f.properties._indice]._cor,fillColor:todos[f.properties._indice]._cor,weight:2,fillOpacity:.22}),
      onEachFeature:(f,l)=>{
        const it=todos[f.properties._indice];
        l.bindTooltip(`${it.fonte}<br>${esc(it.codigo||it.matricula||'—')}`);
        l.on('click',()=>mostrarDetalhe(it));
      },
    }).addTo(gResultado);
    if(gResultado.getLayers().length){
      const b=gResultado.getBounds();if(b.isValid())mapa.fitBounds(b.pad(.2),{maxZoom:18});
    }
    return;
  }
  for(const it of todos){
    if(!it._g)continue;
    const layer=L.geoJSON(it._g,{style:{color:it._cor,fillColor:it._cor,weight:2,fillOpacity:.22}}).addTo(gResultado);
    layer.bindTooltip(`${it.fonte}<br>${esc(it.codigo||it.matricula||'—')}`);
    layer.on('click',()=>mostrarDetalhe(it));
  }
  if(gResultado.getLayers().length){
    const b=gResultado.getBounds();if(b.isValid())mapa.fitBounds(b.pad(.2),{maxZoom:18});
  }
}

function linhaSigef(i,index){
  const cor=corImovel(index);
  return`<tr data-f="sigef" data-c="${esc(i.codigo)}">
    <td><span class="amostra-cor" style="background-color:${cor}" role="img" aria-label="Cor do imóvel no mapa" title="Cor do imóvel no mapa"></span></td>
    <td>SIGEF</td><td>${esc(i.codigo||'—')}</td><td>${esc(i.matricula||i.cns||'—')}</td>
    <td>${esc(i.status||'—')}</td><td class="n">${i.areaHa!=null?num(i.areaHa,2)+' ha':'—'}</td>
    <td>${esc(i.nomeArea||i.natureza||'—')}</td>
    <td><button class="mini" data-idx="${index}">Ver</button></td></tr>`;
}
function linhaCar(i,index){
  const cor=corImovel(resultados.sigef.length+index);
  return`<tr data-f="car" data-c="${esc(i.codigo)}">
    <td><span class="amostra-cor" style="background-color:${cor}" role="img" aria-label="Cor do imóvel no mapa" title="Cor do imóvel no mapa"></span></td>
    <td>CAR</td><td>${esc(i.codigo||'—')}</td><td>—</td>
    <td>${esc(i.status||'—')}</td><td class="n">${i.areaHa!=null?num(i.areaHa,2)+' ha':'—'}</td>
    <td>${esc(i.municipio||'—')}${i.uf?' / '+esc(i.uf):''}</td>
    <td><button class="mini" data-idx="${index}">Ver</button></td></tr>`;
}

function renderTabela(){
  const total=resultados.sigef.length+resultados.car.length;
  if(!total){paginaResultados=0;$('resultado').innerHTML='';return}
  const totalPaginas=Math.ceil(total/ITENS_POR_PAGINA);
  paginaResultados=Math.min(paginaResultados,totalPaginas-1);
  const itens=[
    ...resultados.sigef.map((item,index)=>({item,index,tipo:'sigef'})),
    ...resultados.car.map((item,index)=>({item,index,tipo:'car'})),
  ].slice(paginaResultados*ITENS_POR_PAGINA,(paginaResultados+1)*ITENS_POR_PAGINA);
  const navegacao=totalPaginas>1?`<div class="ferr">
    <button id="paginaAnterior" ${paginaResultados===0?'disabled':''}>Anterior</button>
    <span>Página ${paginaResultados+1} de ${totalPaginas}</span>
    <button id="paginaProxima" ${paginaResultados===totalPaginas-1?'disabled':''}>Próxima</button>
  </div>`:'';
  $('resultado').innerHTML=`<section><h2>Imóveis encontrados (${total})</h2>
  ${navegacao}
  <div class="tabela"><table><thead><tr><th>Mapa</th><th>Fonte</th><th>Código</th><th>Matrícula/CNS</th><th>Status</th><th>Área</th><th>Local/Natureza</th><th></th></tr></thead>
  <tbody>${itens.map(({item,index,tipo})=>tipo==='sigef'?linhaSigef(item,index):linhaCar(item,index)).join('')}</tbody></table></div>
  <div id="detalhe"></div></section>`;
  $('resultado').querySelectorAll('button.mini').forEach(b=>b.onclick=()=>{
    const idx=+b.dataset.idx,f=b.closest('tr').dataset.f;
    mostrarDetalhe(f==='sigef'?resultados.sigef[idx]:resultados.car[idx]);
  });
  const anterior=document.getElementById('paginaAnterior');
  const proxima=document.getElementById('paginaProxima');
  if(anterior)anterior.onclick=()=>{paginaResultados--;renderTabela()};
  if(proxima)proxima.onclick=()=>{paginaResultados++;renderTabela()};
}

function centroideGeom(g){
  if(!g)return null;
  const pts=[];const junta=c=>{if(typeof c[0]==='number')pts.push(c);else c.forEach(junta)};
  junta(g.coordinates??[]);
  if(!pts.length)return null;
  return[pts.reduce((t,p)=>t+p[0],0)/pts.length,pts.reduce((t,p)=>t+p[1],0)/pts.length];
}

function mostrarDetalhe(it){
  const c=centroideGeom(it._g||it.geometry);
  const dl=Object.entries(it.props||{}).filter(([,v])=>v!=null&&typeof v!=='object'&&String(v).trim()!=='')
    .map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  const maps=c?`<a class="mini" href="https://www.google.com/maps?q=${c[1]},${c[0]}" target="_blank" rel="noopener">Abrir no mapa</a>`:'';
  const onr=`<a class="mini" href="https://onr.org.br" target="_blank" rel="noopener">Consultar no ONR</a>`;
  $('detalhe').innerHTML=`<div class="detalhe"><h2>${esc(it.fonte)} — ${esc(it.codigo||'—')}</h2>
  <dl>
    ${it.matricula?`<dt>Matrícula</dt><dd>${esc(it.matricula)}</dd>`:''}
    ${it.cns?`<dt>CNS</dt><dd>${esc(it.cns)}</dd>`:''}
    ${it.status?`<dt>Status</dt><dd>${esc(it.status)}</dd>`:''}
    ${it.areaHa!=null?`<dt>Área</dt><dd>${num(it.areaHa,2)} ha</dd>`:''}
    ${it.municipio?`<dt>Município</dt><dd>${esc(it.municipio)}${it.uf?' / '+esc(it.uf):''}</dd>`:''}
    ${it.natureza?`<dt>Natureza</dt><dd>${esc(it.natureza)}</dd>`:''}
    ${it.tipo?`<dt>Tipo</dt><dd>${esc(it.tipo)}</dd>`:''}
    ${it.dataRegistro?`<dt>Registro</dt><dd>${esc(it.dataRegistro)}</dd>`:''}
  </dl>
  <details><summary>Atributos brutos</summary><dl>${dl}</dl></details>
  <div class="acoes">${maps}${onr}</div>
  <p class="aviso">Dados públicos de SIGEF/INCRA e CAR/SICAR. Nome e contato do proprietário não são publicados (LGPD). Para matrícula detalhada, consulte o cartório via ONR/SINTER.</p>
  </div>`;
  $('detalhe').scrollIntoView({behavior:'smooth',block:'nearest'});
}

$('arq').onchange=carregar;
$('zona').onchange=()=>{if($('arq').files.length)carregar()};
$('bBuscar').onclick=()=>comCarregamento($('bBuscar'),'Consultando imóveis…',buscar);

document.querySelectorAll('input[name="modoConsulta"]').forEach(input=>input.onchange=()=>{
  modoConsulta=input.value;
  const porMunicipio=modoConsulta==='municipio';
  $('seletorMunicipio').hidden=!porMunicipio;
  $('entradaRaio').hidden=porMunicipio;
  $('raio').closest('label').hidden=porMunicipio;
  seletorMunicipio?.mostrar(porMunicipio);
  resultados={sigef:[],car:[]};logradouros={type:'FeatureCollection',features:[]};desenharLogradouros();paginaResultados=0;gResultado.clearLayers();gCnefe.clearLayers();$('resultado').innerHTML='';
  if(porMunicipio){
    if(municipioSelecionado){
      geometria=geometriaDePoligonos(poligonosDe(municipioSelecionado.limite));
      desenharAlvo();$('bBuscar').disabled=false;
      $('info').textContent=`${municipioSelecionado.tipo==='estado'?'Estado':'Município'} ${municipioSelecionado.nome} selecionado. Toque em Buscar imóveis.`;
    }else{
      geometria=null;gAlvo.clearLayers();$('bBuscar').disabled=true;
      $('info').textContent='Selecione um estado e um município ou a UF inteira para buscar imóveis.';
    }
  }else if($('arq').files.length){
    carregar();
  }else if(geometriaRaio){
    geometria=geometriaRaio;desenharAlvo();$('bBuscar').disabled=false;
    $('info').textContent='Polígono/ponto pronto. Toque em Buscar imóveis.';
  }else{
    geometria=null;gAlvo.clearLayers();$('bBuscar').disabled=true;
    $('info').textContent='Envie um polígono ou toque no mapa.';
  }
});

criarSeletorMunicipio($('seletorMunicipio'),mapa,m=>{
  municipioSelecionado=m;
  if(modoConsulta!=='municipio')return;
  resultados={sigef:[],car:[]};logradouros={type:'FeatureCollection',features:[]};desenharLogradouros();paginaResultados=0;gResultado.clearLayers();$('resultado').innerHTML='';
  if(!m){
    geometria=null;gAlvo.clearLayers();$('bBuscar').disabled=true;
    $('info').textContent='Selecione um estado e um município ou a UF inteira para buscar imóveis.';
    return;
  }
  geometria=geometriaDePoligonos(poligonosDe(m.limite));
  desenharAlvo();$('bBuscar').disabled=false;
  $('info').textContent=`${m.tipo==='estado'?'Estado':'Município'} ${m.nome} selecionado. Toque em Buscar imóveis.`;
}).then(api=>{seletorMunicipio=api});
