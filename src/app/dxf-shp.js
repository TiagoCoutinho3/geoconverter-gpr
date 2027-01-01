import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import proj4 from 'proj4';
import JSZip from 'jszip';
import './base.css';
import './dxf-shp.css';
import {criarMapa} from './mapa.js';
import {decodificarDxf,lerDxf} from '../engine/readers/dxf.js';
import {area} from '../engine/geometry/polygon.js';
import {analisarPoligonos as analisar} from '../engine/analysis/duplicates.js';
import {shapefile,dbf,prjSirgasUtm} from '../engine/exporters/shp.js';
import {utmSirgas} from '../engine/core/crs.js';
import {comCarregamento} from './loading.js';

const $=id=>document.getElementById(id);
let ents=[],ignorados={},sel=new Set(),historico=[],visiveis=[];
const mapa=criarMapa('mapa','satelite',true);
const grupo=L.featureGroup().addTo(mapa);

const m2=v=>v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' m²';
let modo='pol';
const marcadas=()=>new Set([...document.querySelectorAll('#camadas input:checked')].map(i=>i.value));
function selecao(){
  const m=marcadas(),s=ents.filter(e=>m.has(e.camada)&&!e.apagada);
  const pol=$('poli').checked?s.filter(e=>e.fechada&&area(e.pts)>=(+$('min').value||0)):[];
  const todos=analisar(pol),ativos=todos.filter(e=>e.usar??!e.contorno);
  let k=0;todos.forEach(e=>e.texto=ativos.includes(e)?'Area '+(++k):'Fora');
  return{todos,repetidos:pol.length-todos.length,poligonos:ativos,linhas:s.filter(e=>e.pts.length>1&&!pol.includes(e)),textos:$('txt').checked?s.filter(e=>e.pts.length===1):[]};
}
const utm=()=>utmSirgas(+$('zona').value);
function desenhar(zoom){
  grupo.clearLayers();visiveis=[];
  const s=selecao(),ll=p=>proj4(utm(),'WGS84',p).reverse();
  try{
    $('areas').textContent='';
    const fixo=s.poligonos.length<=150;
    s.todos.forEach(e=>{
      const ativo=s.poligonos.includes(e);
      let forma;
      if(ativo){
        forma=L.polygon(e.pts.map(ll),{color:'#ffd400',weight:2}).addTo(grupo);marcar(e,forma);
        if(modo==='pol')forma.bindTooltip(e.texto+'<br>'+m2(e.area),{permanent:fixo,direction:'center',className:'rot'});
      }
      if(modo!=='pol')return;
      const linha=document.createElement('div'),ck=document.createElement('input'),bt=document.createElement('button'),n=document.createElement('span'),v=document.createElement('span');
      ck.type='checkbox';ck.checked=ativo;ck.onchange=()=>{e.usar=ck.checked;desenhar()};
      n.textContent=ativo?e.texto:(e.contorno?'Fora (contorno de vários)':'Fora');v.textContent=m2(e.area);bt.append(n,v);
      bt.onclick=()=>{const f=L.polygon(e.pts.map(ll));mapa.fitBounds(f.getBounds());if(forma)forma.openTooltip()};
      linha.append(ck,bt);$('areas').append(linha);
    });
    if(modo==='tudo'){
      s.linhas.forEach(e=>marcar(e,L.polyline(e.pts.map(ll),{color:'#ff5a36',weight:2}).addTo(grupo)));
      s.textos.forEach(e=>{const d=document.createElement('span');d.textContent=e.texto;
        marcar(e,L.circleMarker(ll(e.pts[0]),{radius:3,color:'#fff'}).bindTooltip(d).addTo(grupo))});
    }
    if(zoom&&grupo.getLayers().length)mapa.fitBounds(grupo.getBounds());
  }catch(err){$('info').textContent='Coordenadas inválidas. Confira se o desenho está georreferenciado em metros.';return}
  const n=s.poligonos.length+s.linhas.length+s.textos.length;
  const fora=Object.entries(ignorados).map(([k,v])=>`${v} ${k}`).join(', ');
  const local=ents.some(e=>e.pts[0][0]<1e5||e.pts[0][0]>9e5);
  $('info').textContent=`${s.poligonos.length} polígonos, ${s.linhas.length} linhas, ${s.textos.length} textos.`
    +(s.repetidos?` ${s.repetidos} repetidos ignorados.`:'')+(fora?` Não convertidos: ${fora}.`:'')+(local?' Atenção: há coordenadas que não parecem UTM.':'');
  $('baixar').disabled=$('soShp').disabled=!n;
  const vis=new Set(visiveis.map(v=>v[0]));sel.forEach(e=>vis.has(e)||sel.delete(e));
  botoes();
}
// seleção e exclusão de partes do desenho
const SEL={color:'#00e5ff',weight:4};
function marcar(e,c){
  c.cor=c.options.color;c.peso=c.options.weight;visiveis.push([e,c]);
  if(sel.has(e))c.setStyle(SEL);
  c.on('click',ev=>{if(retangulo)return;L.DomEvent.stop(ev);alternar(e,c,!sel.has(e));botoes()});
}
function alternar(e,c,on){
  if(on){sel.add(e);c.setStyle(SEL)}else{sel.delete(e);c.setStyle({color:c.cor,weight:c.peso})}
}
function botoes(){
  $('bApagar').textContent='Apagar selecionados'+(sel.size?` (${sel.size})`:'');
  $('bApagar').disabled=$('bLimpar').disabled=!sel.size;
  $('bDesfazer').disabled=!historico.length;
  $('bRestaurar').disabled=!ents.some(e=>e.apagada);
}
$('bApagar').onclick=()=>{
  const l=[...sel];l.forEach(e=>e.apagada=true);historico.push(l);sel.clear();desenhar();
};
$('bDesfazer').onclick=()=>{(historico.pop()||[]).forEach(e=>e.apagada=false);desenhar()};
$('bRestaurar').onclick=()=>{ents.forEach(e=>e.apagada=false);historico=[];desenhar()};
$('bRot').onclick=()=>{const o=$('mapa').classList.toggle('semrot');$('bRot').setAttribute('aria-pressed',o);$('bRot').textContent=o?'Mostrar áreas':'Ocultar áreas'};
$('bLimpar').onclick=()=>{visiveis.forEach(([e,c])=>alternar(e,c,false));sel.clear();botoes()};
let retangulo=false,inicio=null,caixaSel=null;
$('bRet').onclick=()=>{
  retangulo=!retangulo;$('bRet').setAttribute('aria-pressed',retangulo);$('mapa').classList.toggle('ret',retangulo);
  for(const h of [mapa.dragging,mapa.touchZoom,mapa.doubleClickZoom])retangulo?h.disable():h.enable();
};
const ponto=ev=>mapa.containerPointToLatLng(L.point(ev.clientX-$('mapa').getBoundingClientRect().left,ev.clientY-$('mapa').getBoundingClientRect().top));
$('mapa').addEventListener('pointerdown',ev=>{
  if(!retangulo||!ev.isPrimary)return;
  ev.preventDefault();$('mapa').setPointerCapture(ev.pointerId);
  inicio=ponto(ev);caixaSel=L.rectangle([inicio,inicio],{color:'#00e5ff',weight:1,dashArray:'4',interactive:false}).addTo(mapa);
},true);
$('mapa').addEventListener('pointermove',ev=>{if(inicio)caixaSel.setBounds([inicio,ponto(ev)])},true);
$('mapa').addEventListener('pointerup',ev=>{
  if(!inicio)return;
  const b=L.latLngBounds(inicio,ponto(ev));inicio=null;caixaSel.remove();
  visiveis.forEach(([e,c])=>{if(b.contains(c.getBounds?c.getBounds():c.getLatLng()))alternar(e,c,true)});
  botoes();
},true);
$('arq').onchange=ev=>{
  const f=ev.target.files[0];if(!f)return;
  return comCarregamento($('info'),'Lendo e processando DXF…',async()=>{
    try{
      const buf=await f.arrayBuffer();
      const t=decodificarDxf(buf);
      if(t===null){$('info').textContent='Este não é um DXF em texto. No AutoCAD, salve como DXF (ASCII).';return}
      const lido=lerDxf(t),ocultas=lido.ocultas;ents=lido.entidades;ignorados=lido.ignorados;sel.clear();historico=[];
      $('camadas').textContent='';
      for(const c of [...new Set(ents.map(e=>e.camada))].sort()){
        const l=document.createElement('label'),i=document.createElement('input');
        i.type='checkbox';i.value=c;i.checked=!ocultas.has(c);i.onchange=()=>desenhar();
        l.append(i,' '+c);$('camadas').append(l);
      }
      desenhar(true);
    }catch(e){$('info').textContent='Erro ao ler o DXF: '+e.message}
  });
};
$('poli').onchange=$('txt').onchange=()=>desenhar();
function aba(m){modo=m;$('aPol').setAttribute('aria-pressed',m==='pol');$('aTudo').setAttribute('aria-pressed',m==='tudo');desenhar(true)}
$('aPol').onclick=()=>aba('pol');$('aTudo').onclick=()=>aba('tudo');
$('min').onchange=()=>desenhar();
$('zona').onchange=()=>desenhar(true);

