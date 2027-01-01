import {defineConfig} from 'vite';

export default defineConfig({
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
