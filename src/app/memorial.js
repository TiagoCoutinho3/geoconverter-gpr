import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './base.css';
import './memorial.css';
import {criarMapa,salvar} from './mapa.js';
import {$,preencherZonas,lerEntrada,mostrarAvisos,nomeBase} from './comum.js';
import {mapearColecao,primeiraCoord} from '../engine/core/feature.js';
import {geoParaUtm,utmParaGeo,zonaDaLongitude,ZONAS} from '../engine/core/crs.js';
import {identificarLotes,textosLivres} from '../engine/identification/lot.js';
import {memorial,textoMemorial,prepararDados,gms,num} from '../engine/reports/memorial.js';
import {docxMemorial} from '../engine/exporters/memorial-docx.js';
import {comCarregamento} from './loading.js';

const mapa=criarMapa('mapa','satelite',true),grupo=L.layerGroup().addTo(mapa),marcas=L.layerGroup().addTo(mapa);
const BASE={color:'#ffd400',weight:2,fillOpacity:.1},SEL={color:'#00e5ff',weight:4,fillOpacity:.25};
let fcGeo=null,lotes=[],ruas=[],formas=[],zonaLida=null;
preencherZonas($('zona'));
const zona=()=>+$('zona').value;
const esc=s=>String(s).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));

async function carregar(){
  fcGeo=null;mostrarAvisos($('avisos'),[]);
  if(!$('arq').files.length)return;
  return comCarregamento($('info'),'Lendo e processando arquivo…',async()=>{
    try{
      const r=await lerEntrada($('arq'),zona());
      if(r.formato!=='DXF'&&!r.avisos.some(a=>a.includes('projetadas'))){
        const c=primeiraCoord(r.fc),z=c&&zonaDaLongitude(c[0]);
        if(ZONAS.includes(z))$('zona').value=z;
      }
      fcGeo=r.fc;zonaLida=r.formato==='DXF'||r.avisos.some(a=>a.includes('projetadas'));
      mostrarAvisos($('avisos'),r.avisos);
      analisar();
    }catch(e){$('info').textContent='Erro: '+e.message;limpar()}
  });
}

function limpar(){lotes=[];grupo.clearLayers();marcas.clearLayers();$('lote').innerHTML='';$('memorial').innerHTML='';['lote','bDocx','bTodos','bCsv'].forEach(id=>$(id).disabled=true)}

function analisar(){
  limpar();if(!fcGeo)return;
  const {poligonos,textos}=prepararDados(mapearColecao(fcGeo,geoParaUtm(zona())));
  lotes=identificarLotes(poligonos,textos,{areaMinima:+$('min').value||0});
  ruas=textosLivres(lotes,textos);
  const ll=utmParaGeo(zona()),paraLL=p=>{const g=ll(p);return[g[1],g[0]]};
  formas=lotes.map((l,i)=>L.polygon(l.pts.map(paraLL),BASE).bindTooltip(esc(l.nome)).on('click',()=>{$('lote').value=i;mostrar()}).addTo(grupo));
  if(!lotes.length){$('info').textContent='Nenhum polígono fechado encontrado.';return}
  mapa.fitBounds(L.featureGroup(formas).getBounds(),{maxZoom:19});
  const nomes=lotes.filter(l=>!l.nome.startsWith('Polígono ')).length;
  $('info').textContent=`${lotes.length} lotes (${nomes} com nome), ${ruas.length} textos candidatos a logradouro. Toque num lote no mapa ou escolha na lista.`;
  $('lote').innerHTML=lotes.map((l,i)=>`<option value="${i}">${esc(l.nome)} · ${num(l.area,2)} m²</option>`).join('');
  ['lote','bDocx','bTodos','bCsv'].forEach(id=>$(id).disabled=false);
  mostrar();
}

const memo=l=>memorial(l,{lotes,ruas});

function mostrar(){
  const i=+$('lote').value,l=lotes[i],m=memo(l),ll=utmParaGeo(zona());
  formas.forEach((f,k)=>f.setStyle(k===i?SEL:BASE));
  marcas.clearLayers();
  m.vertices.forEach(v=>{const g=ll([v.e,v.n]);L.marker([g[1],g[0]],{icon:L.divIcon({className:'vertice',html:v.nome,iconSize:null})}).addTo(marcas)});
  const [titulo,resumo,descricao,rodape]=textoMemorial(m,zona());
  $('memorial').innerHTML=`<section><h2>${esc(titulo)}</h2><p><b>${esc(resumo)}</b></p>
  <div class="tabela"><table><thead><tr><th>De</th><th>Para</th><th>N (m)</th><th>E (m)</th><th>Azimute</th><th>Distância (m)</th><th>Confrontante</th></tr></thead><tbody>
  ${m.lados.map(s=>{const v=m.vertices[s.de];return`<tr><td>${v.nome}</td><td>${m.vertices[s.para].nome}</td><td>${num(v.n,3)}</td><td>${num(v.e,3)}</td><td>${gms(s.azimute)}</td><td>${num(s.distancia,2)}</td><td class="${s.confrontante.tipo}">${esc(s.confrontante.nome)}</td></tr>`}).join('')}
  </tbody></table></div>
  <p>${esc(descricao)}</p><p><small>${esc(rodape)}</small></p>
  <p class="aviso">Rascunho gerado automaticamente. Confira os vértices, os confrontantes e os nomes antes de usar.</p></section>`;
}

const arquivo=s=>s.normalize('NFD').replace(/[^\w-]+/g,'_').slice(0,60);
$('arq').onchange=carregar;
$('zona').onchange=()=>zonaLida?carregar():comCarregamento($('info'),'Recalculando memorial…',async()=>analisar());
$('min').onchange=()=>comCarregamento($('info'),'Recalculando lotes e memoriais…',async()=>analisar());
$('lote').onchange=mostrar;
$('bDocx').onclick=()=>comCarregamento($('bDocx'),'Gerando memorial DOCX…',async()=>{
  try{const l=lotes[+$('lote').value];salvar(await docxMemorial([memo(l)],zona()),`memorial_${arquivo(l.nome)}.docx`);$('info').textContent='Memorial DOCX gerado.'}
  catch(e){$('info').textContent='Erro ao gerar o memorial: '+e.message}
});
$('bTodos').onclick=()=>comCarregamento($('bTodos'),'Gerando memoriais DOCX…',async()=>{
  try{salvar(await docxMemorial(lotes.map(memo),zona()),`memoriais_${arquivo(nomeBase($('arq')))}.docx`);$('info').textContent='Memoriais DOCX gerados.'}
  catch(e){$('info').textContent='Erro ao gerar os memoriais: '+e.message}
});
$('bCsv').onclick=()=>comCarregamento($('bCsv'),'Gerando CSV…',()=>{
  try{
    const linhas=['lote;vertice;n;e;azimute;distancia_m;confrontante'];
    for(const l of lotes){const m=memo(l);m.lados.forEach(s=>{const v=m.vertices[s.de];linhas.push([l.nome,v.nome,num(v.n,3),num(v.e,3),gms(s.azimute),num(s.distancia,2),s.confrontante.nome].map(x=>`"${String(x).replace(/"/g,'""')}"`).join(';'))})}
    salvar(new Blob(['\ufeff'+linhas.join('\r\n')],{type:'text/csv'}),`vertices_${arquivo(nomeBase($('arq')))}.csv`);
    $('info').textContent='Arquivo CSV de vértices gerado.';
  }catch(e){$('info').textContent='Erro ao gerar o CSV: '+e.message}
});
