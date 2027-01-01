export const PRESETS_SOLO={
  argila:{nome:'Argila',empolamento:25,contracao:10},
  areia:{nome:'Areia',empolamento:12,contracao:15},
  saibro:{nome:'Saibro',empolamento:20,contracao:12},
  rocha:{nome:'Rocha',empolamento:45,contracao:5},
};

export function calcularEmpolamento({volumeCorte=0,volumeAterro=0,empolamento=25,contracao=10}={}){
  const corte=Math.max(0,Number(volumeCorte)||0);
  const aterro=Math.max(0,Number(volumeAterro)||0);
  const emp=Math.max(0,(Number(empolamento)||0)/100);
  const ctr=Math.min(99,Math.max(0,(Number(contracao)||0)/100));
  const volumeSolto=corte*(1+emp);
  const volumeCompactado=corte*(1-ctr);
  const materialNaturalAterro=ctr>=1?0:aterro/(1-ctr);
  return{
    corte,
    aterro,
    volumeSolto,
    volumeCompactado,
    materialNaturalAterro,
    saldoSolto:volumeSolto-materialNaturalAterro,
  };
}
