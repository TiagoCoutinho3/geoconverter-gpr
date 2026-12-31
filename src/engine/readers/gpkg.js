// Leitor básico de GeoPackage
// GeoPackage é um formato SQLite que armazena dados geoespaciais
// Esta é uma implementação inicial que pode ser expandida

// Nota: Para suporte completo a GPKG no navegador, seria necessário
// uma biblioteca como @geopackage/geopackage-js ou sql.js
// Por enquanto, esta é uma stub que indica o formato não suportado

export async function lerGpkg(arquivos,{zona}={}){
  // Implementação futura: usar biblioteca GPKG para ler o arquivo
  // e converter para FeatureCollection GeoJSON
  
  throw new Error('GeoPackage (.gpkg) ainda não é suportado. Por favor, converta para Shapefile (.shp) ou GeoJSON primeiro.');
  
  /*
  Exemplo de implementação futura:
  
  import { GeoPackageAPI } from '@geopackage/geopackage-js';
  
  const gpkg=new GeoPackageAPI();
  await gpkg.open(arquivos[0].buf);
  
  const tables=await gpkg.getFeatureTables();
  const features=[];
  
  for(const table of tables){
    const geojson=await gpkg.queryFeaturesInGeoJSON(table);
    features.push(...geojson.features);
  }
  
  return{
    formato:'GPKG',
    fc:{type:'FeatureCollection',features},
    avisos:[]
  };
  */
}
