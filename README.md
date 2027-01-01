# geoconverter

Central de geoprocessamento. Tudo roda no navegador.

- **Conversor de formatos** (`conversor.html`): DXF, SHP, KML, KMZ e GeoJSON entre si. DWG ainda não é suportado.
- **DXF para Shapefile** (`dxf-shp.html`): conversão com quadro de áreas, seleção e exclusão de partes do desenho.
- **Localização e viabilidade** (`localizacao.html`): consulta por raio em torno de ponto/terreno, por município ou pelo estado inteiro. Os modos territoriais filtram setores por `CD_MUN`/`CD_UF`, exibem os polígonos coloridos por renda e consultam indicadores municipais/estaduais na API SIDRA. Consultas estaduais podem levar mais tempo. CNEFE e Grade Estatística ainda não têm fonte integrada. Usa o GeoPackage nacional de setores do IBGE por HTTP Range (`src/app/ibge.js`); a renda por setor fica em `public/ibge/renda/<CD_MUN>.json`, gerada por `node scripts/ibge-renda.mjs`.
- **Memorial descritivo** (`memorial.html`): rascunho com vértices UTM, azimutes, distâncias, área, perímetro e confrontantes, em .docx e .csv.
- **Regularização** (`regularizacao.html`): mostra imóveis/lotes cadastrais da região (SIGEF/INCRA e CAR/SICAR via WFS público) ao clicar num ponto, enviar um polígono (DXF/SHP/GeoJSON/KML) ou selecionar um município/estado. As consultas territoriais filtram os imóveis pelo código IBGE ou pela camada da UF e desenham os resultados no mapa. A tabela é paginada para facilitar a inspeção de conjuntos grandes. Exibe matrícula, código, status, área e município quando disponíveis; a disponibilidade depende dos serviços WFS.
- **Topografia** (`topografia.html`): hub da seção técnica com 8 módulos. Nesta fase estão implementados **Dividir terreno por área** (polígono por arquivo ou desenho, divisão por área/percentual/lotes iguais e exportação GeoJSON/KML/DXF/CSV), **Empolamento e compactação** (presets de solos e balanço de volumes) e **Plano de voo** (presets de drones, GSD, sobreposições, estimativas e exportação de rota). Curvas de nível, curvas de pontos, memorial de terraplenagem, implantação georreferenciada e IBGE-PPP permanecem em breve.

## Organização

- `src/app/`: interface de cada página.
- `src/engine/`: motor independente da interface. O modelo de troca é um GeoJSON `FeatureCollection` em WGS84 (`core/feature.js`).
  - `readers/`: leitura de DXF, SHP, KML/KMZ e GeoJSON (`readers/index.js` escolhe pelo nome do arquivo).
  - `exporters/` e `converters/`: gravação em cada formato.
  - `identification/lot.js`: identificação preliminar de lotes (polígono + texto interno). Pode ser substituída por uma versão mais completa.
  - `reports/memorial.js`: vértices, azimutes (norte da quadrícula), distâncias e confrontantes.

## Comandos

Requer Node 22.12 ou mais recente.

```sh
npm install
npm run dev      # servidor local com recarga automática
npm test         # testes automáticos (Vitest)
npm run build    # gera a versão de produção em dist/
```

As Faces de Logradouros do IBGE são buscadas sob demanda por UF e filtradas para o município escolhido. A leitura e conversão para GeoJSON usam `shpjs`, já incluído nas dependências. O Vite e a Vercel encaminham os ZIPs ao servidor geoftp do IBGE; não é necessário gerar nem publicar arquivos municipais.

A Vercel roda `npm run build` e publica `dist/` (ver `vercel.json`).

## Estrutura

```
index.html              página (HTML da interface)
public/                 arquivos estáticos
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
