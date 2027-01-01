export async function comCarregamento(elemento,mensagem,acao){
  const botao=elemento.tagName==='BUTTON';
  const conteudoOriginal=botao?elemento.innerHTML:null;
  const desabilitadoOriginal=botao?elemento.disabled:null;
  const ariaBusyOriginal=elemento.getAttribute('aria-busy');
  elemento.setAttribute('aria-busy','true');
  if(botao)elemento.disabled=true;
  elemento.textContent=mensagem;

  try{
    await new Promise(resolve=>{
      let finalizado=false;
      const concluir=()=>{
        if(finalizado)return;
        finalizado=true;
        resolve();
      };
      const seguranca=setTimeout(concluir,100);
      if(typeof requestAnimationFrame==='function'){
        requestAnimationFrame(()=>setTimeout(()=>{
          clearTimeout(seguranca);
          concluir();
        },0));
      }
    });
    return await acao();
  }finally{
    if(botao){
      elemento.innerHTML=conteudoOriginal;
      elemento.disabled=desabilitadoOriginal;
    }
    if(ariaBusyOriginal==null)elemento.removeAttribute('aria-busy');
    else elemento.setAttribute('aria-busy',ariaBusyOriginal);
  }
}
