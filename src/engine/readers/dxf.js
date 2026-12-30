// Leitor de DXF em texto (ASCII). Retorna entidades em coordenadas do desenho.
// Entidade: {camada, pts:[[x,y],...], fechada?, texto?}

// Retorna o texto do DXF ou null se o arquivo for DXF binário.
export function decodificarDxf(buf){
  let t=new TextDecoder('utf-8').decode(buf);
  if(t.startsWith('AC10')||t.startsWith('AutoCAD Binary'))return null;
  const ver=(t.match(/\$ACADVER\s+1\s+AC(\d+)/)||[])[1];
  if(+ver<1021)t=new TextDecoder('windows-1252').decode(buf);
  return t;
}

export function lerDxf(t){
  const l=t.split(/\r?\n/),p=[];
  for(let i=0;i+1<l.length;i+=2)p.push([+l[i],l[i+1].trim()]);
  const blocos=[];let sec='',cur=null;
  for(const [c,v] of p){
    if(c===0){cur={tipo:v,sec,d:[]};blocos.push(cur);if(v==='ENDSEC')sec='';}
    else if(c===2&&cur&&cur.tipo==='SECTION'){sec=v;}
    else if(cur)cur.d.push([c,v]);
  }
  const g=(e,c,def)=>{const x=e.d.find(a=>a[0]===c);return x?x[1]:def};
  const ocultas=new Set(blocos.filter(b=>b.sec==='TABLES'&&b.tipo==='LAYER')
    .filter(b=>(+g(b,70,0)&1)||+g(b,62,7)<0).map(b=>g(b,2,'')));
  const entidades=[],ignorados={};let pl=null;
  const add=e=>{if(e)entidades.push(e)};
  const xy=e=>[+g(e,10,0),+g(e,20,0)];
  for(const e of blocos.filter(b=>b.sec==='ENTITIES')){
    const camada=g(e,8,'0'),papel=g(e,67,'0')==='1';
    if(e.tipo==='VERTEX'){if(pl)pl.v.push([...xy(e),+g(e,42,0)]);continue}
    if(e.tipo==='SEQEND'){if(pl)add(polilinha(pl));pl=null;continue}
    if(papel||e.tipo==='ENDSEC')continue;
    if(e.tipo==='LINE')add({camada,pts:[xy(e),[+g(e,11,0),+g(e,21,0)]],fechada:false});
    else if(e.tipo==='LWPOLYLINE'){
      const v=[];
      for(const [c,val] of e.d){
        if(c===10)v.push([+val,0,0]);
        else if(c===20&&v.length)v[v.length-1][1]=+val;
        else if(c===42&&v.length)v[v.length-1][2]=+val;
      }
      add(polilinha({camada,v,f:+g(e,70,0)&1}));
    }
    else if(e.tipo==='POLYLINE')pl={camada,v:[],f:+g(e,70,0)&1};
    else if(e.tipo==='TEXT'||e.tipo==='MTEXT'){
      let s=e.d.filter(a=>a[0]===3).map(a=>a[1]).join('')+g(e,1,'');
      s=s.replace(/\\U\+([0-9A-F]{4})/gi,(m,h)=>String.fromCharCode(parseInt(h,16)))
         .replace(/\\P/g,' ').replace(/\\[A-Za-z][^;\\{}]*;|[{}]|\\[LlOoKk]/g,'').trim();
      if(s)add({camada,pts:[xy(e)],texto:s});
    }
    else ignorados[e.tipo]=(ignorados[e.tipo]||0)+1;
  }
  return{entidades,ocultas,ignorados};
}

// Converte vértices [x,y,bulge] em pontos, transformando arcos (bulge) em segmentos.
export function polilinha(o){
  const v=o.v,pts=[];if(v.length<2)return null;
  const n=o.f?v.length:v.length-1;
  for(let i=0;i<n;i++){
    const [x1,y1,b]=v[i],[x2,y2]=v[(i+1)%v.length];
    pts.push([x1,y1]);
    if(b){
      const k=(1-b*b)/(4*b),cx=(x1+x2)/2-k*(y2-y1),cy=(y1+y2)/2+k*(x2-x1);
      const r=Math.hypot(x1-cx,y1-cy),a=Math.atan2(y1-cy,x1-cx),t=4*Math.atan(b);
      const s=Math.max(2,Math.ceil(Math.abs(t)/0.1));
      for(let j=1;j<s;j++)pts.push([cx+r*Math.cos(a+t*j/s),cy+r*Math.sin(a+t*j/s)]);
    }
  }
  pts.push(o.f?pts[0]:v[v.length-1].slice(0,2));
  const [a,z]=[pts[0],pts[pts.length-1]];
  return{camada:o.camada,pts,fechada:pts.length>3&&Math.hypot(a[0]-z[0],a[1]-z[1])<0.001};
}
