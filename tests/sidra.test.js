import {afterEach,describe,expect,it,vi} from 'vitest';
import {obterContextoSocioeconomicoUF} from '../src/app/sidra.js';

describe('SIDRA por UF',()=>{
  afterEach(()=>vi.unstubAllGlobals());

  it('consulta os agregados usando a localidade estadual N3',async()=>{
    const fetchMock=vi.fn(async()=>({ok:true,json:async()=>[]}));
    vi.stubGlobal('fetch',fetchMock);
    await obterContextoSocioeconomicoUF(33);
    expect(fetchMock).toHaveBeenCalledTimes(6);
    for(const [url] of fetchMock.mock.calls){
      expect(new URL(url).searchParams.get('localidades')).toBe('N3[33]');
    }
  });
});
