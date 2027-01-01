// Módulo para consultar dados socioeconômicos via API SIDRA do IBGE
// API v3: https://servicodados.ibge.gov.br/api/v3/agregados/{id}/periodos/{periodo}/variaveis/{var}?localidades={mun}

const SIDRA_API='https://servicodados.ibge.gov.br/api/v3/agregados';

// Cache em memória para evitar requisições repetidas
const cache=new Map();

// Agregados do Censo 2022 - usando IDs corretos da API SIDRA v3
const AGREGADOS={
  // Tabela 4711: Domicílios recenseados, por espécie
  DOMICILIOS_TOTAL:{id:4711,variavel:617,classificacao:3,categoria:59993,descricao:'Total de domicílios'},
  DOMICILIOS_PARTICULARES:{id:4711,variavel:617,classificacao:3,categoria:9697,descricao:'Domicílios particulares'},
  DOMICILIOS_PARTICULARES_PERMANENTES:{id:4711,variavel:617,classificacao:3,categoria:2504,descricao:'Domicílios particulares permanentes'},
  DOMICILIOS_OCUPADOS:{id:4711,variavel:617,classificacao:3,categoria:59998,descricao:'Domicílios particulares ocupados'},
  DOMICILIOS_VAGOS:{id:4711,variavel:617,classificacao:3,categoria:60002,descricao:'Domicílios particulares vagos'},
  DOMICILIOS_OCASIONAL:{id:4711,variavel:617,classificacao:3,categoria:60003,descricao:'Domicílios de uso ocasional'},
  DOMICILIOS_IMPROVISADOS:{id:4711,variavel:617,classificacao:3,categoria:2505,descricao:'Domicílios particulares improvisados'},
  DOMICILIOS_COLETIVOS:{id:4711,variavel:617,classificacao:3,categoria:103995,descricao:'Domicílios coletivos'},
  
  // Tabela 4712: Domicílios particulares permanentes ocupados (moradores e média)
  MORADORES_OCUPADOS:{id:4712,variavel:382,descricao:'Moradores em domicílios ocupados'},
  MEDIA_MORADORES:{id:4712,variavel:5930,descricao:'Média de moradores por domicílio'},
};

/**
 * Consulta um agregado específico do IBGE SIDRA
 * @param {string} agregadoKey - Chave do agregado (ex: 'DOMICILIOS_OCUPADOS')
 * @param {string} codigoMunicipio - Código IBGE do município (7 dígitos)
 * @param {number} ano - Ano dos dados (padrão: 2022)
 * @returns {Promise<Object>} Dados do agregado
 */
export async function consultarAgregado(agregadoKey,codigoMunicipio,ano=2022){
  const agregado=AGREGADOS[agregadoKey];
  if(!agregado){
    throw new Error(`Agregado não encontrado: ${agregadoKey}`);
  }
  
  const cacheKey=`${agregadoKey}_${codigoMunicipio}_${ano}`;
  if(cache.has(cacheKey)){
    return cache.get(cacheKey);
  }
  
  try{
    // API v3: /agregados/{id}/periodos/{periodo}/variaveis/{var}?localidades={mun}
    let url=`${SIDRA_API}/${agregado.id}/periodos/${ano}/variaveis/${agregado.variavel}?localidades=${codigoMunicipio}&formato=json`;
    
    // Adicionar classificação se especificada
    if(agregado.classificacao&&agregado.categoria){
      url+=`&classificacao=${agregado.classificacao}[${agregado.categoria}]`;
    }
    
    const resp=await fetch(url);
    
    if(!resp.ok){
      throw new Error(`Erro na API SIDRA: ${resp.status} ${resp.statusText}`);
    }
    
    const data=await resp.json();
    cache.set(cacheKey,data);
    return data;
  }catch(e){
    console.error(`Erro ao consultar agregado ${agregadoKey}:`,e);
    throw e;
  }
}

/**
 * Extrai o valor de um agregado da resposta da API SIDRA
 * @param {Object} data - Resposta da API SIDRA
 * @returns {number|null} Valor numérico ou null se não disponível
 */
