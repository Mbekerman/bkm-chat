import { useEffect, useState } from 'react';

/** Tema do site: Claro (padrão), Escuro ou Automático (segue o sistema). Guardado no navegador;
 *  o index.html já aplica antes de a página aparecer, para não piscar. */
export type Tema = 'claro' | 'escuro' | 'auto';
const CHAVE = 'bkm-chat-tema';

export function temaGuardado(): Tema {
  try { const t = localStorage.getItem(CHAVE); if (t === 'escuro' || t === 'auto') return t; } catch { /* sem armazenamento */ }
  return 'claro';
}

const escuroNoSistema = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;

export function aplicarTema(t: Tema = temaGuardado()) {
  const escuro = t === 'escuro' || (t === 'auto' && escuroNoSistema());
  document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? '#131314' : '#f8fafd');
}

export function useTema(): [Tema, (t: Tema) => void] {
  const [tema, setTema] = useState<Tema>(temaGuardado);
  useEffect(() => {
    aplicarTema(tema);
    if (tema !== 'auto') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const mudou = () => aplicarTema('auto');
    mq.addEventListener('change', mudou);
    return () => mq.removeEventListener('change', mudou);
  }, [tema]);
  // aplica na hora: o menu fecha (e este componente sai) logo depois da escolha
  const mudar = (t: Tema) => { try { localStorage.setItem(CHAVE, t); } catch { /* sem armazenamento */ } aplicarTema(t); setTema(t); };
  return [tema, mudar];
}
