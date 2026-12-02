import { CONVERSA_MIN } from '../lib/larguras';

/** Borda de arrastar entre duas colunas. `lado` diz onde a alça fica na coluna que ela mede:
 *  'dir' (a barra das conversas, que cresce para a direita) ou 'esq' (thread e gaveta, que crescem
 *  para a esquerda). Dois cliques voltam ao padrão; as setas do teclado andam 16 px. */
export default function Alca({ lado, largura, aoMudar, aoPadrao, rotulo }: {
  lado: 'dir' | 'esq';
  largura: number;
  aoMudar: (v: number, guardar?: boolean) => void;
  aoPadrao: () => void;
  rotulo: string;
}) {
  const sinal = lado === 'dir' ? 1 : -1;
  // O quanto a coluna ainda pode crescer sem a conversa aberta ficar estreita demais.
  const folga = () => {
    const c = document.querySelector<HTMLElement>('.conversas .conversa-aberta');
    return c ? Math.max(0, c.getBoundingClientRect().width - CONVERSA_MIN) : Infinity;
  };

  const arrastar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX, l0 = largura, max = l0 + folga();
    let ultimo = l0;
    const alvo = e.currentTarget;
    alvo.setPointerCapture(e.pointerId);
    document.body.classList.add('redimensionando');
    const mover = (ev: PointerEvent) => { ultimo = Math.min(max, l0 + sinal * (ev.clientX - x0)); aoMudar(ultimo, false); };
    const soltar = () => {
      alvo.removeEventListener('pointermove', mover);
      alvo.removeEventListener('pointerup', soltar);
      alvo.removeEventListener('pointercancel', soltar);
      document.body.classList.remove('redimensionando');
      aoMudar(ultimo, true);
    };
    alvo.addEventListener('pointermove', mover);
    alvo.addEventListener('pointerup', soltar);
    alvo.addEventListener('pointercancel', soltar);
  };

  const teclado = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0;
    if (!d) return;
    e.preventDefault();
    const n = largura + sinal * d;
    aoMudar(n > largura ? Math.min(n, largura + folga()) : n);
  };

  return (
    <div className={`alca alca-${lado}`} role="separator" aria-orientation="vertical" aria-label={rotulo}
      aria-valuenow={largura} tabIndex={0} title="Arraste para mudar a largura (dois cliques voltam ao padrão)"
      onPointerDown={arrastar} onDoubleClick={aoPadrao} onKeyDown={teclado} />
  );
}
