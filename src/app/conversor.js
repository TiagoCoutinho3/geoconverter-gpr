import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './base.css';
import {criarMapa,salvar} from './mapa.js';
import {$,preencherZonas,lerEntrada,mostrarAvisos,nomeBase,desenharColecao} from './comum.js';
import {converter,FORMATOS_SAIDA} from '../engine/converters/index.js';
import {feicoesSimples,primeiraCoord} from '../engine/core/feature.js';
import {zonaDaLongitude,ZONAS} from '../engine/core/crs.js';

const mapa=criarMapa('mapa'),grupo=L.layerGroup().addTo(mapa);
let atual=null;
preencherZonas($('zona'));
$('saida').innerHTML=Object.entries(FORMATOS_SAIDA).map(([k,f])=>`<option value="${k}">${f.rotulo}</option>`).join('');

async function carregar(){
  atual=null;$('baixar').disabled=true;mostrarAvisos($('avisos'),[]);
  if(!$('arq').files.length)return;
  $('info').textContent='Lendo…';
  try{
    const r=await lerEntrada($('arq'),+$('zona').value);
    if(r.formato!=='DXF'&&!r.avisos.some(a=>a.includes('projetadas'))){
      const c=primeiraCoord(r.fc),z=c&&zonaDaLongitude(c[0]);
      if(ZONAS.includes(z))$('zona').value=z;
    }
    const n={Point:0,LineString:0,Polygon:0};
    for(const f of feicoesSimples(r.fc))n[f.geometry.type]++;
    $('info').textContent=`${r.formato}: ${n.Polygon} polígonos, ${n.LineString} linhas, ${n.Point} pontos/textos.`;
    mostrarAvisos($('avisos'),r.avisos);
    desenharColecao(mapa,grupo,r.fc);
    atual=r;$('baixar').disabled=!r.fc.features.length;
  }catch(e){$('info').textContent='Erro: '+e.message;grupo.clearLayers()}
}
$('arq').onchange=carregar;
$('zona').onchange=()=>{if(atual?.formato==='DXF'||atual?.avisos.some(a=>a.includes('projetadas')))carregar()};
$('baixar').onclick=async()=>{
  try{
    const r=await converter(atual.fc,$('saida').value,{zona:+$('zona').value,nome:nomeBase($('arq'))});
    salvar(new Blob([r.dados],{type:r.mime}),r.nome);
  }catch(e){$('info').textContent='Erro: '+e.message}
};
