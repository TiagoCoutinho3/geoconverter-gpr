import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './base.css';
import './topografia.css';
import {criarMapa,salvar} from './mapa.js';
import {$,preencherZonas,lerEntrada,mostrarAvisos,nomeBase} from './comum.js';
import {comCarregamento} from './loading.js';
import {geoParaUtm,utmParaGeo} from '../engine/core/crs.js';
import {areaAnel,subdividirPoligonoGeo} from '../engine/topografia/geometry.js';
import {colecao,mapearColecao} from '../engine/core/feature.js';
import {dxf} from '../engine/exporters/dxf.js';
import {kml} from '../engine/exporters/kml.js';

const mapa=criarMapa('mapa','satelite',true);
const grupo=L.featureGroup().addTo(mapa);
preencherZonas($('zona'));
let polygon=null,desenhando=false,vertices=[],parcelaInfo=[],temp=null;
const num=(v,d=2)=>v==null||!Number.isFinite(v)?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});

function ring(fc){
  for(const f of fc.features||[]){
    if(f.geometry?.type==='Polygon')return f.geometry.coordinates[0];
    if(f.geometry?.type==='MultiPolygon')return f.geometry.coordinates[0][0];
  }
  return null;
}

function fecharVertices(){
  if(vertices.length<3)return;
  polygon={type:'Polygon',coordinates:[[...vertices.map(p=>[p.lng,p.lat]),[vertices[0].lng,vertices[0].lat]]]};
  desenhar();
  $('bDividir').disabled=false;
  $('info').textContent=`Polígono desenhado com ${vertices.length} vértices. Configure a divisão.`;
  cancelarDesenho();
}

function cancelarDesenho(){
  desenhando=false;
  vertices=[];
  if(temp){temp.remove();temp=null}
  $('bDesenhar').setAttribute('aria-pressed','false');
  mapa.doubleClickZoom.enable();
}

function desenhar(){
  grupo.clearLayers();
  if(!polygon)return;
  const camada=L.geoJSON(polygon,{style:{color:'#ffd400',weight:3,fillColor:'#ffd400',fillOpacity:.12}}).addTo(grupo);
  const bounds=camada.getBounds();
  if(bounds.isValid())mapa.fitBounds(bounds.pad(.15),{maxZoom:18});
}

$('bDesenhar').onclick=()=>{
  desenhando=!desenhando;
  vertices=[];
  if(temp){temp.remove();temp=null}
  $('bDesenhar').setAttribute('aria-pressed',String(desenhando));
  $('info').textContent=desenhando?'Clique nos vértices e dê dois cliques no último vértice para fechar.':'Desenho cancelado.';
  if(desenhando)mapa.doubleClickZoom.disable();
  else mapa.doubleClickZoom.enable();
};
mapa.on('click',e=>{
  if(!desenhando)return;
  vertices.push(e.latlng);
  if(temp)temp.remove();
  temp=L.polyline([...vertices,{...vertices[0]}],{color:'#00e5ff',weight:2,dashArray:'6 4'}).addTo(mapa);
});
mapa.on('dblclick',e=>{
  if(!desenhando)return;
  L.DomEvent.stop(e);
  fecharVertices();
});

$('arq').onchange=ev=>{
  if(!ev.target.files.length)return;
  return comCarregamento($('info'),'Lendo polígono…',async()=>{
    try{
      const r=await lerEntrada($('arq'),+$('zona').value);
      const a=ring(r.fc);
      if(!a)throw new Error('Nenhum polígono fechado encontrado no arquivo.');
      polygon={type:'Polygon',coordinates:[a]};
      mostrarAvisos($('avisos'),r.avisos);
      desenhar();
      $('bDividir').disabled=false;
      $('info').textContent=`Polígono carregado (${r.formato}). Configure a divisão.`;
    }catch(e){$('info').textContent='Erro: '+e.message}
  });
};

$('modo').onchange=()=>{
  const modo=$('modo').value;
  $('valorLabel').lastChild.textContent=modo==='area'?'Área por lote (m²)':modo==='count'?'Número de lotes iguais':'Percentual por lote (%)';
  $('valor').value=modo==='area'?'1000':modo==='count'?'4':'25';
};

