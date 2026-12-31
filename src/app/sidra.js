// Módulo para consultar dados socioeconômicos via API SIDRA do IBGE
// API: https://servicodados.ibge.gov.br/api/v3/agregados/{id}/periodos/{ano}/variaveis/{var}/localidades/{mun}

const SIDRA_API='https://servicodados.ibge.gov.br/api/v3/agregados';

// Cache em memória para evitar requisições repetidas
const cache=new Map();

// Agregados prioritários do IBGE SIDRA
// IDs baseados na documentação do IBGE
const AGREGADOS={
  // Censo 2022 - Domicílios
  DOMICILIOS_OCUPADOS:{id:4714,variavel:93,descricao:'Domicílios particulares ocupados'},
  DOMICILIOS_VAGOS:{id:4714,variavel:94,descricao:'Domicílios particulares vagos'},
  DOMICILIOS_OCASIONAL:{id:4714,variavel:95,descricao:'Domicílios particulares de uso ocasional'},
  
  // Censo 2022 - Rendimento
  RENDIMENTO_MEDIO:{id:4714,variavel:96,descricao:'Rendimento médio mensal do responsável'},
  
  // Censo 2022 - Alfabetização
  ALFABETIZACAO:{id:4714,variavel:97,descricao:'Taxa de alfabetização'},
  
  // Censo 2022 - Condições de moradia
  AGUA_ENCANADA:{id:4714,variavel:98,descricao:'Domicílios com água encanada'},
  ESGOTO:{id:4714,variavel:99,descricao:'Domicílios com esgoto'},
  COLETA_LIXO:{id:4714,variavel:100,descricao:'Domicílios com coleta de lixo'},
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
    const url=`${SIDRA_API}/${agregado.id}/periodos/${ano}/variaveis/${agregado.variavel}/localidades/${codigoMunicipio}?formato=json`;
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
  
  // A estrutura da API SIDRA varia, mas geralmente tem dados[0].resultados[0].series[0].serie
  const resultados=data[0]?.resultados;
  if(!resultados||!resultados.length)return null;
  
  const serie=resultados[0]?.series?.[0]?.serie;
  if(!serie)return null;
  
  // Pegar o primeiro valor disponível
  const valores=Object.values(serie);
  if(!valores.length)return null;
  
  const valor=valores[0];
  return typeof valor==='number'?valor:parseFloat(valor)||null;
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

/**
 * Obtém contexto socioeconômico completo de um município
 * @param {string} codigoMunicipio - Código IBGE do município
 * @returns {Promise<Object>} Contexto socioeconômico
 */
export async function obterContextoSocioeconomico(codigoMunicipio){
  const agregados=['DOMICILIOS_OCUPADOS','DOMICILIOS_VAGOS','DOMICILIOS_OCASIONAL','RENDIMENTO_MEDIO','ALFABETIZACAO'];
  const dados=await consultarMultiplosAgregados(codigoMunicipio,agregados);
  
  // Calcular indicadores derivados
  const ocupados=dados.DOMICILIOS_OCUPADOS?.valor||0;
  const vagos=dados.DOMICILIOS_VAGOS?.valor||0;
  const ocasional=dados.DOMICILIOS_OCASIONAL?.valor||0;
  const total=ocupados+vagos+ocasional;
  
  return {
    ...dados,
    indicadores:{
      taxaVacanciaMunicipal:total>0?((vagos+ocasional)/total)*100:null,
      totalDomicilios:total,
      ocupados,
      vagos,
      ocasional
    }
  };
}
