// Módulo para consultar custos de construção civil via API SIDRA do IBGE (SINAPI)
// Tabela 2296: Custo médio m² em moeda corrente e variações percentuais
// API: https://apisidra.ibge.gov.br/values/t/2296/n1/{uf}/v/{variavel}/p/{periodo}

const SIDRA_SINAPI_API='https://apisidra.ibge.gov.br/values';

// Cache em memória
const cache=new Map();

// Variáveis disponíveis na tabela 2296
const VARIAVEIS={
  CUSTO_MEDIO_M2:{id:9327,descricao:'Custo médio m² - moeda corrente'},
  CUSTO_MATERIAL:{id:9328,descricao:'Custo médio m² - componente material'},
  CUSTO_MAO_OBRA:{id:9329,descricao:'Custo médio m² - componente mão-de-obra'},
  VARIACAO_MES:{id:9333,descricao:'Variação percentual no mês'},
  VARIACAO_ANO:{id:9334,descricao:'Variação percentual no ano'},
  VARIACAO_12MESES:{id:9335,descricao:'Variação percentual em 12 meses'},
};

// Códigos IBGE das UFs
const UFS={
  '11':'Rondônia','12':'Acre','13':'Amazonas','14':'Roraima','15':'Pará','16':'Amapá','17':'Tocantins',
  '21':'Maranhão','22':'Piauí','23':'Ceará','24':'Rio Grande do Norte','25':'Paraíba','26':'Pernambuco','27':'Alagoas','28':'Sergipe','29':'Bahia',
  '31':'Minas Gerais','32':'Espírito Santo','33':'Rio de Janeiro','35':'São Paulo',
  '41':'Paraná','42':'Santa Catarina','43':'Rio Grande do Sul',
  '50':'Mato Grosso do Sul','51':'Mato Grosso','52':'Goiás','53':'Distrito Federal'
};

/**
 * Consulta custo médio do m² por UF via API SIDRA (SINAPI)
 * @param {string} codigoUF - Código IBGE da UF (2 dígitos)
 * @param {string} variavel - Chave da variável (ex: 'CUSTO_MEDIO_M2')
 * @param {string} periodo - Período no formato YYYYMM (ex: '202412') ou intervalo '202401-202412'
 * @returns {Promise<Object>} Dados do custo
 */
export async function consultarCustoM2(codigoUF,variavel='CUSTO_MEDIO_M2',periodo=null){
  const varInfo=VARIAVEIS[variavel];
  if(!varInfo){
    throw new Error(`Variável não encontrada: ${variavel}`);
  }
  
  // Se não especificado, usar último mês disponível
  if(!periodo){
    const agora=new Date();
    periodo=`${agora.getFullYear()}${String(agora.getMonth()+1).padStart(2,'0')}`;
  }
  
  const cacheKey=`sinapi_${codigoUF}_${variavel}_${periodo}`;
  if(cache.has(cacheKey)){
    return cache.get(cacheKey);
  }
  
  try{
    const url=`${SIDRA_SINAPI_API}/t/2296/n1/${codigoUF}/v/${varInfo.id}/p/${periodo}?formato=json`;
    const resp=await fetch(url);
    
    if(!resp.ok){
      throw new Error(`Erro na API SIDRA SINAPI: ${resp.status} ${resp.statusText}`);
    }
    
    const data=await resp.json();
    cache.set(cacheKey,data);
    return data;
  }catch(e){
    console.error(`Erro ao consultar SINAPI para UF ${codigoUF}:`,e);
    throw e;
  }
}

/**
 * Extrai o valor de custo da resposta da API SIDRA
 * @param {Object} data - Resposta da API SIDRA
 * @returns {number|null} Valor do custo ou null
 */
export function extrairCusto(data){
  if(!data||!data.length)return null;
  
  // Estrutura da API SIDRA: data[0].resultados[0].series[0].serie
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
 * Obtém custo médio do m² para uma UF (último mês disponível)
 * @param {string} codigoUF - Código IBGE da UF
 * @returns {Promise<Object>} Objeto com custos por componente
 */
export async function obterCustoM2UF(codigoUF){
  try{
    const [custoTotal,custoMaterial,custoMaoObra]=await Promise.all([
      consultarCustoM2(codigoUF,'CUSTO_MEDIO_M2'),
      consultarCustoM2(codigoUF,'CUSTO_MATERIAL'),
      consultarCustoM2(codigoUF,'CUSTO_MAO_OBRA')
    ]);
    
    return {
      uf:UFS[codigoUF]||codigoUF,
      codigoUF,
      custoTotal:extrairCusto(custoTotal),
      custoMaterial:extrairCusto(custoMaterial),
      custoMaoObra:extrairCusto(custoMaoObra),
      periodo:new Date().toISOString().slice(0,7), // YYYY-MM
      fonte:'SINAPI/IBGE'
    };
  }catch(e){
    console.error(`Erro ao obter custo m² para UF ${codigoUF}:`,e);
    return null;
  }
}

/**
 * Obtém custos para todas as UFs (útil para comparações)
 * @returns {Promise<Object>} Objeto com custos por UF
 */
export async function obterCustosTodasUFs(){
  const resultados={};
  
  for(const codigoUF of Object.keys(UFS)){
    try{
      const custo=await obterCustoM2UF(codigoUF);
      if(custo){
        resultados[codigoUF]=custo;
      }
    }catch(e){
      console.error(`Erro ao obter custo para UF ${codigoUF}:`,e);
    }
  }
  
  return resultados;
}
