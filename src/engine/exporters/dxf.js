import {feicoesSimples,textoDe,camadaDe} from '../core/feature.js';

// FeatureCollection já em coordenadas do desenho (UTM) -> DXF R12 em texto.
// Polígonos e linhas viram POLYLINE; pontos com texto viram TEXT, sem texto viram POINT.
export function dxf(fc,{alturaTexto=1,gerarCotas=false,gerarVertices=false,gerarArea=false}={}){
  const o=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1009','0','ENDSEC','0','SECTION','2','ENTITIES'];
  const camada=p=>(camadaDe(p)||'0').replace(/[<>\/\\":;?*|=`]/g,'_').slice(0,255);
  const n=v=>String(+v.toFixed(6));
  const pl=(pts,lay,fechada)=>{
    o.push('0','POLYLINE','8',lay,'66','1','10','0','20','0','30','0','70',fechada?'1':'0');
    for(const p of fechada?pts.slice(0,-1):pts)o.push('0','VERTEX','8',lay,'10',n(p[0]),'20',n(p[1]),'30','0');
    o.push('0','SEQEND','8',lay);
  };
  const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const meio=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const angulo=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
  const cota=(p1,p2,lay)=>{
    const d=dist(p1,p2),m=meio(p1,p2),a=angulo(p1,p2);
    const tx=d.toFixed(2)+' m';
    o.push('0','TEXT','8',lay+'_COTA','10',n(m[0]),'20',n(m[1]),'30','0','40',String(alturaTexto),'1',tx,'50',n(a));
  };
  const centroide=pts=>{
    let x=0,y=0;
    for(const p of pts){x+=p[0];y+=p[1]}
    return[x/pts.length,y/pts.length];
  };
  const areaPoligono=pts=>{
    let a=0;
    for(let i=0;i<pts.length-1;i++){
      a+=pts[i][0]*pts[i+1][1]-pts[i+1][0]*pts[i][1];
    }
    return Math.abs(a/2);
  };
  for(const f of feicoesSimples(fc)){
    const g=f.geometry,lay=camada(f.properties);
    if(g.type==='Point'){
      const t=textoDe(f.properties);
      if(t)o.push('0','TEXT','8',lay,'10',n(g.coordinates[0]),'20',n(g.coordinates[1]),'30','0','40',String(alturaTexto),'1',t.replace(/\r?\n/g,' '));
      else o.push('0','POINT','8',lay,'10',n(g.coordinates[0]),'20',n(g.coordinates[1]),'30','0');
    }
    else if(g.type==='LineString'){
      pl(g.coordinates,lay,false);
      if(gerarCotas){
        for(let i=0;i<g.coordinates.length-1;i++)cota(g.coordinates[i],g.coordinates[i+1],lay);
      }
      if(gerarVertices){
        for(const p of g.coordinates){
          o.push('0','POINT','8',lay+'_VERT','10',n(p[0]),'20',n(p[1]),'30','0');
        }
      }
    }
    else if(g.type==='Polygon'){
      g.coordinates.forEach(r=>{
        pl(r,lay,true);
        const pts=r.slice(0,-1);
        if(gerarCotas){
          for(let i=0;i<pts.length;i++)cota(pts[i],pts[(i+1)%pts.length],lay);
        }
        if(gerarVertices){
          for(const p of pts){
            o.push('0','POINT','8',lay+'_VERT','10',n(p[0]),'20',n(p[1]),'30','0');
          }
        }
        if(gerarArea){
          const a=areaPoligono(r);
          const c=centroide(pts);
          const tx=a.toFixed(2)+' m²';
          o.push('0','TEXT','8',lay+'_AREA','10',n(c[0]),'20',n(c[1]),'30','0','40',String(alturaTexto),'1',tx);
        }
      });
    }
  }
  o.push('0','ENDSEC','0','EOF');
  return o.join('\r\n')+'\r\n';
}
