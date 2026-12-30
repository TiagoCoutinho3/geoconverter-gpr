import {area,centroide,pontoDentro} from '../geometry/polygon.js';

// Remove polígonos repetidos (mesma área e centroide, tolerância 0,5) e marca
// como `contorno` os que abraçam vários lotes (filhos somam >= 90% da área).
// Preenche `area` e `c` (centroide) em cada polígono.
export function analisarPoligonos(lista){
  const u=[];
  for(const e of lista){
    e.area=area(e.pts);e.c=centroide(e.pts);
    if(!u.some(o=>Math.abs(o.area-e.area)<0.5&&Math.hypot(o.c[0]-e.c[0],o.c[1]-e.c[1])<0.5))u.push(e);
  }
  for(const e of u){
    const f=u.filter(o=>o!==e&&o.area<e.area*0.95&&pontoDentro(o.c,e.pts));
    e.contorno=f.length>1&&f.reduce((t,o)=>t+o.area,0)>=e.area*0.9;
  }
  return u;
}
