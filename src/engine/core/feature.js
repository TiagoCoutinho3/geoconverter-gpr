// Modelo interno de troca: GeoJSON FeatureCollection em WGS84 (lon, lat).
// Propriedades usuais: camada, texto (nome/rótulo).

export const colecao=(features=[])=>({type:'FeatureCollection',features});

// Aplica fn a cada posição [x,y] de uma geometria.
export function mapearCoords(geom,fn){
  if(!geom)return geom;
  const m=(c,n)=>n===0?fn(c):c.map(x=>m(x,n-1));
  const nivel={Point:0,MultiPoint:1,LineString:1,MultiLineString:2,Polygon:2,MultiPolygon:3};
  if(geom.type==='GeometryCollection')return{...geom,geometries:geom.geometries.map(g=>mapearCoords(g,fn))};
  return{...geom,coordinates:m(geom.coordinates,nivel[geom.type])};
}
export const mapearColecao=(fc,fn)=>colecao(fc.features.map(f=>({...f,geometry:mapearCoords(f.geometry,fn)})));

// Separa Multi* e GeometryCollection em feições simples (Point, LineString, Polygon).
export function feicoesSimples(fc){
  const out=[];
  const add=(g,props)=>{
    if(!g)return;
    if(g.type==='GeometryCollection')g.geometries.forEach(x=>add(x,props));
    else if(g.type.startsWith('Multi'))g.coordinates.forEach(c=>out.push({type:'Feature',properties:props,geometry:{type:g.type.slice(5),coordinates:c}}));
    else out.push({type:'Feature',properties:props,geometry:g});
  };
  fc.features.forEach(f=>add(f.geometry,f.properties||{}));
  return out;
}

export function primeiraCoord(fc){
  for(const f of feicoesSimples(fc)){
    let c=f.geometry.coordinates;while(Array.isArray(c[0]))c=c[0];
    if(c.length>=2)return c;
  }
  return null;
}

// Nome/rótulo de uma feição vindo de formatos diferentes.
export const textoDe=p=>String(p?.texto??p?.name??p?.Name??p?.NOME??p?.nome??p?.label??'');
export const camadaDe=p=>String(p?.camada??p?.layer??p?.Layer??p?.CAMADA??'');

// Entidades do leitor DXF (em UTM) -> FeatureCollection WGS84.
export function entidadesParaColecao(entidades,paraGeo){
  return colecao(entidades.map(e=>{
    const pts=e.pts.map(paraGeo);
    const geometry=e.texto!==undefined?{type:'Point',coordinates:pts[0]}
      :e.fechada?{type:'Polygon',coordinates:[pts]}:{type:'LineString',coordinates:pts};
    return{type:'Feature',properties:{camada:e.camada,...(e.texto!==undefined?{texto:e.texto}:{})},geometry};
  }));
}
