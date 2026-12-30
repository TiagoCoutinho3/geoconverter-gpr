import {kml as kmlParaGeojson} from '@tmcw/togeojson';
import JSZip from 'jszip';
import {colecao} from '../core/feature.js';

// KML (texto) -> FeatureCollection WGS84. Parser opcional para uso fora do navegador.
export function lerKml(texto,Parser=globalThis.DOMParser){
  const doc=new Parser().parseFromString(texto,'text/xml');
  const fc=kmlParaGeojson(doc);
  return colecao(fc.features.filter(f=>f.geometry).map(f=>({...f,properties:{...f.properties,texto:f.properties?.name??''}})));
}

// KMZ (zip com doc.kml) -> FeatureCollection WGS84.
export async function lerKmz(buf,Parser){
  const zip=await JSZip.loadAsync(buf);
  const arq=zip.file('doc.kml')||zip.file(/\.kml$/i)[0];
  if(!arq)throw new Error('KMZ sem arquivo .kml');
  return lerKml(await arq.async('string'),Parser);
}
