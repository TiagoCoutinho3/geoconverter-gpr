import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './base.css';
import './localizacao.css';
import {criarMapa,salvar} from './mapa.js';
import {$,preencherZonas,lerEntrada,mostrarAvisos,nomeBase} from './comum.js';
import {areaDeEstudo,analisar,localizacao,multi} from '../engine/territorio/analise.js';
import {setoresNaCaixa,FONTE_SETORES} from './ibge.js';
import {obterContextoSocioeconomico} from './sidra.js';
import {obterCustoM2UF} from './sinapi.js';

const mapa=criarMapa('mapa','satelite',true),gSetores=L.layerGroup().addTo(mapa),gTerreno=L.layerGroup().addTo(mapa);
preencherZonas($('zona'));
let estudo=null,nome='ponto',resultado=null;
const esc=s=>String(s??'').replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
const num=(v,d=0)=>v==null||!Number.isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const reais=v=>v==null?'—':'R$ '+num(v,0);
const FAIXAS=[[0,'#d73027','até R$ 1.500'],[1500,'#fc8d59','R$ 1.500 a 3.000'],[3000,'#fee08b','R$ 3.000 a 5.000'],[5000,'#91cf60','R$ 5.000 a 10.000'],[10000,'#1a9850','acima de R$ 10.000']];
const corRenda=r=>r==null?'#999':[...FAIXAS].reverse().find(([m])=>r>=m)[1];

async function carregar(){
  if(!$('arq').files.length)return;
  $('info').textContent='Lendo…';mostrarAvisos($('avisos'),[]);
  try{
    const r=await lerEntrada($('arq'),+$('zona').value);
    estudo=areaDeEstudo(r.fc);nome=nomeBase($('arq'));
    mostrarAvisos($('avisos'),r.avisos);
    if(!estudo)throw new Error('o arquivo não tem geometrias');
    desenharEstudo();
    $('info').textContent=estudo.poligono?'Terreno carregado. Toque em Analisar.':'O arquivo não tem polígono fechado: será analisado o ponto central. Toque em Analisar.';
    $('bAnalisar').disabled=false;
  }catch(e){$('info').textContent='Erro: '+e.message}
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
  estudo={poligono:null,ponto:[e.latlng.lng,e.latlng.lat]};nome=`ponto_${e.latlng.lat.toFixed(5)}_${e.latlng.lng.toFixed(5)}`;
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
  if(!estudo)return;
  const raio=+$('raio').value;
  $('bAnalisar').disabled=true;$('info').textContent='Consultando a malha de setores do IBGE… (pode levar alguns segundos)';
  try{
    const t0=performance.now();
    const setores=await setoresNaCaixa(caixa(raio));
    if(!setores.length)throw new Error('nenhum setor censitário encontrado aqui. O local fica no Brasil?');
    resultado=analisar(estudo,setores,{raio});
    
    // Obter código do município e UF do primeiro setor
    const codigoMunicipio=setores[0]?.props?.CD_MUN;
    const codigoUF=setores[0]?.props?.CD_UF;
    let contextoSocioeconomico=null;
    let custoConstrucao=null;
    
    if(codigoMunicipio){
      $('info').textContent='Consultando dados socioeconômicos do município…';
      try{
        contextoSocioeconomico=await obterContextoSocioeconomico(codigoMunicipio);
      }catch(e){
        console.warn('Erro ao obter contexto socioeconômico:',e);
      }
    }
    
    if(codigoUF){
      $('info').textContent='Consultando custos de construção (SINAPI)…';
      try{
        custoConstrucao=await obterCustoM2UF(codigoUF);
      }catch(e){
        console.warn('Erro ao obter custo de construção:',e);
      }
    }
    
    mostrar(resultado,contextoSocioeconomico,custoConstrucao);
    $('info').textContent=`Pronto: ${setores.length} setores consultados em ${num((performance.now()-t0)/1000,1)} s.`;
  }catch(e){$('info').textContent='Erro: '+e.message}
  $('bAnalisar').disabled=false;
}

