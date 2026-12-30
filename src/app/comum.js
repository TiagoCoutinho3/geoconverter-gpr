import L from 'leaflet';
import {ZONAS,epsgSirgas} from '../engine/core/crs.js';
import {lerArquivos} from '../engine/readers/index.js';

export const $=id=>document.getElementById(id);

export function preencherZonas(sel,padrao=23){
  sel.innerHTML=ZONAS.map(z=>`<option value="${z}"${z===padrao?' selected':''}>UTM ${z}S (EPSG ${epsgSirgas(z)})</option>`).join('');
}

export async function lerEntrada(input,zona){
  const arquivos=await Promise.all([...input.files].map(async f=>({nome:f.name,buf:new Uint8Array(await f.arrayBuffer())})));
  return lerArquivos(arquivos,{zona});
}

export function mostrarAvisos(div,avisos){
  div.innerHTML='';
  for(const a of avisos){const p=document.createElement('p');p.className='aviso';p.textContent=a;div.append(p)}
}

export const nomeBase=input=>(input.files[0]?.name||'arquivo').replace(/\.[^.]+$/,'');

// Desenha uma FeatureCollection WGS84 no mapa e enquadra.
export function desenharColecao(mapa,grupo,fc,estilo={}){
  grupo.clearLayers();
  const camada=L.geoJSON(fc,{
    style:f=>({color:f.geometry.type.includes('Polygon')?'#ffd400':'#ff5a36',weight:2,fillOpacity:.15,...estilo}),
    pointToLayer:(f,ll)=>L.circleMarker(ll,{radius:3,color:'#fff',weight:1,fillColor:'#193d77',fillOpacity:1}),
    onEachFeature:(f,l)=>{const t=f.properties?.texto??f.properties?.name;if(t)l.bindTooltip(String(t))},
  }).addTo(grupo);
  const b=camada.getBounds();if(b.isValid())mapa.fitBounds(b,{maxZoom:19});
  return camada;
}
