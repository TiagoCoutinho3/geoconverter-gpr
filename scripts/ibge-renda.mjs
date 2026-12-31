// Gera public/ibge/renda/<CD_MUN>.json a partir do agregado do Censo 2022
// "Rendimento do Responsável" por setor censitário (IBGE).
// Uso: node scripts/ibge-renda.mjs [arquivo.zip ou URL]
import {readFile,mkdir,writeFile,rm} from 'node:fs/promises';
import JSZip from 'jszip';

const URL_PADRAO='https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios_Rendimento_do_Responsavel/Agregados_por_setores_renda_responsavel_BR_20260508_csv.zip';
const fonte=process.argv[2]||URL_PADRAO;
const buf=fonte.startsWith('http')?new Uint8Array(await (await fetch(fonte)).arrayBuffer()):await readFile(fonte);
const zip=await JSZip.loadAsync(buf);
const csv=Object.values(zip.files).find(f=>f.name.toLowerCase().endsWith('.csv'));
const linhas=new TextDecoder('latin1').decode(await csv.async('uint8array')).split(/\r?\n/);
const cab=linhas[0].replace(/"/g,'').split(';');
const col=['V06001','V06002','V06004','V06006'].map(c=>cab.indexOf(c));
const n=v=>{const x=parseFloat(v);return Number.isFinite(x)?x:null};
const porMun=new Map();
for(const l of linhas.slice(1)){
  if(!l.trim())continue;
  const v=l.replace(/"/g,'').split(';'),setor=v[0];
  const mun=setor.slice(0,7);
  if(!porMun.has(mun))porMun.set(mun,{});
  porMun.get(mun)[setor.slice(7)]=col.map(i=>n(v[i]));
}
const dir=new URL('../public/ibge/renda/',import.meta.url);
await rm(dir,{recursive:true,force:true});await mkdir(dir,{recursive:true});
for(const [mun,setores] of porMun)await writeFile(new URL(mun+'.json',dir),JSON.stringify(setores));
console.log(`${porMun.size} municípios gravados em public/ibge/renda/`);
