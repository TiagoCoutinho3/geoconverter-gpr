import {describe,it,expect,vi} from 'vitest';
import {comCarregamento} from '../src/app/loading.js';

function elemento(tagName,conteudo){
  const atributos=new Map();
  return{
    tagName,
    innerHTML:conteudo,
    textContent:conteudo,
    disabled:false,
    getAttribute:nome=>atributos.get(nome)??null,
    setAttribute:(nome,valor)=>atributos.set(nome,String(valor)),
    removeAttribute:nome=>atributos.delete(nome),
  };
}

describe('comCarregamento',()=>{
  it('marca e desabilita o botão durante a operação e restaura seu estado',async()=>{
    const botao=elemento('BUTTON','Buscar');
    const operacao=vi.fn(async()=>{
      expect(botao.getAttribute('aria-busy')).toBe('true');
      expect(botao.disabled).toBe(true);
      expect(botao.textContent).toBe('Consultando…');
      return 42;
    });
    await expect(comCarregamento(botao,'Consultando…',operacao)).resolves.toBe(42);
    expect(operacao).toHaveBeenCalledOnce();
    expect(botao.getAttribute('aria-busy')).toBeNull();
    expect(botao.disabled).toBe(false);
    expect(botao.innerHTML).toBe('Buscar');
  });

  it('limpa o estado de carregamento após uma falha sem ocultar a exceção',async()=>{
    const botao=elemento('BUTTON','Gerar');
    const erro=new Error('falha no processamento');
    await expect(comCarregamento(botao,'Gerando…',async()=>{throw erro})).rejects.toBe(erro);
    expect(botao.getAttribute('aria-busy')).toBeNull();
    expect(botao.disabled).toBe(false);
    expect(botao.innerHTML).toBe('Gerar');
  });

  it('mantém a mensagem final do elemento de status',async()=>{
    const status=elemento('P','Pronto');
    await comCarregamento(status,'Lendo arquivo…',async()=>{status.textContent='Arquivo carregado'});
    expect(status.textContent).toBe('Arquivo carregado');
    expect(status.getAttribute('aria-busy')).toBeNull();
  });
});
