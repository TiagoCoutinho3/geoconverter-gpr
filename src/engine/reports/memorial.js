// Memorial descritivo preliminar (coordenadas UTM SIRGAS 2000).
import {area} from '../geometry/polygon.js';

const TOL=0.05,SOBREP=0.1,BUSCA_RUA=50;
const LOGRADOURO=/^(rua|r\.|avenida|av\.?|travessa|tv\.?|estrada|est\.?|rodovia|rod\.?|alameda|al\.?|pra[çc]a|viela|largo|servid[aã]o|caminho|acesso|via)\b/i;

export function azimute([x1,y1],[x2,y2]){let a=Math.atan2(x2-x1,y2-y1)*180/Math.PI;return a<0?a+360:a}

export function gms(g){
  let s=Math.round(g*3600);s%=360*3600;
  const d=Math.floor(s/3600),m=Math.floor(s%3600/60),r=s%60;
  return`${d}°${String(m).padStart(2,'0')}'${String(r).padStart(2,'0')}"`;
}

const num=(v,c)=>v.toLocaleString('pt-BR',{minimumFractionDigits:c,maximumFractionDigits:c});

// Anel sem repetir o primeiro ponto, sentido horário, começando no vértice mais ao norte.
export function vertices(pts){
  let v=pts.filter((p,i)=>i===0||Math.hypot(p[0]-pts[i-1][0],p[1]-pts[i-1][1])>1e-4);
  if(v.length>1&&Math.hypot(v[0][0]-v.at(-1)[0],v[0][1]-v.at(-1)[1])<1e-4)v=v.slice(0,-1);
  let s=0;for(let i=0;i<v.length;i++){const a=v[i],b=v[(i+1)%v.length];s+=(b[0]-a[0])*(b[1]+a[1])}
  if(s<0)v=v.reverse();
  let k=0;v.forEach((p,i)=>{if(p[1]>v[k][1]+1e-6||(Math.abs(p[1]-v[k][1])<=1e-6&&p[0]<v[k][0]))k=i});
  return[...v.slice(k),...v.slice(0,k)];
}

// Comprimento em que o segmento c-d corre sobre a-b (colineares, até TOL de afastamento).
function sobreposicao(a,b,c,d){
  const dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy);if(L<1e-9)return 0;
  const dist=p=>Math.abs((p[0]-a[0])*dy-(p[1]-a[1])*dx)/L;
  if(dist(c)>TOL||dist(d)>TOL)return 0;
  const t=p=>((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L;
  const [t1,t2]=[t(c),t(d)].sort((x,y)=>x-y);
  return Math.max(0,Math.min(L,t2)-Math.max(0,t1));
}

const caixa=pts=>pts.reduce((b,[x,y])=>[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)],[Infinity,Infinity,-Infinity,-Infinity]);

// Logradouro mais próximo do lado externo do segmento a-b (anel em sentido horário: o exterior fica à esquerda).
function logradouro(a,b,ruas){
  const dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy);
  let melhor=null;
  for(const r of ruas){
    const [x,y]=r.pt,lado=(dx*(y-a[1])-dy*(x-a[0]))/L;
    if(lado<=0)continue;
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(L*L)));
    const d=Math.hypot(x-(a[0]+t*dx),y-(a[1]+t*dy));
    if(d>BUSCA_RUA)continue;
    const nota=d-(LOGRADOURO.test(r.texto.trim())?BUSCA_RUA:0);
    if(!melhor||nota<melhor.nota)melhor={nota,nome:r.texto.trim()};
  }
  return melhor?.nome;
}

// Confrontante de cada lado do lote: lotes vizinhos que dividem o lado ou o logradouro em frente.
export function confrontantes(lote,lotes,ruas){
  const v=vertices(lote.pts),bl=caixa(lote.pts);
  const viz=lotes.filter(o=>{if(o===lote)return false;const b=caixa(o.pts);return b[0]<=bl[2]+TOL&&b[2]>=bl[0]-TOL&&b[1]<=bl[3]+TOL&&b[3]>=bl[1]-TOL});
  return v.map((a,i)=>{
    const b=v[(i+1)%v.length],nomes=[];
    for(const o of viz){
      let s=0;for(let j=1;j<o.pts.length;j++)s+=sobreposicao(a,b,o.pts[j-1],o.pts[j]);
      if(s>SOBREP)nomes.push(o.nome);
    }
    if(nomes.length)return{tipo:'lote',nome:[...new Set(nomes)].join(' e ')};
    const r=logradouro(a,b,ruas);
    return r?{tipo:'logradouro',nome:r}:{tipo:'nenhum',nome:'confrontante não identificado'};
  });
}

export function memorial(lote,{lotes=[lote],ruas=[]}={}){
  const v=vertices(lote.pts),conf=confrontantes(lote,lotes,ruas);
  const lados=v.map((a,i)=>{const b=v[(i+1)%v.length];return{de:i,para:(i+1)%v.length,distancia:Math.hypot(b[0]-a[0],b[1]-a[1]),azimute:azimute(a,b),confrontante:conf[i]}});
  return{nome:lote.nome,vertices:v.map((p,i)=>({nome:`V${i+1}`,e:p[0],n:p[1]})),lados,area:area([...v,v[0]]),perimetro:lados.reduce((t,l)=>t+l.distancia,0)};
}

export function textoMemorial(m,zona){
  const V=m.vertices,c=p=>`N ${num(p.n,3)} m e E ${num(p.e,3)} m`;
  const partes=m.lados.map(l=>{
    const p=V[l.para];
    return`deste, segue confrontando com ${l.confrontante.nome}, com azimute de ${gms(l.azimute)} e distância de ${num(l.distancia,2)} m, até o vértice ${p.nome}${l.para===0?', ponto inicial da descrição deste perímetro':`, de coordenadas ${c(p)}`}`;
  });
  return[
    `${m.nome}`,
    `Área: ${num(m.area,2)} m². Perímetro: ${num(m.perimetro,2)} m.`,
    `Inicia-se a descrição deste perímetro no vértice ${V[0].nome}, de coordenadas ${c(V[0])}; ${partes.join('; ')}.`,
    `Todas as coordenadas aqui descritas estão georreferenciadas ao Sistema Geodésico Brasileiro e representadas no sistema UTM, referenciadas ao Meridiano Central ${6*zona-183}° WGr, Datum SIRGAS 2000. Os azimutes são referidos ao Norte da Quadrícula, e todos os azimutes, distâncias, área e perímetro foram calculados no plano de projeção UTM.`,
  ];
}

// Separa a coleção (em UTM) em polígonos e textos para identificar lotes e logradouros.
export function prepararDados(fcUtm){
  const poligonos=[],textos=[];
  for(const f of fcUtm.features){
    const g=f.geometry;if(!g)continue;
    const t=String(f.properties?.texto??f.properties?.name??'');
    if(g.type==='Polygon')poligonos.push({pts:g.coordinates[0],texto:t});
    else if(g.type==='MultiPolygon')g.coordinates.forEach(c=>poligonos.push({pts:c[0],texto:t}));
    else if(g.type==='Point'&&t)textos.push({pt:g.coordinates,texto:t});
  }
  return{poligonos,textos};
}

export {num};
