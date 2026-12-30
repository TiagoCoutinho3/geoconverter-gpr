// Identificação preliminar de lotes: polígonos fechados (sem repetidos nem contornos de quadra),
// nomeados pelos textos dentro deles. Coordenadas em UTM.
import {analisarPoligonos} from '../analysis/duplicates.js';
import {pontoDentro} from '../geometry/polygon.js';

const medida=/^[\d\s.,]+\s*(m|m2|m²|ha)?$|m²|m2\b/i;

export function identificarLotes(poligonos,textos,{areaMinima=1}={}){
  const u=analisarPoligonos(poligonos.map(p=>({...p}))).filter(p=>p.area>=areaMinima);
  const lotes=u.filter(p=>!p.contorno),quadras=u.filter(p=>p.contorno);
  const dentro=(t,p)=>pontoDentro(t.pt,p.pts);
  const rotulos=p=>textos.filter(t=>dentro(t,p)&&!medida.test(t.texto.trim())).map(t=>t.texto.trim()).filter(Boolean);
  return lotes.map((l,i)=>{
    const q=quadras.filter(q=>pontoDentro(l.c,q.pts)).sort((a,b)=>a.area-b.area)[0];
    const rq=q?textos.filter(t=>dentro(t,q)&&!lotes.some(o=>dentro(t,o))&&!medida.test(t.texto.trim())).map(t=>t.texto.trim()):[];
    const nomes=l.texto?[l.texto.trim()]:rotulos(l);
    const nome=[...new Set([...rq,...nomes])].join(' – ')||`Polígono ${i+1}`;
    return{id:i,nome,pts:l.pts,area:l.area,c:l.c};
  });
}

// Textos fora dos polígonos dados (normalmente os lotes): candidatos a nomes de logradouro.
export function textosLivres(poligonos,textos){
  return textos.filter(t=>t.texto.trim()&&!medida.test(t.texto.trim())&&!poligonos.some(p=>pontoDentro(t.pt,p.pts)));
}
