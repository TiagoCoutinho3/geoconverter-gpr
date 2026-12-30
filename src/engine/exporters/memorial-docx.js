import {Document,Packer,Paragraph,TextRun,Table,TableRow,TableCell,WidthType,AlignmentType,HeadingLevel} from 'docx';
import {textoMemorial,gms,num} from '../reports/memorial.js';

const cel=(t,neg)=>new TableCell({children:[new Paragraph({children:[new TextRun({text:t,bold:neg,size:18})]})]});

function secao(m,zona){
  const [titulo,resumo,descricao,rodape]=textoMemorial(m,zona);
  const linhas=[new TableRow({tableHeader:true,children:['De','Para','Coordenada N (m)','Coordenada E (m)','Azimute','Distância (m)','Confrontante'].map(t=>cel(t,true))})];
  m.lados.forEach(l=>{const v=m.vertices[l.de];linhas.push(new TableRow({children:[v.nome,m.vertices[l.para].nome,num(v.n,3),num(v.e,3),gms(l.azimute),num(l.distancia,2),l.confrontante.nome].map(t=>cel(t))}))});
  return{children:[
    new Paragraph({text:'MEMORIAL DESCRITIVO (PRELIMINAR)',heading:HeadingLevel.HEADING_1,alignment:AlignmentType.CENTER}),
    new Paragraph({text:titulo,heading:HeadingLevel.HEADING_2}),
    new Paragraph({text:resumo,spacing:{after:200}}),
    new Paragraph({text:descricao,alignment:AlignmentType.JUSTIFIED,spacing:{after:200}}),
    new Paragraph({text:rodape,alignment:AlignmentType.JUSTIFIED,spacing:{after:200}}),
    new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:linhas}),
  ]};
}

// Um memorial por página.
export const documentoMemorial=(memoriais,zona)=>new Document({creator:'Grupo Porto Real',title:'Memorial descritivo',sections:memoriais.map(m=>secao(m,zona))});
export const docxMemorial=(memoriais,zona)=>Packer.toBlob(documentoMemorial(memoriais,zona));
export const docxMemorialBuffer=(memoriais,zona)=>Packer.toBuffer(documentoMemorial(memoriais,zona));