function mostrar(r,contextoSocioeconomico=null,custoConstrucao=null){
  gSetores.clearLayers();
  const noTerreno=new Set(r.setores.map(s=>s.props.CD_SETOR));
  for(const s of r.entorno.setores){
    const p=s.props,rr=p.renda?.[2];
    L.geoJSON({type:'MultiPolygon',coordinates:multi(s.geometry??{})},{style:{color:noTerreno.has(p.CD_SETOR)?'#00e5ff':'#ffffff',weight:noTerreno.has(p.CD_SETOR)?3:1,fillColor:corRenda(rr),fillOpacity:.45}})
      .bindTooltip(`Setor ${esc(p.CD_SETOR)}<br>${esc(p.NM_BAIRRO||p.NM_DIST)} · ${esc(p.SITUACAO)}<br>${num(p.v0001)} pessoas · ${num(p.v0002)} domicílios<br>Renda média: ${reais(rr)}`).addTo(gSetores);
  }
  const [lon,lat]=r.terreno.centro;
  const circ=L.circle([lat,lon],{radius:r.entorno.raio,color:'#193d77',weight:2,dashArray:'6 4',fill:false}).addTo(gSetores);
  gTerreno.eachLayer(l=>l.bringToFront?.());
  mapa.fitBounds(circ.getBounds(),{maxZoom:17,animate:false});

  const loc=localizacao(r.setores),e=r.entorno;
  const linhaLoc=l=>l.valores.length?l.valores.map(v=>`${esc(v.nome)}${l.valores.length>1?` (${num(v.pct,1)}%)`:''}`).join('; '):'—';
  
  // Seção de contexto socioeconômico
  let secaoSocioeconomica='';
  if(contextoSocioeconomico){
    const ind=contextoSocioeconomico.indicadores;
    const dom=contextoSocioeconomico.DOMICILIOS_OCUPADOS?.valor;
    const vag=contextoSocioeconomico.DOMICILIOS_VAGOS?.valor;
    const ocas=contextoSocioeconomico.DOMICILIOS_OCASIONAL?.valor;
    const rend=contextoSocioeconomico.RENDIMENTO_MEDIO?.valor;
    const alf=contextoSocioeconomico.ALFABETIZACAO?.valor;
    
    secaoSocioeconomica=`
    <section><h2>Contexto Socioeconômico do Município</h2>
    <div class="indicadores">
      <div><b>${num(ind?.totalDomicilios,0)}</b><span>total de domicílios (município)</span></div>
      <div><b>${num(dom,0)}</b><span>domicílios ocupados</span></div>
      <div><b>${num(vag,0)}</b><span>domicílios vagos</span></div>
      <div><b>${num(ocas,0)}</b><span>domicílios de uso ocasional</span></div>
      <div><b>${ind?.taxaVacanciaMunicipal!=null?num(ind.taxaVacanciaMunicipal,1)+'%':'—'}</b><span>taxa de vacância municipal</span></div>
      <div><b>${reais(rend)}</b><span>rendimento médio mensal (município)</span></div>
      <div><b>${alf!=null?num(alf,1)+'%':'—'}</b><span>taxa de alfabetização</span></div>
    </div>
    <p class="aviso">Dados agregados do município via API SIDRA do IBGE (Censo 2022). Valores municipais podem diferir das estimativas por setor no raio.</p>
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
  
  $('resultado').innerHTML=`
  <section><h2>Ficha de localização</h2><div class="tabela"><table><tbody>
    ${loc.map(l=>`<tr><th>${l.rotulo}</th><td>${linhaLoc(l)}</td></tr>`).join('')}
    <tr><th>Código do município</th><td>${esc([...new Set(r.setores.map(s=>s.props.CD_MUN))].join('; '))}</td></tr>
    <tr><th>Área do terreno</th><td>${r.terreno.area?num(r.terreno.area,2)+' m² · perímetro '+num(r.terreno.perimetro,2)+' m':'— (ponto)'}</td></tr>
    <tr><th>Coordenada central</th><td>${num(lat,6)}, ${num(lon,6)} (SIRGAS 2000)</td></tr>
  </tbody></table></div>
  <h2 style="margin-top:12px">Setores censitários no terreno</h2><div class="tabela"><table><thead><tr><th>Setor</th><th>Situação</th><th>Bairro / distrito</th><th>% do terreno</th><th>Pessoas</th><th>Domicílios</th><th>Renda média</th></tr></thead><tbody>
    ${r.setores.map(s=>{const p=s.props;return`<tr><td>${esc(p.CD_SETOR)}</td><td>${esc(p.SITUACAO)}</td><td>${esc(p.NM_BAIRRO||p.NM_DIST)}</td><td class="n">${num(s.pct,1)}%</td><td class="n">${num(p.v0001)}</td><td class="n">${num(p.v0002)}</td><td class="n">${reais(p.renda?.[2])}</td></tr>`}).join('')}
  </tbody></table></div></section>
  <section><h2>Entorno: raio de ${num(e.raio/1000,1)} km</h2>
  <div class="indicadores">
    <div><b>${num(e.populacao)}</b><span>pessoas (estimativa)</span></div>
    <div><b>${num(e.domicilios)}</b><span>domicílios (estimativa)</span></div>
    <div><b>${num(e.domiciliosOcupados)}</b><span>domicílios particulares ocupados</span></div>
    <div><b>${num(e.densidade)}</b><span>habitantes por km²</span></div>
    <div><b>${reais(e.rendaMedia)}</b><span>renda média mensal do responsável pelo domicílio</span></div>
    <div><b>${num(e.setores.length)}</b><span>setores censitários no raio</span></div>
  </div>
  <h3 style="margin-top:16px">Viabilidade Imobiliária</h3>
  <div class="indicadores">
    <div><b>${e.taxaVacancia!=null?num(e.taxaVacancia,1)+'%':'—'}</b><span>taxa de vacância (vagos + uso ocasional)</span></div>
    <div><b>${e.mediaMoradores!=null?num(e.mediaMoradores,2):'—'}</b><span>média de moradores por domicílio ocupado</span></div>
    <div><b>${e.proporcaoPermanentes!=null?num(e.proporcaoPermanentes,1)+'%':'—'}</b><span>domicílios particulares permanentes</span></div>
    <div><b>${e.proporcaoImprovisados!=null?num(e.proporcaoImprovisados,1)+'%':'—'}</b><span>domicílios particulares improvisados</span></div>
    <div><b>${e.domiciliosVagos!=null?num(e.domiciliosVagos):'—'}</b><span>domicílios vagos</span></div>
    <div><b>${e.domiciliosOcasional!=null?num(e.domiciliosOcasional):'—'}</b><span>domicílios de uso ocasional</span></div>
  </div>
  
  <h3 style="margin-top:16px">Atividade Econômica e Construção</h3>
  <div class="indicadores">
    <div><b>${num(e.edificacoesConstrucao,0)}</b><span>edificações em construção</span></div>
    <div><b>${num(e.edificacoesReforma,0)}</b><span>edificações em reforma</span></div>
    <div><b>${num(e.estabelecimentosEnsino,0)}</b><span>estabelecimentos de ensino</span></div>
    <div><b>${num(e.estabelecimentosSaude,0)}</b><span>estabelecimentos de saúde</span></div>
    <div><b>${num(e.estabelecimentosOutras,0)}</b><span>estabelecimentos de outras finalidades</span></div>
    <div><b>${num(e.estabelecimentosReligiosos,0)}</b><span>estabelecimentos religiosos</span></div>
    <div><b>${num(e.estabelecimentosAgropecuarios,0)}</b><span>estabelecimentos agropecuários</span></div>
    <div><b>${num(e.indiceAtividade,1)}</b><span>índice de atividade (estabelecimentos/km²)</span></div>
  </div>
  <div class="legenda">${FAIXAS.map(([,c,t])=>`<span><i style="background:${c}"></i>${t}</span>`).join('')}<span><i style="background:#999"></i>sem dado</span></div>
  <div class="ferr"><button id="bCsv">Baixar planilha (.csv)</button></div>
  <p class="aviso">Estimativa: cada setor cortado pelo raio entra na proporção da área dele que fica dentro do raio, como se a população fosse espalhada por igual no setor. ${e.setoresSemRenda?`${e.setoresSemRenda} setores não têm renda divulgada pelo IBGE (sigilo) e ficaram fora da média de renda. `:''}Os limites são do Censo 2022 (IBGE) e não substituem os limites oficiais do município, o zoneamento nem o levantamento topográfico.</p>
  <p><small>Fonte: IBGE, Censo Demográfico 2022: malha de setores com atributos e agregados de rendimento do responsável por setor.</small></p></section>
  ${secaoSocioeconomica}
  ${secaoCustos}`;
  $('bCsv').onclick=()=>baixarCsv(r,loc,contextoSocioeconomico,custoConstrucao);
}

function baixarCsv(r,loc,contextoSocioeconomico=null,custoConstrucao=null){
  const q=x=>`"${String(x??'').replace(/"/g,'""')}"`,n=(v,d=2)=>v==null||!Number.isFinite(v)?'':v.toFixed(d).replace('.',',');
  const L_=[['Ficha de localização'],...loc.map(l=>[l.rotulo,l.valores.map(v=>`${v.nome} (${n(v.pct,1)}%)`).join('; ')]),
    ['Área do terreno (m²)',n(r.terreno.area)],['Latitude',n(r.terreno.centro[1],6)],['Longitude',n(r.terreno.centro[0],6)],[],
    [`Entorno (raio ${r.entorno.raio} m) - estimativas por proporção de área`],['Pessoas',n(r.entorno.populacao,0)],['Domicílios',n(r.entorno.domicilios,0)],
    ['Domicílios particulares ocupados',n(r.entorno.domiciliosOcupados,0)],['Densidade (hab/km²)',n(r.entorno.densidade,1)],['Renda média do responsável (R$)',n(r.entorno.rendaMedia)],[],
    ['Viabilidade Imobiliária'],['Taxa de vacância (%)',n(r.entorno.taxaVacancia,1)],['Média de moradores por domicílio',n(r.entorno.mediaMoradores,2)],
    ['Domicílios particulares permanentes (%)',n(r.entorno.proporcaoPermanentes,1)],['Domicílios particulares improvisados (%)',n(r.entorno.proporcaoImprovisados,1)],
    ['Domicílios vagos',n(r.entorno.domiciliosVagos,0)],['Domicílios de uso ocasional',n(r.entorno.domiciliosOcasional,0)],[],
    ['Atividade Econômica e Construção'],['Edificações em construção',n(r.entorno.edificacoesConstrucao,0)],['Edificações em reforma',n(r.entorno.edificacoesReforma,0)],
    ['Estabelecimentos de ensino',n(r.entorno.estabelecimentosEnsino,0)],['Estabelecimentos de saúde',n(r.entorno.estabelecimentosSaude,0)],
    ['Estabelecimentos de outras finalidades',n(r.entorno.estabelecimentosOutras,0)],['Estabelecimentos religiosos',n(r.entorno.estabelecimentosReligiosos,0)],
    ['Estabelecimentos agropecuários',n(r.entorno.estabelecimentosAgropecuarios,0)],['Índice de atividade (estab/km²)',n(r.entorno.indiceAtividade,1)],[]];
  
  // Adicionar dados socioeconômicos se disponíveis
  if(contextoSocioeconomico){
    const ind=contextoSocioeconomico.indicadores;
    L_.push(['Contexto Socioeconômico do Município (API SIDRA)'],
      ['Total de domicílios (município)',n(ind?.totalDomicilios,0)],
      ['Domicílios ocupados',n(contextoSocioeconomico.DOMICILIOS_OCUPADOS?.valor,0)],
      ['Domicílios vagos',n(contextoSocioeconomico.DOMICILIOS_VAGOS?.valor,0)],
      ['Domicílios de uso ocasional',n(contextoSocioeconomico.DOMICILIOS_OCASIONAL?.valor,0)],
      ['Taxa de vacância municipal (%)',n(ind?.taxaVacanciaMunicipal,1)],
      ['Rendimento médio mensal (R$)',n(contextoSocioeconomico.RENDIMENTO_MEDIO?.valor)],
      ['Taxa de alfabetização (%)',n(contextoSocioeconomico.ALFABETIZACAO?.valor,1)],[]);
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
  
  L_.push(['Setor','Situação','UF','Município','Distrito','Subdistrito','Bairro','% do terreno','Fração do setor no raio','Pessoas no setor','Domicílios no setor','Média de moradores','Responsáveis','Renda média (R$)','Renda mediana (R$)']);
  const pct=new Map(r.setores.map(s=>[s.props.CD_SETOR,s.pct]));
  for(const s of r.entorno.setores){const p=s.props;L_.push([p.CD_SETOR,p.SITUACAO,p.NM_UF,p.NM_MUN,p.NM_DIST,p.NM_SUBDIST,p.NM_BAIRRO,n(pct.get(p.CD_SETOR),1),n(s.fracao,4),p.v0001,p.v0002,n(p.v0005),p.renda?.[0],n(p.renda?.[2]),n(p.renda?.[3])])}
  L_.push([],['Fonte: IBGE, Censo Demográfico 2022.'],[FONTE_SETORES]);
  salvar(new Blob(['\ufeff'+L_.map(l=>l.map(q).join(';')).join('\r\n')],{type:'text/csv'}),`viabilidade_${nome.normalize('NFD').replace(/[^\w-]+/g,'_').slice(0,60)}.csv`);
}

$('arq').onchange=carregar;
$('zona').onchange=carregar;
$('bAnalisar').onclick=rodar;
