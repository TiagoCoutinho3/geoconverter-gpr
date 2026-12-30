import {feicoesSimples,textoDe,camadaDe} from '../core/feature.js';

// FeatureCollection já em coordenadas do desenho (UTM) -> DXF R12 em texto.
// Polígonos e linhas viram POLYLINE; pontos com texto viram TEXT, sem texto viram POINT.
export function dxf(fc,{alturaTexto=1}={}){
  const o=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1009','0','ENDSEC','0','SECTION','2','ENTITIES'];
  const camada=p=>(camadaDe(p)||'0').replace(/[<>\/\\":;?*|=`]/g,'_').slice(0,255);
  const n=v=>String(+v.toFixed(6));
  const pl=(pts,lay,fechada)=>{
    o.push('0','POLYLINE','8',lay,'66','1','10','0','20','0','30','0','70',fechada?'1':'0');
    for(const p of fechada?pts.slice(0,-1):pts)o.push('0','VERTEX','8',lay,'10',n(p[0]),'20',n(p[1]),'30','0');
    o.push('0','SEQEND','8',lay);
  };
  for(const f of feicoesSimples(fc)){
    const g=f.geometry,lay=camada(f.properties);
    if(g.type==='Point'){
      const t=textoDe(f.properties);
      if(t)o.push('0','TEXT','8',lay,'10',n(g.coordinates[0]),'20',n(g.coordinates[1]),'30','0','40',String(alturaTexto),'1',t.replace(/\r?\n/g,' '));
      else o.push('0','POINT','8',lay,'10',n(g.coordinates[0]),'20',n(g.coordinates[1]),'30','0');
    }
    else if(g.type==='LineString')pl(g.coordinates,lay,false);
    else if(g.type==='Polygon')g.coordinates.forEach(r=>pl(r,lay,true));
  }
  o.push('0','ENDSEC','0','EOF');
  return o.join('\r\n')+'\r\n';
}
