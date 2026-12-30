import getShapefile from 'shpjs';
import {colecao} from '../core/feature.js';

// Shapefile -> FeatureCollection. Aceita o .zip ou {shp, dbf, prj, cpg}.
// Com .prj as coordenadas saem em WGS84; sem .prj ficam como no arquivo.
export async function lerShp(entrada){
  const r=await getShapefile(entrada);
  return colecao((Array.isArray(r)?r:[r]).flatMap(fc=>fc.features).filter(f=>f.geometry));
}
