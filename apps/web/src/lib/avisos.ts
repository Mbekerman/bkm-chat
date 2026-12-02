import { useEffect, useRef, useState } from 'react';
import type { Conversa } from './chat';

/** Avisos de mensagem nova enquanto o BKM Chat está aberto numa aba: som, aviso do navegador e o
 *  número de conversas não lidas no título da aba. Com o site fechado não há aviso (isso vem com o PWA).
 *  Cada conversa escolhe Todas, Só menções ou Nenhum (chat.membros.avisos); som e aviso do navegador
 *  são escolhas deste navegador. */

export interface PrefsAvisos { som: boolean; navegador: boolean }
const CHAVE = 'bkm-chat-avisos';
const PADRAO: PrefsAvisos = { som: true, navegador: true };

function lerPrefs(): PrefsAvisos {
  try { return { ...PADRAO, ...JSON.parse(localStorage.getItem(CHAVE) ?? '{}') }; } catch { return PADRAO; }
}
const ouvintes = new Set<(p: PrefsAvisos) => void>();
let prefs = lerPrefs();
export function mudarPrefs(p: Partial<PrefsAvisos>) {
  prefs = { ...prefs, ...p };
  try { localStorage.setItem(CHAVE, JSON.stringify(prefs)); } catch { /* sem armazenamento: vale só nesta visita */ }
  ouvintes.forEach((f) => f(prefs));
}
export function usePrefsAvisos(): PrefsAvisos {
  const [p, setP] = useState(prefs);
  useEffect(() => { ouvintes.add(setP); return () => { ouvintes.delete(setP); }; }, []);
  return p;
}

export type PermissaoNavegador = 'sem-suporte' | NotificationPermission;
export const permissaoNavegador = (): PermissaoNavegador => (typeof Notification === 'undefined' ? 'sem-suporte' : Notification.permission);
export async function pedirPermissao(): Promise<PermissaoNavegador> {
  if (typeof Notification === 'undefined') return 'sem-suporte';
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}

// Som curto de duas notas, feito na hora (sem arquivo). O navegador só toca depois do primeiro clique
// na página; até lá, fica em silêncio.
let audio: AudioContext | null = null;
function contexto(): AudioContext | null {
  if (audio) return audio;
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  audio = new C();
  return audio;
}
if (typeof window !== 'undefined') {
  const destravar = () => { contexto()?.resume().catch(() => undefined); };
  window.addEventListener('pointerdown', destravar, { once: true });
  window.addEventListener('keydown', destravar, { once: true });
}
export function tocarSom() {
  const ctx = contexto();
  if (!ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime;
  [[880, 0], [1318.5, 0.11]].forEach(([f, d]) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f!;
    g.gain.setValueAtTime(0.0001, t0 + d!);
    g.gain.exponentialRampToValueAtTime(0.18, t0 + d! + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d! + 0.22);
    o.connect(g).connect(ctx.destination);
    o.start(t0 + d!); o.stop(t0 + d! + 0.25);
  });
}

/** Total de conversas (e subcanais) com mensagem não lida, sem as arquivadas; a que avisa só menções
 *  entra quando tem menção não lida; a sem avisos não entra. */
export function conversasNaoLidas(conversas: Conversa[]): number {
  return conversas.filter((c) => !c.arquivado && c.nao_lidas > 0 && (c.avisos === 'tudo' || (c.avisos === 'mencoes' && c.mencoes_nao_lidas > 0))).length;
}

/** Compara a lista de antes com a nova: o que ganhou não lida (ou menção) avisa, conforme a escolha
 *  da conversa; a conversa aberta com a aba à vista não avisa. Também põe o número no título da aba. */
export function useAvisos(conversas: Conversa[], aberta: string | null, abrir: (id: string) => void) {
  const antes = useRef<Map<string, { n: number; m: number }> | null>(null);
  const titulo = useRef(document.title.replace(/^\(\d+\) /, ''));
  const abrirRef = useRef(abrir); abrirRef.current = abrir;

  useEffect(() => {
    const n = conversasNaoLidas(conversas);
    document.title = n ? `(${n}) ${titulo.current}` : titulo.current;
  }, [conversas]);
  useEffect(() => () => { document.title = titulo.current; }, []);

  useEffect(() => {
    if (!conversas.length && !antes.current) return; // lista ainda não chegou
    const agora = new Map(conversas.map((c) => [c.id, { n: c.nao_lidas, m: c.mencoes_nao_lidas }]));
    const velho = antes.current;
    antes.current = agora;
    if (!velho) return; // primeira carga: só marca o ponto de partida
    const porId = new Map(conversas.map((c) => [c.id, c]));
    const vista = document.visibilityState === 'visible' && document.hasFocus();
    const novos = conversas.filter((c) => {
      const v = velho.get(c.id);
      const subiu = c.nao_lidas > (v?.n ?? 0);
      const mencao = c.mencoes_nao_lidas > (v?.m ?? 0);
      if (c.arquivado || !(subiu || mencao)) return false;
      if (c.id === aberta && vista) return false;
      return c.avisos === 'tudo' || (c.avisos === 'mencoes' && mencao);
    });
    if (!novos.length) return;
    if (prefs.som) tocarSom();
    if (!prefs.navegador || vista || permissaoNavegador() !== 'granted') return;
    for (const c of novos.slice(0, 3)) {
      const pai = c.pai_id ? porId.get(c.pai_id) : null;
      const lugar = pai ? `${pai.nome} › ${c.nome}` : c.nome ?? 'Conversa';
      const mencao = c.mencoes_nao_lidas > (velho.get(c.id)?.m ?? 0);
      const corpo = c.ultima_texto ? `${c.ultima_autor ? `${c.ultima_autor}: ` : ''}${c.ultima_texto}` : 'Nova mensagem';
      try {
        const aviso = new Notification(mencao ? `${lugar} · você foi mencionado` : lugar, {
          body: corpo.length > 160 ? `${corpo.slice(0, 157)}…` : corpo, tag: `bkm-chat-${c.id}`, icon: '/favicon.svg', silent: true,
        });
        aviso.onclick = () => { window.focus(); abrirRef.current(c.id); aviso.close(); };
      } catch { /* navegador sem aviso por página: fica só o som */ }
    }
  }, [conversas, aberta]);
}
