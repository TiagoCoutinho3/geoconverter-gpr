// Shapefile: tipo 1 ponto, 3 linha, 5 polígono. Retorna {shp, shx} (Uint8Array).
export function shapefile(lista,tipo){
  const regs=lista.map(e=>{
    let pts=e.pts;
    if(tipo===1){const b=new DataView(new ArrayBuffer(20));b.setInt32(0,1,true);b.setFloat64(4,pts[0][0],true);b.setFloat64(12,pts[0][1],true);return b.buffer}
    if(tipo===5){let a=0;for(let i=1;i<pts.length;i++)a+=(pts[i][0]-pts[i-1][0])*(pts[i][1]+pts[i-1][1]);if(a<0)pts=[...pts].reverse()}
    const b=new DataView(new ArrayBuffer(48+16*pts.length));
    b.setInt32(0,tipo,true);caixa(b,4,pts);b.setInt32(36,1,true);b.setInt32(40,pts.length,true);
    pts.forEach((p,i)=>{b.setFloat64(48+16*i,p[0],true);b.setFloat64(56+16*i,p[1],true)});
    return b.buffer;
  });
  const todos=lista.flatMap(e=>e.pts);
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
