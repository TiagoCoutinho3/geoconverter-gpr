import {describe,it,expect} from 'vitest';
import {areaAnel,subdividirAnelUTM,centroideAnel} from '../src/engine/topografia/geometry.js';
import {calcularEmpolamento,PRESETS_SOLO} from '../src/engine/topografia/soils.js';
import {calcularPlanoVoo,PRESETS_DRONE} from '../src/engine/topografia/flight.js';

describe('topografia: subdivisão de terreno',()=>{
  const quadrado=[[0,0],[100,0],[100,100],[0,100],[0,0]];

  it('divide um quadrado em lotes iguais com área total preservada',()=>{
    const parcelas=subdividirAnelUTM(quadrado,{modo:'count',valor:4,azimute:90});
    expect(parcelas).toHaveLength(4);
    const areas=parcelas.map(areaAnel);
    areas.forEach(area=>expect(area).toBeCloseTo(2500,2));
    expect(areas.reduce((a,b)=>a+b,0)).toBeCloseTo(10000,2);
  });

  it('divide por área alvo sem perder a área do terreno',()=>{
    const parcelas=subdividirAnelUTM(quadrado,{modo:'area',valor:3000,azimute:0});
    expect(parcelas.length).toBeGreaterThanOrEqual(2);
    const areas=parcelas.map(areaAnel);
    expect(areas.reduce((a,b)=>a+b,0)).toBeCloseTo(10000,2);
    expect(areas[0]).toBeGreaterThan(2900);
  });

  it('calcula centroide simples',()=>{
    expect(centroideAnel(quadrado)).toEqual([50,50]);
  });
});

describe('topografia: empolamento e compactação',()=>{
  it('calcula volumes soltos e compactados',()=>{
    const r=calcularEmpolamento({volumeCorte:1000,volumeAterro:800,empolamento:25,contracao:10});
    expect(r.volumeSolto).toBe(1250);
    expect(r.volumeCompactado).toBe(900);
    expect(r.materialNaturalAterro).toBeCloseTo(888.888,2);
    expect(r.saldoSolto).toBeCloseTo(361.111,2);
  });

  it('possui presets técnicos',()=>{
    expect(PRESETS_SOLO.argila.empolamento).toBe(25);
    expect(PRESETS_SOLO.rocha.empolamento).toBe(45);
  });
});

describe('topografia: plano de voo',()=>{
  it('calcula GSD e espaçamento para o Mavic 3 Enterprise',()=>{
    const r=calcularPlanoVoo({...PRESETS_DRONE.mavic3e,altitudeM:120,frontalPct:80,lateralPct:70,areaM2:10000});
    expect(r.gsdCm).toBeGreaterThan(0);
    expect(r.pegadaLargura).toBeGreaterThan(r.pegadaAltura);
    expect(r.espacamentoLinhas).toBeGreaterThan(0);
    expect(r.espacamentoFotos).toBeGreaterThan(0);
    expect(r.fotos).toBeGreaterThan(0);
    expect(r.tempoMin).toBeGreaterThan(0);
  });
});
