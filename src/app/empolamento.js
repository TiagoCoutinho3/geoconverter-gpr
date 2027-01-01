import './base.css';
import './topografia.css';
import {$} from './comum.js';
import {comCarregamento} from './loading.js';
import {calcularEmpolamento,PRESETS_SOLO} from '../engine/topografia/soils.js';

const num=(v,d=2)=>v==null||!Number.isFinite(v)?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});

$('solo').onchange=()=>{
  if($('solo').value==='custom')return;
  const p=PRESETS_SOLO[$('solo').value];
  $('empolamento').value=p.empolamento;
  $('contracao').value=p.contracao;
};

$('bCalcular').onclick=()=>comCarregamento($('bCalcular'),'Calculando volumes…',()=>{
  const r=calcularEmpolamento({
    volumeCorte:+$('corte').value,
    volumeAterro:+$('aterro').value,
    empolamento:+$('empolamento').value,
    contracao:+$('contracao').value,
  });
  $('resultado').innerHTML=`<section><h2>Resultado do cálculo</h2>
    <div class="indicadores">
      <div><b>${num(r.volumeSolto)} m³</b><span>corte em volume solto (transporte)</span></div>
      <div><b>${num(r.volumeCompactado)} m³</b><span>corte em volume compactado</span></div>
      <div><b>${num(r.materialNaturalAterro)} m³</b><span>material no solo natural necessário para o aterro</span></div>
      <div><b>${num(r.saldoSolto)} m³</b><span>saldo: corte solto menos necessidade do aterro</span></div>
    </div>
    <p class="aviso">${r.saldoSolto>=0?'Excedente possível de material, sujeito a perdas e padronização do fator.':'Déficit de material no balanço: pode haver necessidade de empréstimo.'}</p>
  </section>`;
  $('info').textContent='Cálculo concluído. Confira os fatores técnicos com o projeto executivo.';
});
