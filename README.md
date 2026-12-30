# geoconverter-gpr

Central de geoprocessamento do Grupo Porto Real. Hoje converte DXF em Shapefile no navegador, com mapa, quadro de áreas e edição da seleção.

## Comandos

Requer Node 22.12 ou mais recente.

```sh
npm install
npm run dev      # servidor local com recarga automática
npm test         # testes automáticos (Vitest)
npm run build    # gera a versão de produção em dist/
```

A Vercel roda `npm run build` e publica `dist/` (ver `vercel.json`).

## Estrutura

```
index.html              página (HTML da interface)
public/                 arquivos estáticos (logo)
src/app/                interface: mapa, seleção, botões, downloads
src/engine/             motor independente da interface
  readers/dxf.js        leitura de DXF em texto
  geometry/polygon.js   área, centroide, ponto dentro de polígono
  analysis/duplicates.js polígonos repetidos e contornos
  exporters/shp.js      escrita de SHP/SHX/DBF/PRJ
  core/crs.js           sistemas de coordenadas (SIRGAS 2000 / UTM)
tests/                  testes do motor
examples/               DXFs de exemplo
```

O código em `src/engine/` não usa DOM nem mapa, para poder ser reaproveitado em outros conversores, relatórios e aplicações.
