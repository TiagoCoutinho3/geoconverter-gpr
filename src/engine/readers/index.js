import {decodificarDxf,lerDxf} from './dxf.js';
import {lerKml,lerKmz} from './kml.js';
import {lerShp} from './shp.js';
import {lerGpkg} from './gpkg.js';
import {colecao,entidadesParaColecao,mapearColecao,primeiraCoord} from '../core/feature.js';
import {utmParaGeo,pareceProjetado} from '../core/crs.js';

export const FORMATOS_ENTRADA='.dxf,.dwg,.shp,.dbf,.prj,.cpg,.shx,.zip,.kml,.kmz,.geojson,.json,.gpkg';

// Lê arquivos [{nome, buf}] e devolve {fc (WGS84), formato, avisos}.
// `zona` é a zona UTM SIRGAS 2000 usada para DXF e para dados projetados sem .prj.
export async function lerArquivos(arquivos,{zona,Parser}={}){
  const ext=n=>n.toLowerCase().split('.').pop();
  const por=Object.fromEntries(arquivos.map(a=>[ext(a.nome),a]));
  const avisos=[];
  let fc,formato;
  if(por.dwg)throw new Error('DWG ainda não é suportado. No AutoCAD, use "Salvar como" > DXF.');
  if(por.dxf){
    formato='DXF';
    const t=decodificarDxf(por.dxf.buf);
    if(t===null)throw new Error('Este não é um DXF em texto. No AutoCAD, salve como DXF (ASCII).');
    const {entidades,ocultas,ignorados}=lerDxf(t);
    const visiveis=entidades.filter(e=>!ocultas.has(e.camada));
    if(visiveis.length<entidades.length)avisos.push(`${entidades.length-visiveis.length} entidades em camadas desligadas foram ignoradas.`);
    const fora=Object.entries(ignorados).map(([k,v])=>`${v} ${k}`).join(', ');
    if(fora)avisos.push(`Não convertidos: ${fora}.`);
    fc=entidadesParaColecao(visiveis,utmParaGeo(zona));
  }
  else if(por.kmz){formato='KMZ';fc=await lerKmz(por.kmz.buf,Parser)}
  else if(por.kml){formato='KML';fc=lerKml(new TextDecoder().decode(por.kml.buf),Parser)}
  else if(por.geojson||por.json){
    formato='GeoJSON';
    const g=JSON.parse(new TextDecoder().decode((por.geojson||por.json).buf));
    fc=g.type==='FeatureCollection'?g:colecao(g.type==='Feature'?[g]:[{type:'Feature',properties:{},geometry:g}]);
  }
  else if(por.zip||por.shp){
    formato='SHP';
    if(por.shp&&!por.dbf)avisos.push('Sem o .dbf: os atributos não foram lidos.');
    fc=await lerShp(por.zip?por.zip.buf:{shp:por.shp.buf,dbf:por.dbf?.buf,prj:por.prj&&new TextDecoder().decode(por.prj.buf),cpg:por.cpg&&new TextDecoder().decode(por.cpg.buf)});
  }
  else if(por.gpkg){
    formato='GPKG';
    const r=await lerGpkg(arquivos,{zona});
    avisos.push(...r.avisos);
    fc=r.fc;
  }
  else throw new Error('Formato não reconhecido.');
  const c=primeiraCoord(fc);
  if(formato!=='DXF'&&c&&pareceProjetado(c)){
    avisos.push(`Coordenadas projetadas sem sistema definido: tratadas como SIRGAS 2000 / UTM ${zona}S.`);
    fc=mapearColecao(fc,utmParaGeo(zona));
  }
  return{fc,formato,avisos};
}
