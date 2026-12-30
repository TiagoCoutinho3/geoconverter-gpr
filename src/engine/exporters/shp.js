import JSZip from 'jszip';
import {feicoesSimples,textoDe,camadaDe} from '../core/feature.js';
import {geoParaUtm} from '../core/crs.js';
import {area} from '../geometry/polygon.js';

// Shapefile: tipo 1 ponto, 3 linha, 5 polígono. Retorna {shp, shx} (Uint8Array).
export function shapefile(lista,tipo){
  const regs=lista.map(e=>{
    let pts=e.pts;
    if(tipo===1){const b=new DataView(new ArrayBuffer(20));b.setInt32(0,1,true);b.setFloat64(4,pts[0][0],true);b.setFloat64(12,pts[0][1],true);return b.buffer}
    // anel externo em sentido horário, furos em anti-horário
    let aneis=e.aneis||[pts];
    if(tipo===5)aneis=aneis.map((r,k)=>{let a=0;for(let i=1;i<r.length;i++)a+=(r[i][0]-r[i-1][0])*(r[i][1]+r[i-1][1]);return(k===0?a<0:a>0)?[...r].reverse():r});
    pts=aneis.flat();
    const ini=44+4*aneis.length,b=new DataView(new ArrayBuffer(ini+16*pts.length));
    b.setInt32(0,tipo,true);caixa(b,4,pts);b.setInt32(36,aneis.length,true);b.setInt32(40,pts.length,true);
    let k=0;aneis.forEach((r,i)=>{b.setInt32(44+4*i,k,true);k+=r.length});
    pts.forEach((p,i)=>{b.setFloat64(ini+16*i,p[0],true);b.setFloat64(ini+8+16*i,p[1],true)});
    return b.buffer;
  });
  const todos=lista.flatMap(e=>e.aneis?e.aneis.flat():e.pts);
  const montar=(tam,escreve)=>{const u=new Uint8Array(tam),d=new DataView(u.buffer);
    d.setInt32(0,9994);d.setInt32(24,tam/2);d.setInt32(28,1000,true);d.setInt32(32,tipo,true);caixa(d,36,todos);escreve(u,d);return u};
  const shp=montar(100+regs.reduce((s,r)=>s+8+r.byteLength,0),(u,d)=>{let o=100;regs.forEach((r,i)=>{d.setInt32(o,i+1);d.setInt32(o+4,r.byteLength/2);u.set(new Uint8Array(r),o+8);o+=8+r.byteLength})});
  const shx=montar(100+8*regs.length,(u,d)=>{let o=100;regs.forEach((r,i)=>{d.setInt32(100+8*i,o/2);d.setInt32(104+8*i,r.byteLength/2);o+=8+r.byteLength})});
  return{shp,shx};
}
function caixa(d,o,pts){
  let a=Infinity,b=Infinity,c=-Infinity,e=-Infinity;
  for(const [x,y] of pts){a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);e=Math.max(e,y)}
  [a,b,c,e].forEach((v,i)=>d.setFloat64(o+8*i,v,true));
}
// DBF com campos camada, texto e area_m2.
export function dbf(lista){
  const campos=[['camada',100],['texto',254],['area_m2',18]],rec=373,cab=129;
  const u=new Uint8Array(cab+rec*lista.length+1),d=new DataView(u.buffer),en=new TextEncoder();
  u[0]=3;u[1]=126;u[2]=1;u[3]=1;d.setUint32(4,lista.length,true);d.setUint16(8,cab,true);d.setUint16(10,rec,true);
  campos.forEach(([n,t],i)=>{const o=32+32*i;u.set(en.encode(n),o);u[o+11]=i===2?78:67;u[o+16]=t;if(i===2)u[o+17]=2});
  u[128]=13;u.fill(32,cab);
  lista.forEach((e,i)=>{let o=cab+rec*i+1;
    [e.camada,e.texto||'',e.area?e.area.toFixed(2).padStart(18):''].forEach((v,j)=>{en.encodeInto(v,u.subarray(o,o+campos[j][1]));o+=campos[j][1]})});
  u[u.length-1]=26;return u;
}

