import {defineConfig} from 'vite';

export default defineConfig({
  server:{
    proxy:{
      '/api/ibge-faces':{
        target:'https://geoftp.ibge.gov.br',
        changeOrigin:true,
        rewrite:path=>path.replace(/^\/api\/ibge-faces\//,'/recortes_para_fins_estatisticos/malha_de_setores_censitarios/censo_2022/base_de_faces_de_logradouros_versao_2022_censo_demografico/shp/'),
      },
    },
  },
  build:{
    rolldownOptions:{
      input:{
        central:'index.html',
        conversor:'conversor.html',
        'dxf-shp':'dxf-shp.html',
        memorial:'memorial.html',
        localizacao:'localizacao.html',
        regularizacao:'regularizacao.html',
        topografia:'topografia.html',
        'dividir-terreno':'dividir-terreno.html',
        empolamento:'empolamento.html',
        'plano-voo':'plano-voo.html',
        detalhador:'detalhador/index.html',
      },
    },
  },
});
