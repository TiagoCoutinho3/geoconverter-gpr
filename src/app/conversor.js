import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './base.css';
import {criarMapa,salvar,mudarFundo} from './mapa.js';
import {$,preencherZonas,lerEntrada,mostrarAvisos,nomeBase,desenharColecao} from './comum.js';
import {converter,FORMATOS_SAIDA} from '../engine/converters/index.js';
import {feicoesSimples,primeiraCoord} from '../engine/core/feature.js';
import {zonaDaLongitude,ZONAS} from '../engine/core/crs.js';
import {buscar,irPara} from './busca.js';
import {carregarEstados,carregarMunicipiosEstado,limparTerritorios,camadaEstados,camadaMunicipios} from './territorio.js';

let mapa,grupo,atual=null,historico=[],sel=new Set();
let modoDesenho=null,pontosLinha=[],tempLayer=null;
preencherZonas($('zona'));
$('saida').innerHTML=Object.entries(FORMATOS_SAIDA).map(([k,f])=>`<option value="${k}">${f.rotulo}</option>`).join('');

function criarMapaComModo(modo){
  if(mapa){mapa.remove()}
  mapa=criarMapa('mapa',modo,false);
  grupo=L.layerGroup().addTo(mapa);
}

function atualizarInterface(){
  const saida=$('saida').value;
  const eDXF=saida==='dxf';
  $('opcoes-dxf').style.display=eDXF?'block':'none';
  $('editor-cad').style.display=eDXF?'block':'none';
  if(mapa){
    const novoModo=eDXF?'cad':'satelite';
    const container=$('mapa');
    const atualModo=container.style.backgroundColor==='rgb(255, 255, 255)'?'cad':'satelite';
    if(novoModo!==atualModo){
      mudarFundo(mapa,novoModo);
    }
  }
}

$('saida').onchange=atualizarInterface;
criarMapaComModo('satelite');

// Controles territoriais
$('mostrarEstados').onchange=async()=>{
  if($('mostrarEstados').checked){
    await carregarEstados(mapa);
  }else{
    limparTerritorios(mapa);
  }
};

$('mostrarMunicipios').onchange=async()=>{
  if($('mostrarMunicipios').checked){
    // Carregar municípios do estado visível no mapa (simplificado para RJ por enquanto)
    await carregarMunicipiosEstado(mapa,'33'); // 33 = código IBGE do RJ
  }else{
    // Remover apenas camada de municípios, manter estados
    if(camadaMunicipios)mapa.removeLayer(camadaMunicipios);
  }
};

// Lógica de busca
let marcadorBusca=null;
$('btnBusca').onclick=async()=>{
  const query=$('busca').value.trim();
  if(!query)return;
  $('btnBusca').disabled=true;
  $('btnBusca').textContent='Buscando…';
  try{
    const resultados=await buscar(query);
    const div=$('resultadosBusca');
    div.style.display=resultados.length?'block':'none';
    div.innerHTML='';
    if(!resultados.length){
      div.innerHTML='<p style="padding:8px;color:#666">Nenhum resultado encontrado.</p>';
    }else{
      resultados.forEach((r,i)=>{
        const btn=document.createElement('button');
        btn.style.cssText='width:100%;text-align:left;padding:8px;margin:2px 0;background:#fff;border:1px solid #c3cee0;cursor:pointer';
        btn.textContent=r.titulo;
        btn.onclick=()=>{
          if(marcadorBusca)marcadorBusca.remove();
          marcadorBusca=irPara(mapa,r.lat,r.lng);
          div.style.display='none';
          $('busca').value='';
        };
        div.appendChild(btn);
      });
    }
  }catch(e){
    $('info').textContent='Erro na busca: '+e.message;
  }finally{
    $('btnBusca').disabled=false;
    $('btnBusca').textContent='Buscar';
  }
};

$('busca').onkeypress=ev=>{
  if(ev.key==='Enter')$('btnBusca').click();
};

async function carregar(){
  atual=null;$('baixar').disabled=true;mostrarAvisos($('avisos'),[]);sel.clear();historico=[];
  if(!$('arq').files.length)return;
  $('info').textContent='Lendo…';
  try{
    const r=await lerEntrada($('arq'),+$('zona').value);
    if(r.formato!=='DXF'&&!r.avisos.some(a=>a.includes('projetadas'))){
      const c=primeiraCoord(r.fc),z=c&&zonaDaLongitude(c[0]);
      if(ZONAS.includes(z))$('zona').value=z;
    }
    const n={Point:0,LineString:0,Polygon:0};
    for(const f of feicoesSimples(todosFeatures(r.fc)))n[f.geometry.type]++;
    $('info').textContent=`${r.formato}: ${n.Polygon} polígonos, ${n.LineString} linhas, ${n.Point} pontos/textos.`;
    mostrarAvisos($('avisos'),r.avisos);
    atual=r;
    desenharComSelecao();
    atualizarInterface();
    $('baixar').disabled=!r.fc.features.length;
  }catch(e){$('info').textContent='Erro: '+e.message;grupo.clearLayers()}
}