function salvar(blob,nome){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nome;a.click();
}
$('soShp').onclick=()=>comCarregamento($('soShp'),'Gerando SHP…',()=>{
  try{
    const [nome,tipo]=$('qual').value.split(','),lista=selecao()[nome];
    if(!lista.length){$('info').textContent='Não há '+nome+' na seleção atual. Escolha outro conteúdo.';return}
    salvar(new Blob([shapefile(lista,+tipo).shp]),nome+'.shp');
    $('info').textContent=`${nome}.shp gerado.`;
  }catch(e){$('info').textContent='Erro ao gerar o SHP: '+e.message}
});
$('baixar').onclick=()=>comCarregamento($('baixar'),'Gerando shapefile ZIP…',async()=>{
  try{
    const z=new JSZip(),s=selecao(),prj=prjSirgasUtm(+$('zona').value);
    for(const [nome,tipo] of [['poligonos',5],['linhas',3],['textos',1]]){
      if(!s[nome].length)continue;
      const {shp,shx}=shapefile(s[nome],tipo);
      z.file(nome+'.shp',shp);z.file(nome+'.shx',shx);z.file(nome+'.dbf',dbf(s[nome]));z.file(nome+'.prj',prj);z.file(nome+'.cpg','UTF-8');
    }
    salvar(await z.generateAsync({type:'blob'}),'shapefile.zip');
    $('info').textContent='shapefile.zip gerado.';
  }catch(e){$('info').textContent='Erro ao gerar o ZIP: '+e.message}
});
