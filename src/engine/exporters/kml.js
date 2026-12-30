import JSZip from 'jszip';
import {feicoesSimples,textoDe,camadaDe} from '../core/feature.js';

const esc=s=>String(s).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
const coords=c=>c.map(p=>`${+p[0].toFixed(9)},${+p[1].toFixed(9)}`).join(' ');
function geom(g){
  if(g.type==='Point')return`<Point><coordinates>${coords([g.coordinates])}</coordinates></Point>`;
  if(g.type==='LineString')return`<LineString><coordinates>${coords(g.coordinates)}</coordinates></LineString>`;
  const [ext,...int]=g.coordinates;
  return`<Polygon><outerBoundaryIs><LinearRing><coordinates>${coords(ext)}</coordinates></LinearRing></outerBoundaryIs>`
    +int.map(r=>`<innerBoundaryIs><LinearRing><coordinates>${coords(r)}</coordinates></LinearRing></innerBoundaryIs>`).join('')+'</Polygon>';
}

// FeatureCollection WGS84 -> KML, uma pasta por camada.
export function kml(fc,nome='Exportado'){
  const pastas=new Map();
  for(const f of feicoesSimples(fc)){
    const c=camadaDe(f.properties)||'Feições';
    if(!pastas.has(c))pastas.set(c,[]);
    const ext=Object.entries(f.properties||{}).filter(([,v])=>v!==null&&typeof v!=='object')
      .map(([k,v])=>`<Data name="${esc(k)}"><value>${esc(v)}</value></Data>`).join('');
    pastas.get(c).push(`<Placemark><name>${esc(textoDe(f.properties))}</name><styleUrl>#${f.geometry.type==='Polygon'?'pol':'lin'}</styleUrl>${ext?`<ExtendedData>${ext}</ExtendedData>`:''}${geom(f.geometry)}</Placemark>`);
  }
  return`<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(nome)}</name>
<Style id="pol"><LineStyle><color>ff00d4ff</color><width>2</width></LineStyle><PolyStyle><color>4000d4ff</color></PolyStyle></Style>
<Style id="lin"><LineStyle><color>ff365aff</color><width>2</width></LineStyle></Style>
${[...pastas].map(([c,p])=>`<Folder><name>${esc(c)}</name>${p.join('')}</Folder>`).join('\n')}
</Document></kml>`;
}

export async function kmz(fc,nome){
  const z=new JSZip();z.file('doc.kml',kml(fc,nome));
  return z.generateAsync({type:'uint8array',compression:'DEFLATE'});
}