// .prj (WKT ESRI) de SIRGAS 2000 / UTM zona sul.
export function prjSirgasUtm(zona){
  return `PROJCS["SIRGAS_2000_UTM_Zone_${zona}S",GEOGCS["GCS_SIRGAS_2000",DATUM["D_SIRGAS_2000",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",10000000.0],PARAMETER["Central_Meridian",${zona*6-183}.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]`;
}

// DBF genérico: um campo por propriedade (texto ou número).
export function dbfAtributos(registros){
  const en=new TextEncoder(),chaves=[],nomes=new Set();
  for(const r of registros)for(const [k,v] of Object.entries(r))if(v!==null&&v!==undefined&&typeof v!=='object'&&!chaves.some(c=>c.k===k))chaves.push({k});
  for(const c of chaves){
    let n=c.k.normalize('NFD').replace(/[^\w]/g,'_').slice(0,10)||'campo',i=1;
    while(nomes.has(n.toUpperCase()))n=n.slice(0,8)+'_'+(i++);
    nomes.add(n.toUpperCase());c.nome=n;
    const vals=registros.map(r=>r[c.k]).filter(v=>v!==null&&v!==undefined&&v!=='');
    c.num=vals.length>0&&vals.every(v=>typeof v==='number'&&isFinite(v));
    if(c.num){c.dec=vals.some(v=>!Number.isInteger(v))?3:0;c.tam=Math.min(19,Math.max(...vals.map(v=>v.toFixed(c.dec).length),1))}
    else{c.dec=0;c.tam=Math.min(254,Math.max(1,...vals.map(v=>en.encode(String(v)).length)))}
  }
  const rec=1+chaves.reduce((t,c)=>t+c.tam,0),cab=33+32*chaves.length;
  const u=new Uint8Array(cab+rec*registros.length+1),d=new DataView(u.buffer);
  u[0]=3;u[1]=126;u[2]=1;u[3]=1;d.setUint32(4,registros.length,true);d.setUint16(8,cab,true);d.setUint16(10,rec,true);
  chaves.forEach((c,i)=>{const o=32+32*i;u.set(en.encode(c.nome),o);u[o+11]=c.num?78:67;u[o+16]=c.tam;u[o+17]=c.dec});
  u[cab-1]=13;u.fill(32,cab);
  registros.forEach((r,i)=>{let o=cab+rec*i+1;
    for(const c of chaves){
      const v=r[c.k];
      if(v!==null&&v!==undefined&&v!==''){
        if(c.num)u.set(en.encode(v.toFixed(c.dec).padStart(c.tam)),o);
        else en.encodeInto(String(v),u.subarray(o,o+c.tam));
      }
      o+=c.tam;
    }});
  u[u.length-1]=26;return u;
}

// FeatureCollection WGS84 -> .zip com shapefiles em SIRGAS 2000 / UTM (pontos, linhas, poligonos).
export async function shpZip(fc,zona){
  const u=geoParaUtm(zona),g={pontos:[],linhas:[],poligonos:[]};
  for(const f of feicoesSimples(fc)){
    const geo=f.geometry,props={...f.properties,camada:camadaDe(f.properties),texto:textoDe(f.properties)};
    if(geo.type==='Point')g.pontos.push({pts:[u(geo.coordinates)],props});
    else if(geo.type==='LineString')g.linhas.push({pts:geo.coordinates.map(u),props});
    else if(geo.type==='Polygon'){
      const aneis=geo.coordinates.map(r=>r.map(u));
      const a=area(aneis[0])-aneis.slice(1).reduce((t,r)=>t+area(r),0);
      g.poligonos.push({pts:aneis[0],aneis,props:{...props,area_m2:Math.round(a*100)/100}});
    }
  }
  const z=new JSZip(),prj=prjSirgasUtm(zona);
  for(const [nome,tipo] of [['poligonos',5],['linhas',3],['pontos',1]]){
    if(!g[nome].length)continue;
    const {shp,shx}=shapefile(g[nome],tipo);
    z.file(nome+'.shp',shp);z.file(nome+'.shx',shx);z.file(nome+'.dbf',dbfAtributos(g[nome].map(e=>e.props)));z.file(nome+'.prj',prj);z.file(nome+'.cpg','UTF-8');
  }
  return z.generateAsync({type:'uint8array',compression:'DEFLATE'});
}