function todosFeatures(fc){
  return fc.features.filter(f=>!f.properties?.apagada);
}

const SEL={color:'#00e5ff',weight:4};
function desenharComSelecao(){
  grupo.clearLayers();
  if(!atual)return;
  const fc=todosFeatures(atual.fc);
  const camada=L.geoJSON(fc,{
    style:f=>({color:f.geometry.type.includes('Polygon')?'#ffd400':'#ff5a36',weight:2,fillOpacity:.15}),
    pointToLayer:(f,ll)=>L.circleMarker(ll,{radius:3,color:'#fff',weight:1,fillColor:'#193d77',fillOpacity:1}),
    onEachFeature:(f,l)=>{
      const t=f.properties?.texto??f.properties?.name;
      if(t)l.bindTooltip(String(t));
      l.cor=l.options.color;l.peso=l.options.weight;
      if(sel.has(f))l.setStyle(SEL);
      l.on('click',ev=>{
        if(retangulo)return;
        L.DomEvent.stop(ev);
        if(sel.has(f)){sel.delete(f);l.setStyle({color:l.cor,weight:l.peso})}
        else{sel.add(f);l.setStyle(SEL)}
        botoes();
      });
    }
  }).addTo(grupo);
  const b=camada.getBounds();if(b.isValid())mapa.fitBounds(b,{maxZoom:19});
}

function botoes(){
  $('bApagar').textContent='Apagar selecionados'+(sel.size?` (${sel.size})`:'' );
  $('bApagar').disabled=$('bLimpar').disabled=!sel.size;
  $('bDesfazer').disabled=!historico.length;
}

function cancelarModoDesenho(){
  modoDesenho=null;
  pontosLinha=[];
  if(tempLayer){tempLayer.remove();tempLayer=null}
  $('bLinha').setAttribute('aria-pressed',false);
  $('bTexto').setAttribute('aria-pressed',false);
  $('mapa').classList.remove('ret');
  for(const h of [mapa.dragging,mapa.touchZoom,mapa.doubleClickZoom])h.enable();
}

$('bLinha').onclick=()=>{
  if(modoDesenho==='linha'){cancelarModoDesenho();return}
  if(retangulo){$('bRet').click()}
  modoDesenho='linha';
  pontosLinha=[];
  $('bLinha').setAttribute('aria-pressed',true);
  $('mapa').classList.add('ret');
  for(const h of [mapa.dragging,mapa.touchZoom,mapa.doubleClickZoom])h.disable();
};

$('bTexto').onclick=()=>{
  if(modoDesenho==='texto'){cancelarModoDesenho();return}
  if(retangulo){$('bRet').click()}
  modoDesenho='texto';
  $('bTexto').setAttribute('aria-pressed',true);
  $('mapa').classList.add('ret');
  for(const h of [mapa.dragging,mapa.touchZoom,mapa.doubleClickZoom])h.disable();
  $('painel-texto').style.display='block';
  $('novoTexto').focus();
};

$('bCancelarTexto').onclick=()=>{
  $('painel-texto').style.display='none';
  $('novoTexto').value='';
  cancelarModoDesenho();
};

$('bConfirmarTexto').onclick=()=>{
  const texto=$('novoTexto').value.trim();
  if(!texto){$('info').textContent='Digite um texto';return}
  modoDesenho='texto-confirmado';
  $('painel-texto').style.display='none';
};

mapa.on('click',ev=>{
  if(!modoDesenho)return;
  if(modoDesenho==='linha'){
    pontosLinha.push(ev.latlng);
    if(tempLayer)tempLayer.remove();
    tempLayer=L.polyline(pontosLinha,{color:'#00e5ff',weight:2,dashArray:'5'}).addTo(mapa);
    if(pontosLinha.length>=2){
      mapa.doubleClickZoom.disable();
    }
  }else if(modoDesenho==='texto-confirmado'){
    const texto=$('novoTexto').value.trim();
    if(!texto)return;
    const novaFeature={
      type:'Feature',
      geometry:{type:'Point',coordinates:[ev.latlng.lng,ev.latlng.lat]},
      properties:{texto}
    };
    if(!atual.fc.features)atual.fc.features=[];
    atual.fc.features.push(novaFeature);
    historico.push([{tipo:'adicionado',feature:novaFeature}]);
    desenharComSelecao();
    $('novoTexto').value='';
    cancelarModoDesenho();
  }
});

