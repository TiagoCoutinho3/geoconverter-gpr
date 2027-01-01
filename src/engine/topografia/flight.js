export const PRESETS_DRONE={
  mavic3e:{nome:'Mavic 3 Enterprise',larguraSensorMm:17.3,alturaSensorMm:13,larguraImagemPx:5280,alturaImagemPx:3956,focalMm:12.29,velocidadeMs:8},
  phantom4rtk:{nome:'DJI Phantom 4 RTK',larguraSensorMm:13.2,alturaSensorMm:8.8,larguraImagemPx:5472,alturaImagemPx:3648,focalMm:8.8,velocidadeMs:7},
  matrice350p1:{nome:'DJI Matrice 350 RTK / P1',larguraSensorMm:35.9,alturaSensorMm:24,larguraImagemPx:8192,alturaImagemPx:5460,focalMm:35,velocidadeMs:8},
};

export function calcularPlanoVoo({
  larguraSensorMm,alturaSensorMm,larguraImagemPx,alturaImagemPx,focalMm,
  altitudeM=100,frontalPct=80,lateralPct=70,areaM2=0,velocidadeMs=8,
}={}){
  const gsdM=(Number(larguraSensorMm)/Number(larguraImagemPx))*Number(altitudeM)/(Number(focalMm)/1000);
  const pegadaLargura=gsdM*Number(larguraImagemPx);
  const pegadaAltura=gsdM*Number(alturaImagemPx);
  const espacamentoLinhas=Math.max(.1,pegadaLargura*(1-Math.max(0,Math.min(95,Number(lateralPct)||0))/100));
  const espacamentoFotos=Math.max(.1,pegadaAltura*(1-Math.max(0,Math.min(95,Number(frontalPct)||0))/100));
  const area=Math.max(0,Number(areaM2)||0);
  const distancia=area>0?area/Math.max(.1,espacamentoLinhas)*1.08:0;
  const fotos=area>0&&espacamentoFotos>0?Math.ceil(distancia/espacamentoFotos):0;
  const tempoMin=velocidadeMs>0&&distancia>0?distancia/Number(velocidadeMs)/60:0;
  return{
    gsdCm:gsdM*100,
    pegadaLargura,
    pegadaAltura,
    espacamentoLinhas,
    espacamentoFotos,
    distancia,
    fotos,
    tempoMin,
  };
}

export function pontoDentroAnel(ponto,anel){
  const [x,y]=ponto;
  let dentro=false;
  for(let i=0,j=anel.length-1;i<anel.length;j=i++){
    const [xi,yi]=anel[i],[xj,yj]=anel[j];
    if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)dentro=!dentro;
  }
  return dentro;
}

export function gerarRotaVarreduraUTM(anel,espacamento){
  if(!anel?.length||espacamento<=0)return[];
  const ys=anel.map(p=>p[1]),xs=anel.map(p=>p[0]);
  let yMin=Math.min(...ys),yMax=Math.max(...ys),xMin=Math.min(...xs),xMax=Math.max(...xs);
  const largura=xMax-xMin;
  if(!largura)return[];
  const pontos=[];
  let linha=0;
  for(let y=yMin+espacamento/2;y<=yMax;y+=espacamento){
    const cortes=[];
    for(let i=0,j=anel.length-1;i<anel.length;j=i++){
      const [xa,ya]=anel[j],[xb,yb]=anel[i];
      if((ya>y)!==(yb>y)){
        cortes.push(xa+(y-ya)*(xb-xa)/(yb-ya));
      }
    }
    cortes.sort((a,b)=>a-b);
    if(cortes.length<2)continue;
    for(let i=0;i<cortes.length-1;i+=2){
      const a=[cortes[i],y],b=[cortes[i+1],y];
      if(linha%2===0)pontos.push(a,b);
      else pontos.push(b,a);
      linha++;
    }
  }
  return pontos;
}
