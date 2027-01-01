import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './base.css';
import './topografia.css';
import {criarMapa,salvar} from './mapa.js';
import {$,preencherZonas,lerEntrada,mostrarAvisos} from './comum.js';
import {comCarregamento} from './loading.js';
import {geoParaUtm,utmParaGeo} from '../engine/core/crs.js';
import {areaAnel} from '../engine/topografia/geometry.js';
import {calcularPlanoVoo,PRESETS_DRONE,gerarRotaVarreduraUTM} from '../engine/topografia/flight.js';
import {kml} from '../engine/exporters/kml.js';

const mapa=criarMapa('mapa','satelite',true);
const grupo=L.featureGroup().addTo(mapa);
preencherZonas($('zona'));
let polygon=null,desenhando=false,vertices=[],temp=null,resultado=null,rota=null;
const num=(v,d=2)=>v==null||!Number.isFinite(v)?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});

function ring(fc){
  for(const f of fc.features||[]){
    if(f.geometry?.type==='Polygon')return f.geometry.coordinates[0];
    if(f.geometry?.type==='MultiPolygon')return f.geometry.coordinates[0][0];
  }
  return null;
}
function desenhar(){
  grupo.clearLayers();
  if(!polygon)return;
  const camada=L.geoJSON(polygon,{style:{color:'#ffd400',weight:3,fillOpacity:.12}}).addTo(grupo);
  const b=camada.getBounds();
  if(b.isValid())mapa.fitBounds(b.pad(.15),{maxZoom:18});
}
function finalizarDesenho(){
  if(vertices.length<3)return;
  polygon={type:'Polygon',coordinates:[[...vertices.map(p=>[p.lng,p.lat]),[vertices[0].lng,vertices[0].lat]]]};
  desenhar();
  cancelarDesenho();
  $('bCalcular').disabled=false;
  $('info').textContent=`Área desenhada com ${vertices.length} vértices.`;
}
function cancelarDesenho(){
  desenhando=false;vertices=[];
  if(temp){temp.remove();temp=null}
  $('bDesenhar').setAttribute('aria-pressed','false');
  mapa.doubleClickZoom.enable();
}
$('bDesenhar').onclick=()=>{
  desenhando=!desenhando;vertices=[];
  if(temp){temp.remove();temp=null}
  $('bDesenhar').setAttribute('aria-pressed',String(desenhando));
  if(desenhando){mapa.doubleClickZoom.disable();$('info').textContent='Clique nos vértices e use dois cliques para fechar a área.'}
  else cancelarDesenho();
};
mapa.on('click',e=>{
  if(!desenhando)return;
  vertices.push(e.latlng);
  if(temp)temp.remove();
  temp=L.polyline([...vertices,{...vertices[0]}],{color:'#00e5ff',weight:2,dashArray:'6 4'}).addTo(mapa);
});
mapa.on('dblclick',e=>{
  if(!desenhando)return;
  L.DomEvent.stop(e);finalizarDesenho();
});
$('arq').onchange=ev=>{
  if(!ev.target.files.length)return;
  return comCarregamento($('info'),'Lendo área de interesse…',async()=>{
    try{
      const r=await lerEntrada($('arq'),+$('zona').value);
      const a=ring(r.fc);
      if(!a)throw new Error('Nenhum polígono fechado encontrado no arquivo.');
      polygon={type:'Polygon',coordinates:[a]};
      mostrarAvisos($('avisos'),r.avisos);
      desenhar();$('bCalcular').disabled=false;
      $('info').textContent=`Área carregada (${r.formato}).`;
    }catch(e){$('info').textContent='Erro: '+e.message}
  });
};
$('drone').onchange=()=>{
  $('custom').hidden=$('drone').value!=='custom';
  if($('drone').value==='custom')return;
  const p=PRESETS_DRONE[$('drone').value];
  $('larguraSensor').value=p.larguraSensorMm;
  $('alturaSensor').value=p.alturaSensorMm;
  $('larguraImagem').value=p.larguraImagemPx;
  $('alturaImagem').value=p.alturaImagemPx;
  $('focal').value=p.focalMm;
};
$('bCalcular').onclick=()=>comCarregamento($('bCalcular'),'Calculando plano de voo…',()=>{
  try{
    if(!polygon)throw new Error('Selecione uma área.');
    const zona=+$('zona').value,paraUtm=geoParaUtm(zona),paraGeo=utmParaGeo(zona);
    const uRing=polygon.coordinates[0].map(p=>paraUtm(p));
    const area=areaAnel(uRing);
    let preset=$('drone').value==='custom'?null:PRESETS_DRONE[$('drone').value];
    const dados={
      larguraSensorMm:preset?.larguraSensorMm||+$('larguraSensor').value,
      alturaSensorMm:preset?.alturaSensorMm||+$('alturaSensor').value,
      larguraImagemPx:preset?.larguraImagemPx||+$('larguraImagem').value,
      alturaImagemPx:preset?.alturaImagemPx||+$('alturaImagem').value,
      focalMm:preset?.focalMm||+$('focal').value,
      altitudeM:+$('altitude').value,
      frontalPct:+$('frontal').value,
      lateralPct:+$('lateral').value,
      areaM2:area,
      velocidadeMs:preset?.velocidadeMs||8,
    };
    resultado=calcularPlanoVoo(dados);
    rota=gerarRotaVarreduraUTM(uRing,resultado.espacamentoLinhas).map(p=>paraGeo(p));
    const rotaGeo={type:'LineString',coordinates:rota};
    L.geoJSON(rotaGeo,{style:{color:'#00e5ff',weight:3,dashArray:'8 5'}}).addTo(grupo);
    $('resultado').innerHTML=`<section><h2>Plano calculado</h2>
      <div class="indicadores">
        <div><b>${num(area)} m²</b><span>${num(area/10000,4)} ha</span></div>
        <div><b>${num(resultado.gsdCm,2)} cm/px</b><span>GSD aproximado</span></div>
        <div><b>${num(resultado.espacamentoLinhas)} m</b><span>espaçamento entre linhas</span></div>
        <div><b>${num(resultado.espacamentoFotos)} m</b><span>espaçamento entre fotos</span></div>
        <div><b>${num(resultado.fotos)}</b><span>fotos estimadas</span></div>
        <div><b>${num(resultado.tempoMin,1)} min</b><span>tempo estimado de voo</span></div>
      </div>
      <p class="aviso">Estimativa de planejamento. Inclua decolagem, pouso, bateria, perímetro de segurança e tolerância operacional no plano final.</p>
      <div class="acoes"><button id="baixarKml">Baixar rota KML</button><button id="baixarCsv">Baixar waypoints CSV</button></div>
    </section>`;
    $('baixarKml').onclick=()=>comCarregamento($('baixarKml'),'Gerando KML…',()=>{
      const fc={type:'FeatureCollection',features:[
        {type:'Feature',properties:{nome:'Área de interesse'},geometry:polygon},
        {type:'Feature',properties:{nome:'Rota de varredura'},geometry:rotaGeo},
      ]};
      salvar(new Blob([kml(fc,'Plano de voo')],{type:'application/vnd.google-earth.kml+xml'}),'plano-voo.kml');
    });
    $('baixarCsv').onclick=()=>comCarregamento($('baixarCsv'),'Gerando CSV…',()=>{
      const linhas=['indice;latitude;longitude;altitude_m',...rota.map((p,i)=>`${i+1};${p[1].toFixed(8).replace('.',',')};${p[0].toFixed(8).replace('.',',')};${Number($('altitude').value).toFixed(1).replace('.',',')}`)];
      salvar(new Blob(['\ufeff'+linhas.join('\r\n')],{type:'text/csv'}),'waypoints.csv');
    });
    $('info').textContent=`Plano pronto: ${num(resultado.fotos)} fotos, GSD ${num(resultado.gsdCm,2)} cm/px.`;
  }catch(e){$('info').textContent='Erro: '+e.message}
});