function calcularAreaUTM(poligono,zona){
  const paraUtm=geoParaUtm(zona);
  return areaAnel(poligono.coordinates[0].map(p=>paraUtm(p)));
}

$('bDividir').onclick=()=>comCarregamento($('bDividir'),'Dividindo terreno…',async()=>{
  if(!polygon)return;
  try{
    const zona=+$('zona').value;
    const modo=$('modo').value;
    const valor=+$('valor').value;
    const azimute=+$('azimute').value;
    if(!Number.isFinite(valor)||valor<=0)throw new Error('Informe um valor válido para a divisão.');
    const parcelas=subdividirPoligonoGeo(polygon,zona,{modo,valor,azimute});
    parcelaInfo=parcelas.map((p,i)=>({lote:i+1,poligono:p,area:calcularAreaUTM(p,zona)}));
    grupo.clearLayers();
    const fc=colecao(parcelas.map((p,i)=>({type:'Feature',properties:{lote:i+1,area_m2:+parcelaInfo[i].area.toFixed(2),area_ha:+(parcelaInfo[i].area/10000).toFixed(6)},geometry:p})));
    L.geoJSON(fc,{style:(f,index)=>({color:['#00e5ff','#ffd400','#ff5a36','#7ed957','#9b59b6'][f.properties.lote%5],weight:3,fillOpacity:.18}),onEachFeature:(f,l)=>l.bindTooltip(`Lote ${f.properties.lote}<br>${num(f.properties.area_m2)} m² · ${num(f.properties.area_ha,4)} ha`)}).addTo(grupo);
    const bounds=L.geoJSON(polygon).getBounds();
    if(bounds.isValid())mapa.fitBounds(bounds.pad(.12),{maxZoom:18});
    const total=parcelaInfo.reduce((t,p)=>t+p.area,0);
    $('resultado').innerHTML=`<section><h2>Parcelas geradas (${parcelaInfo.length})</h2>
      <div class="indicadores"><div><b>${num(total)}</b><span>m² totais</span></div><div><b>${num(total/10000,4)}</b><span>ha totais</span></div></div>
      <div class="tabela"><table><thead><tr><th>Lote</th><th>Área (m²)</th><th>Área (ha)</th></tr></thead><tbody>
      ${parcelaInfo.map(p=>`<tr><td>${p.lote}</td><td class="n">${num(p.area)}</td><td class="n">${num(p.area/10000,4)}</td></tr>`).join('')}
      </tbody></table></div><div class="acoes">
      <button id="baixarGeoJson">Baixar GeoJSON</button><button id="baixarKml">Baixar KML</button><button id="baixarDxf">Baixar DXF</button><button id="baixarCsv">Baixar áreas CSV</button>
      </div></section>`;
    const exportFc=fc;
    $('baixarGeoJson').onclick=()=>salvar(new Blob([JSON.stringify(exportFc)],{type:'application/geo+json'}),'parcelas.geojson');
    $('baixarKml').onclick=()=>salvar(new Blob([kml(exportFc,'Parcelas do terreno')],{type:'application/vnd.google-earth.kml+xml'}),'parcelas.kml');
    $('baixarDxf').onclick=()=>comCarregamento($('baixarDxf'),'Gerando DXF…',()=>{
      const fcUtm=mapearColecao(exportFc,geoParaUtm(zona));
      salvar(new Blob([dxf(fcUtm,{gerarArea:true,gerarVertices:true})],{type:'application/dxf'}),'parcelas.dxf');
    });
    $('baixarCsv').onclick=()=>comCarregamento($('baixarCsv'),'Gerando CSV…',()=>{
      const linhas=['lote;area_m2;area_ha',...parcelaInfo.map(p=>`${p.lote};${p.area.toFixed(2).replace('.',',')};${(p.area/10000).toFixed(6).replace('.',',')}`)];
      salvar(new Blob(['\ufeff'+linhas.join('\r\n')],{type:'text/csv'}),'parcelas.csv');
    });
    $('info').textContent=`Pronto: ${parcelas.length} parcelas geradas.`;
  }catch(e){$('info').textContent='Erro: '+e.message}
});
