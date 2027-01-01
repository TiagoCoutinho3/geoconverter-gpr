// Consulta remota à malha de setores censitários 2022 do IBGE (GeoPackage nacional),
// baixando só as páginas necessárias por requisições HTTP Range.
import {createDbWorker} from 'sql.js-httpvfs';
import workerUrl from 'sql.js-httpvfs/dist/sqlite.worker.js?url';
import wasmUrl from 'sql.js-httpvfs/dist/sql-wasm.wasm?url';
import {geomGpkg,buscarRtree} from '../engine/territorio/gpkg.js';

export const FONTE_SETORES='https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/malha_com_atributos/setores/gpkg/BR/BR_setores_CD2022.gpkg';
const CAMPOS='CD_SETOR,SITUACAO,CD_TIPO,AREA_KM2,CD_UF,NM_UF,CD_MUN,NM_MUN,CD_DIST,NM_DIST,CD_SUBDIST,NM_SUBDIST,CD_BAIRRO,NM_BAIRRO,v0001,v0002,v0003,v0004,v0005,v0006,v0007';

let base=null;
async function abrir(){
  base??=(async()=>{
    const w=await createDbWorker([{from:'inline',config:{serverMode:'full',url:FONTE_SETORES,requestChunkSize:4096}}],workerUrl,wasmUrl);
    const tabela=(await w.db.query("select table_name from gpkg_contents where data_type='features'"))[0].table_name;
    return {w,tabela};
  })().catch(e=>{base=null;throw e});
  return base;
}

const rendas=new Map();
function renda(mun){
  if(!rendas.has(mun))rendas.set(mun,fetch(`/ibge/renda/${mun}.json`).then(r=>r.ok?r.json():{}).catch(()=>({})));
  return rendas.get(mun);
}

async function mapLimit(items,limit,fn){
  const out=new Array(items.length);
  let cursor=0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
    while(cursor<items.length){
      const index=cursor++;
      out[index]=await fn(items[index]);
    }
  }));
  return out;
}

// Setores cuja caixa envolvente cruza [lonMin,latMin,lonMax,latMax].
export async function setoresNaCaixa(caixa,codigoMunicipio,codigoUF){
  const {w,tabela}=await abrir();
  const ids=await buscarRtree(async n=>(await w.db.query(`select data from "rtree_${tabela}_geom_node" where nodeno=?`,[n]))[0].data,caixa);
  if(!ids.length)return [];
  const filtros=[],parametros=[];
  if(codigoMunicipio!=null){filtros.push('CD_MUN=?');parametros.push(String(codigoMunicipio))}
  if(codigoUF!=null){filtros.push('CD_UF=?');parametros.push(String(codigoUF))}
  const sufixo=filtros.length?` and ${filtros.join(' and ')}`:'';
  const linhas=[];
  for(let inicio=0;inicio<ids.length;inicio+=500){
    const lote=ids.slice(inicio,inicio+500);
    linhas.push(...await w.db.query(`select ${CAMPOS},geom from "${tabela}" where id in (${lote.join(',')})${sufixo}`,parametros));
  }
  return mapLimit(linhas,12,async({geom,...props})=>{
    const r=await renda(String(props.CD_MUN));
    return {props:{...props,renda:r[String(props.CD_SETOR).slice(7)]??null},geometry:geomGpkg(geom)};
  });
}