export function extrairValor(data){
  if(!data||!data.length)return null;
  
  // API v2 retorna array com estrutura diferente
  // Tentar diferentes estruturas possíveis
  
  // Estrutura 1: data[0].resultados[0].series[0].serie (API v3)
  let serie=data[0]?.resultados?.[0]?.series?.[0]?.serie;
  if(serie){
    const valores=Object.values(serie);
    if(valores.length){
      const valor=valores[0];
      return typeof valor==='number'?valor:parseFloat(valor)||null;
    }
  }
  
  // Estrutura 2: data[0].resultados[0].dados (API v2)
  const dados=data[0]?.resultados?.[0]?.dados;
  if(dados&&dados.length){
    // Pegar o primeiro valor numérico disponível
    for(const item of dados){
      if(typeof item==='number')return item;
      if(typeof item==='string'&&item!=='-'){
        const parsed=parseFloat(item);
        if(!isNaN(parsed))return parsed;
      }
    }
  }
  
  // Estrutura 3: data[0].resultados[0].serie
  const serie2=data[0]?.resultados?.[0]?.serie;
  if(serie2){
    const valores=Object.values(serie2);
    if(valores.length){
      const valor=valores[0];
      return typeof valor==='number'?valor:parseFloat(valor)||null;
    }
  }
  
  return null;
}

/**
 * Consulta múltiplos agregados para um município
 * @param {string} codigoMunicipio - Código IBGE do município
 * @param {string[]} agregados - Array de chaves de agregados
 * @param {number} ano - Ano dos dados
 * @returns {Promise<Object>} Objeto com os dados de cada agregado
 */
export async function consultarMultiplosAgregados(codigoMunicipio,agregados,ano=2022){
  const resultados={};
  
  for(const agregadoKey of agregados){
    try{
      const data=await consultarAgregado(agregadoKey,codigoMunicipio,ano);
      resultados[agregadoKey]={
        descricao:AGREGADOS[agregadoKey].descricao,
        valor:extrairValor(data),
        dados:data
      };
    }catch(e){
      console.error(`Erro ao consultar ${agregadoKey}:`,e);
      resultados[agregadoKey]={
        descricao:AGREGADOS[agregadoKey].descricao,
        valor:null,
        erro:e.message
      };
    }
  }
  
  return resultados;
}

async function obterContextoSocioeconomicoLocalidade(localidade){
  const agregados=['DOMICILIOS_TOTAL','DOMICILIOS_OCUPADOS','DOMICILIOS_VAGOS','DOMICILIOS_OCASIONAL','MORADORES_OCUPADOS','MEDIA_MORADORES'];
  const dados=await consultarMultiplosAgregados(localidade,agregados);
  
  // Calcular indicadores derivados
  const total=dados.DOMICILIOS_TOTAL?.valor||0;
  const ocupados=dados.DOMICILIOS_OCUPADOS?.valor||0;
  const vagos=dados.DOMICILIOS_VAGOS?.valor||0;
  const ocasional=dados.DOMICILIOS_OCASIONAL?.valor||0;
  const moradores=dados.MORADORES_OCUPADOS?.valor||0;
  const mediaMoradores=dados.MEDIA_MORADORES?.valor||null;
  
  return {
    ...dados,
    indicadores:{
      taxaVacanciaMunicipal:total>0?((vagos+ocasional)/total)*100:null,
      totalDomicilios:total,
      ocupados,
      vagos,
      ocasional,
      moradores,
      mediaMoradores,
      densidadeDomiciliar:ocupados>0?moradores/ocupados:null
    }
  };
}

/**
 * Obtém contexto socioeconômico completo de um município.
 * @param {string} codigoMunicipio - Código IBGE do município
 * @returns {Promise<Object>} Contexto socioeconômico
 */
export function obterContextoSocioeconomico(codigoMunicipio){
  return obterContextoSocioeconomicoLocalidade(codigoMunicipio);
}

/**
 * Obtém contexto socioeconômico completo de uma UF.
 * @param {string|number} codigoUF - Código IBGE da UF (2 dígitos)
 * @returns {Promise<Object>} Contexto socioeconômico
 */
export function obterContextoSocioeconomicoUF(codigoUF){
  return obterContextoSocioeconomicoLocalidade(`N3[${codigoUF}]`);
}
