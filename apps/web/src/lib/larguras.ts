import { useCallback, useState } from 'react';

/** Larguras das colunas da tela (barra das conversas, thread e gaveta da direita), arrastadas
 *  pela borda e guardadas no navegador (`bkm-chat-larguras`). A conversa aberta fica com o resto. */
export type Coluna = 'lista' | 'fio' | 'gaveta';

export const LARGURA: Record<Coluna, { padrao: number; min: number; max: number }> = {
  lista: { padrao: 340, min: 240, max: 640 },
  fio: { padrao: 380, min: 300, max: 800 },
  gaveta: { padrao: 380, min: 300, max: 800 },
};
/** A conversa aberta nunca fica mais estreita que isso ao arrastar uma coluna. */
export const CONVERSA_MIN = 360;

const CHAVE = 'bkm-chat-larguras';
function ler(): Partial<Record<Coluna, number>> {
  try { return JSON.parse(localStorage.getItem(CHAVE) || '{}') ?? {}; } catch { return {}; }
}
function gravar(col: Coluna, v: number | null) {
  try {
    const g = ler();
    if (v == null) delete g[col]; else g[col] = v;
    localStorage.setItem(CHAVE, JSON.stringify(g));
  } catch { /* sem armazenamento: vale só nesta página */ }
}
export const limitar = (col: Coluna, v: number) => Math.round(Math.min(LARGURA[col].max, Math.max(LARGURA[col].min, v)));

export function useLargura(col: Coluna): [number, (v: number, guardar?: boolean) => void, () => void] {
  const [l, setL] = useState(() => {
    const g = ler()[col];
    return typeof g === 'number' ? limitar(col, g) : LARGURA[col].padrao;
  });
  const mudar = useCallback((v: number, guardar = true) => {
    const n = limitar(col, v);
    setL(n);
    if (guardar) gravar(col, n);
  }, [col]);
  const padrao = useCallback(() => { setL(LARGURA[col].padrao); gravar(col, null); }, [col]);
  return [l, mudar, padrao];
}
