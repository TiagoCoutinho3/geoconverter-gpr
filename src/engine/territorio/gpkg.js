// Leitura de GeoPackage: geometria (cabeçalho GP + WKB) e busca no índice R-tree.

const TAM_ENVELOPE=[0,32,48,48,64];

// Converte o blob de geometria de um GeoPackage em geometria GeoJSON.
export function geomGpkg(blob){
  if(blob[0]!==0x47||blob[1]!==0x50)throw new Error('Geometria GeoPackage inválida');
  const o=8+TAM_ENVELOPE[(blob[3]>>1)&7];
  return lerWkb(new DataView(blob.buffer,blob.byteOffset+o,blob.byteLength-o)).geom;
}

export function lerWkb(dv,o=0){
  const le=dv.getUint8(o)===1;
  let tipo=dv.getUint32(o+1,le);o+=5;
  let dims=2;
  if(tipo&0x80000000)dims++;
  if(tipo&0x40000000)dims++;
  tipo&=0x0fffffff;
  if(tipo>=3000)dims=4;else if(tipo>=1000)dims=3;
  tipo%=1000;
  const u32=()=>{const v=dv.getUint32(o,le);o+=4;return v};
  const pt=()=>{const p=[dv.getFloat64(o,le),dv.getFloat64(o+8,le)];o+=8*dims;return p};
  const pts=()=>Array.from({length:u32()},pt);
  const aneis=()=>Array.from({length:u32()},pts);
  const filhos=()=>Array.from({length:u32()},()=>{const r=lerWkb(dv,o);o=r.fim;return r.geom.coordinates});
  const leitores={1:['Point',pt],2:['LineString',pts],3:['Polygon',aneis],4:['MultiPoint',filhos],5:['MultiLineString',filhos],6:['MultiPolygon',filhos]};
  if(!leitores[tipo])throw new Error('Tipo WKB não suportado: '+tipo);
  const [type,ler]=leitores[tipo];
  return {geom:{type,coordinates:ler()},fim:o};
}

// Percorre um R-tree do SQLite (tabela rtree_<tabela>_<coluna>_node) e devolve
// os ids cujas caixas cruzam [xmin,ymin,xmax,ymax]. lerNo(n) devolve o blob do nó n.
export async function buscarRtree(lerNo,[x0,y0,x1,y1]){
  const ids=[];
  async function descer(no,prof){
    const b=await lerNo(no),v=new DataView(b.buffer,b.byteOffset,b.byteLength);
    const nivel=prof??v.getUint16(0),n=v.getUint16(2),filhos=[];
    for(let i=0;i<n;i++){
      const o=4+24*i,id=Number(v.getBigInt64(o));
      if(v.getFloat32(o+8)<=x1&&v.getFloat32(o+12)>=x0&&v.getFloat32(o+16)<=y1&&v.getFloat32(o+20)>=y0){
        if(nivel===0)ids.push(id);else filhos.push(id);
      }
    }
    await Promise.all(filhos.map(f=>descer(f,nivel-1)));
  }
  await descer(1);
  return ids.sort((a,b)=>a-b);
}