mapa.on('dblclick',ev=>{
  if(modoDesenho==='linha'&&pontosLinha.length>=2){
    L.DomEvent.stop(ev);
    if(tempLayer)tempLayer.remove();
    const coords=pontosLinha.map(p=>[p.lng,p.lat]);
    const novaFeature={
      type:'Feature',
      geometry:{type:'LineString',coordinates:coords},
      properties:{}
    };
    if(!atual.fc.features)atual.fc.features=[];
    atual.fc.features.push(novaFeature);
    historico.push([{tipo:'adicionado',feature:novaFeature}]);
    pontosLinha=[];
    desenharComSelecao();
    cancelarModoDesenho();
  }
});

$('bApagar').onclick=()=>{
  const l=[...sel];
  l.forEach(f=>f.properties.apagada=true);
  historico.push(l);
  sel.clear();
  desenharComSelecao();
  botoes();
};

$('bDesfazer').onclick=()=>{
  const acao=historico.pop();
  if(!acao)return;
  if(acao[0]?.tipo==='adicionado'){
    acao.forEach(item=>{
      const idx=atual.fc.features.indexOf(item.feature);
      if(idx>-1)atual.fc.features.splice(idx,1);
    });
  }else{
    acao.forEach(f=>delete f.properties.apagada);
  }
atual.fc.features=atual.fc.features.filter(f=>!f.properties?.apagada);
  desenharComSelecao();
  botoes();
};

$('bLimpar').onclick=()=>{
  grupo.eachLayer(l=>{
    if(l.feature&&sel.has(l.feature)){
      sel.delete(l.feature);
      l.setStyle({color:l.cor,weight:l.peso});
    }
  });
  botoes();
};

let retangulo=false,inicio=null,caixaSel=null;
$('bRet').onclick=()=>{
  retangulo=!retangulo;
  $('bRet').setAttribute('aria-pressed',retangulo);
  $('mapa').classList.toggle('ret',retangulo);
  for(const h of [mapa.dragging,mapa.touchZoom,mapa.doubleClickZoom])retangulo?h.disable():h.enable();
};

const ponto=ev=>mapa.containerPointToLatLng(L.point(ev.clientX-$('mapa').getBoundingClientRect().left,ev.clientY-$('mapa').getBoundingClientRect().top));
$('mapa').addEventListener('pointerdown',ev=>{
  if(!retangulo||!ev.isPrimary)return;
  ev.preventDefault();
  $('mapa').setPointerCapture(ev.pointerId);
  inicio=ponto(ev);
  caixaSel=L.rectangle([inicio,inicio],{color:'#00e5ff',weight:1,dashArray:'4',interactive:false}).addTo(mapa);
},true);

$('mapa').addEventListener('pointermove',ev=>{if(inicio)caixaSel.setBounds([inicio,ponto(ev)])},true);

$('mapa').addEventListener('pointerup',ev=>{
  if(!inicio)return;
  const b=L.latLngBounds(inicio,ponto(ev));
  inicio=null;
  caixaSel.remove();
  grupo.eachLayer(l=>{
    if(l.feature){
      const bounds=l.getBounds?l.getBounds():l.getLatLng().toBounds(0.0001);
      if(b.intersects(bounds)){
        sel.add(l.feature);
        l.setStyle(SEL);
      }
    }
  });
  botoes();
},true);

$('arq').onchange=carregar;
$('zona').onchange=()=>{if(atual?.formato==='DXF'||atual?.avisos.some(a=>a.includes('projetadas')))carregar()};

$('baixar').onclick=async()=>{
  try{
    const fc=todosFeatures(atual.fc);
    const opcoes={zona:+$('zona').value,nome:nomeBase($('arq'))};
    if($('saida').value==='dxf'){
      if($('gerarCotas').checked)opcoes.gerarCotas=true;
      if($('gerarVertices').checked)opcoes.gerarVertices=true;
      if($('gerarArea').checked)opcoes.gerarArea=true;
    }
    const r=await converter(fc,$('saida').value,opcoes);
    salvar(new Blob([r.dados],{type:r.mime}),r.nome);
  }catch(e){$('info').textContent='Erro: '+e.message}
};
