import {geojson} from '../exporters/geojson.js';
import {kml,kmz} from '../exporters/kml.js';
import {shpZip} from '../exporters/shp.js';
import {dxf} from '../exporters/dxf.js';
import {mapearColecao} from '../core/feature.js';
import {geoParaUtm} from '../core/crs.js';

export const FORMATOS_SAIDA={
  geojson:{rotulo:'GeoJSON',ext:'geojson',mime:'application/geo+json'},
  kml:{rotulo:'KML (Google Earth)',ext:'kml',mime:'application/vnd.google-earth.kml+xml'},
  kmz:{rotulo:'KMZ (Google Earth)',ext:'kmz',mime:'application/vnd.google-earth.kmz'},
  shp:{rotulo:'Shapefile (.zip, SIRGAS 2000 / UTM)',ext:'zip',mime:'application/zip',utm:true},
  dxf:{rotulo:'DXF (SIRGAS 2000 / UTM)',ext:'dxf',mime:'application/dxf',utm:true},
};

// FeatureCollection WGS84 -> {dados, nome, mime}
export async function converter(fc,formato,{zona,nome='convertido',gerarCotas=false,gerarVertices=false,gerarArea=false}={}){
  const f=FORMATOS_SAIDA[formato];
  if(!f)throw new Error('Formato de saída desconhecido: '+formato);
  const dados=formato==='geojson'?geojson(fc)
    :formato==='kml'?kml(fc,nome)
    :formato==='kmz'?await kmz(fc,nome)
    :formato==='shp'?await shpZip(fc,zona)
    :dxf(mapearColecao(fc,geoParaUtm(zona)),{gerarCotas,gerarVertices,gerarArea});
  return{dados,nome:`${nome}.${f.ext}`,mime:f.mime};
}
