import proj4 from 'proj4';

// SIRGAS 2000 / UTM hemisfério sul (EPSG 319xx).
export const utmSirgas=zona=>`+proj=utm +zone=${zona} +south +ellps=GRS80 +units=m +no_defs`;

export const ZONAS=[18,19,20,21,22,23,24,25];
export const epsgSirgas=zona=>31960+zona;

// [E,N] (UTM) -> [lon,lat]
export const utmParaGeo=zona=>{const c=proj4(utmSirgas(zona),'WGS84');return p=>c.forward([p[0],p[1]])};
// [lon,lat] -> [E,N] (UTM)
export const geoParaUtm=zona=>{const c=proj4('WGS84',utmSirgas(zona));return p=>c.forward([p[0],p[1]])};

// Zona UTM pela longitude.
export const zonaDaLongitude=lon=>Math.min(60,Math.max(1,Math.floor((lon+180)/6)+1));

// Coordenadas que não cabem em graus são tratadas como projetadas (UTM).
export const pareceProjetado=([x,y])=>Math.abs(x)>180||Math.abs(y)>90;
