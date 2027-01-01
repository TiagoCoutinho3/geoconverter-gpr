import {geoParaUtm,utmParaGeo} from '../core/crs.js';

const fecharAnel=anel=>{
  if(!anel.length)return anel;
  const primeiro=anel[0],ultimo=anel[anel.length-1];
  return primeiro[0]===ultimo[0]&&primeiro[1]===ultimo[1]?anel:[...anel,primeiro];
};

export function areaAnel(anel){
  let area=0;
  for(let i=0;i<anel.length-1;i++)area+=anel[i][0]*anel[i+1][1]-anel[i+1][0]*anel[i][1];
  return Math.abs(area/2);
}

export function centroideAnel(anel){
  let x=0,y=0,area=0;
  for(let i=0;i<anel.length-1;i++){
    const c=anel[i][0]*anel[i+1][1]-anel[i+1][0]*anel[i][1];
    area+=c;x+=(anel[i][0]+anel[i+1][0])*c;y+=(anel[i][1]+anel[i+1][1])*c;
  }
  if(Math.abs(area)<1e-9)return[(Math.min(...anel.map(p=>p[0]))+Math.max(...anel.map(p=>p[0])))/2,(Math.min(...anel.map(p=>p[1]))+Math.max(...anel.map(p=>p[1])))/2];
  return[x/(3*area),y/(3*area)];
}

export function cliparAnelPorPlano(anel,normal,limite,positivo=true){
  const entrada=fecharAnel(anel);
  if(entrada.length<3)return [];
  const dentro=p=>{
    const lado=p[0]*normal[0]+p[1]*normal[1]>=limite;
    return positivo?lado:!lado;
  };
  const saida=[];
  for(let i=0;i<entrada.length;i++){
    const atual=entrada[i],anterior=entrada[(i+entrada.length-1)%entrada.length];
    const da=dentro(anterior),di=dentro(atual);
    if(di){
      if(!da){
        const va=anterior[0]*normal[0]+anterior[1]*normal[1];
        const vi=atual[0]*normal[0]+atual[1]*normal[1];
        const t=(limite-va)/(vi-va);
        saida.push([anterior[0]+t*(atual[0]-anterior[0]),anterior[1]+t*(atual[1]-anterior[1])]);
      }
      saida.push(atual);
    }else if(da){
      const va=anterior[0]*normal[0]+anterior[1]*normal[1];
      const vi=atual[0]*normal[0]+atual[1]*normal[1];
      const t=(limite-va)/(vi-va);
      saida.push([anterior[0]+t*(atual[0]-anterior[0]),anterior[1]+t*(atual[1]-anterior[1])]);
    }
  }
  const unica=[];
  for(const p of saida){if(!unica.length||Math.hypot(p[0]-unica.at(-1)[0],p[1]-unica.at(-1)[1])>1e-6)unica.push(p)}
  if(unica.length&&!(unica[0][0]===unica.at(-1)[0]&&unica[0][1]===unica.at(-1)[1]))unica.push(unica[0]);
  return unica.length>=4?unica:[];
}

export function cortePorArea(anel,areaAlvo,azimute){
  const theta=azimute*Math.PI/180;
  const normal=[Math.cos(theta),-Math.sin(theta)];
  const centro=centroideAnel(anel);
  const origem=centro[0]*normal[0]+centro[1]*normal[1];
  const projecoes=anel.map(p=>p[0]*normal[0]+p[1]*normal[1]);
  let minimo=Math.min(...projecoes),maximo=Math.max(...projecoes);
  const negativo=areaAlvo;
  let alto=maximo,baixo=minimo;
  for(let i=0;i<40;i++){
    const meio=(alto+baixo)/2;
    const ladoBaixo=cliparAnelPorPlano(anel,normal,meio,false);
    const area=areaAnel(ladoBaixo);
    if(area<negativo)baixo=meio;
    else alto=meio;
  }
  const limite=(alto+baixo)/2;
  const ladoBaixo=cliparAnelPorPlano(anel,normal,limite,false);
  const ladoAlto=cliparAnelPorPlano(anel,normal,limite,true);
  return{parcelas:[ladoBaixo,ladoAlto].filter(a=>a.length),limite,origem};
}

export function subdividirAnelUTM(anel,{modo='area',valor=1000,azimute=0}={}){
  let restante=fecharAnel(anel);
  const parcelas=[];
  const areaTotal=areaAnel(restante);
  if(!areaTotal||valor<=0)return parcelas;

  let alvo=modo==='count'?areaTotal/Math.max(1,Math.floor(valor)):modo==='percent'?areaTotal*(Math.min(100,Math.max(.1,valor))/100):Math.max(.1,valor);
  const totalCortes=modo==='count'?Math.max(1,Math.floor(valor)-1):0;
  if(modo==='count'){
    for(let i=0;i<totalCortes;i++){
      const restanteArea=areaAnel(restante);
      const esperado=restanteArea/(Math.floor(valor)-i);
      const corte=cortePorArea(restante,esperado,azimute);
      const positiva=corte.parcelas[0],negativa=corte.parcelas[1];
      if(!positiva?.length||!negativa?.length)break;
      parcelas.push(positiva);
      restante=negativa;
    }
    if(restante.length)parcelas.push(restante);
  }else{
    while(areaAnel(restante)>alvo*1.05&&parcelas.length<999){
      const corte=cortePorArea(restante,alvo,azimute);
      const positiva=corte.parcelas[0],negativa=corte.parcelas[1];
      if(!positiva?.length||!negativa?.length)break;
      parcelas.push(positiva);
      restante=negativa;
    }
    if(restante.length)parcelas.push(restante);
  }
  return parcelas;
}

export function subdividirPoligonoGeo(polygon,zona,opcoes){
  const paraUtm=geoParaUtm(zona),paraGeo=utmParaGeo(zona);
  const ring=polygon.type==='Polygon'?polygon.coordinates[0]:polygon.coordinates[0][0];
  const uRing=ring.map(p=>paraUtm(p));
  const parcelas=subdividirAnelUTM(uRing,opcoes);
  return parcelas.map(a=>({type:'Polygon',coordinates:[a.map(p=>paraGeo(p))]}));
}
