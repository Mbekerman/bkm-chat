import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

/** Esquema `chat`: o front só lê; toda escrita é pelas funções do banco. */
export const chatDb = () => supabase.schema('chat');

export type TipoConversa = 'canal' | 'sistema' | 'individual' | 'grupo';

/** Uma linha da barra lateral (chat.minhas_conversas). */
export interface Conversa {
  id: string;
  tipo: TipoConversa;
  pai_id: string | null;
  nome: string | null;
  descricao: string | null;
  sistema: string | null;
  objeto_tipo: string | null;
  objeto_id: string | null;
  arquivado: boolean;
  papel: 'admin' | 'membro';
  na_barra: boolean;
  avisos: 'tudo' | 'mencoes' | 'nada';
  nao_lidas: number;
  mencoes_nao_lidas: number;
  ultima_em: string;
  ultima_texto: string | null;
  ultima_autor: string | null;
  outro_id: string | null;
  outro_foto: string | null;
}

export interface Mensagem {
  id: number;
  canal_id: string;
  autor_id: string;
  autor_nome: string | null;
  autor_email: string;
  autor_foto: string | null;
  texto: string | null;
  resposta_a: number | null;
  fio_id: number | null;
  criado_em: string;
  editado_em: string | null;
  apagado_em: string | null;
  respostas: number;
  /** respostas da thread ainda não lidas por quem está logado (só de quem segue a thread) */
  respostas_nao_lidas: number;
  ultima_resposta_em: string | null;
  mencoes: string[];
}

export interface PessoaChat { id: string; nome: string | null; email: string; foto_url: string | null }
export interface Membro extends PessoaChat { papel: 'admin' | 'membro' }

export const nomeDe = (p: { nome: string | null; email: string }) => p.nome ?? p.email.split('@')[0]!;
export const primeiroNome = (p: { nome: string | null; email: string }) => nomeDe(p).split(' ')[0]!;

/** Barra lateral, refeita a cada mensagem ou mudança de membros que chega pelo Realtime. */
export function useConversas() {
  const [conversas, setConversas] = useState<Conversa[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const t = useRef<number>();

  const carregar = useCallback(async () => {
    const { data, error } = await chatDb().rpc('minhas_conversas');
    if (error) setErro(error.message);
    else { setErro(null); setConversas(data as Conversa[]); }
    setCarregando(false);
  }, []);

  useEffect(() => {
    carregar();
    const depois = () => { window.clearTimeout(t.current); t.current = window.setTimeout(carregar, 250); };
    const ch = supabase.channel('barra')
      .on('postgres_changes', { event: '*', schema: 'chat', table: 'mensagens' }, depois)
      .on('postgres_changes', { event: '*', schema: 'chat', table: 'membros' }, depois)
      .on('postgres_changes', { event: '*', schema: 'chat', table: 'canais' }, depois)
      .subscribe();
    // reserva: se o Realtime cair, a barra se refaz a cada minuto
    const iv = window.setInterval(carregar, 60_000);
    return () => { supabase.removeChannel(ch); window.clearInterval(iv); window.clearTimeout(t.current); };
  }, [carregar]);

  return { conversas, erro, carregando, recarregar: carregar };
}

const CAMPOS = 'id,canal_id,autor_id,autor_nome,autor_email,autor_foto,texto,resposta_a,fio_id,criado_em,editado_em,apagado_em,respostas,ultima_resposta_em,mencoes,respostas_nao_lidas';
const PAGINA = 60;

/** Mensagens de uma conversa (ou de um fio), ao vivo. */
export function useMensagens(canal: string | null, fio: number | null = null) {
  const [msgs, setMsgs] = useState<Mensagem[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [temMais, setTemMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const base = useCallback(() => {
    let q = chatDb().from('v_mensagens').select(CAMPOS).eq('canal_id', canal!);
    q = fio ? q.or(`id.eq.${fio},fio_id.eq.${fio}`) : q.is('fio_id', null);
    return q;
  }, [canal, fio]);

  const carregar = useCallback(async () => {
    if (!canal) return;
    const { data, error } = await base().order('id', { ascending: false }).limit(PAGINA);
    if (error) { setErro(error.message); return; }
    const lista = (data as Mensagem[]).reverse();
    setMsgs(lista); setTemMais(!fio && lista.length === PAGINA); setCarregando(false); setErro(null);
  }, [canal, fio, base]);

  const maisAntigas = useCallback(async () => {
    if (!canal || !msgs.length) return;
    const { data } = await base().lt('id', msgs[0]!.id).order('id', { ascending: false }).limit(PAGINA);
    const lista = ((data ?? []) as Mensagem[]).reverse();
    setMsgs((a) => [...lista, ...a]); setTemMais(lista.length === PAGINA);
  }, [canal, msgs, base]);

  // Uma mensagem nova ou alterada: relê só ela (com autor e contagem do fio).
  const reler = useCallback(async (id: number) => {
    const { data } = await chatDb().from('v_mensagens').select(CAMPOS).eq('id', id).maybeSingle();
    if (!data) return;
    const m = data as Mensagem;
    const pertence = fio ? m.id === fio || m.fio_id === fio : m.fio_id === null;
    if (pertence) {
      setMsgs((a) => {
        const i = a.findIndex((x) => x.id === m.id);
        if (i >= 0) { const n = a.slice(); n[i] = m; return n; }
        return [...a, m].sort((x, y) => x.id - y.id);
      });
    } else if (!fio && m.fio_id) {
      // resposta em fio: atualiza a contagem da raiz
      reler(m.fio_id);
    }
  }, [fio]);

  useEffect(() => {
    setMsgs([]); setCarregando(true);
    if (!canal) return;
    carregar();
    const ch = supabase.channel(`msgs:${canal}:${fio ?? ''}`)
      .on('postgres_changes', { event: '*', schema: 'chat', table: 'mensagens', filter: `canal_id=eq.${canal}` },
        (p) => { const id = (p.new as { id?: number }).id; if (id) reler(id); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [canal, fio, carregar, reler]);

  return { msgs, carregando, temMais, maisAntigas, erro, reler };
}

export function useMembros(canal: string | null) {
  const [membros, setMembros] = useState<Membro[]>([]);
  const carregar = useCallback(async () => {
    if (!canal) return;
    const { data } = await chatDb().from('membros').select('pessoa_id,papel').eq('canal_id', canal);
    const ids = (data ?? []).map((m: { pessoa_id: string }) => m.pessoa_id);
    if (!ids.length) { setMembros([]); return; }
    const { data: ps } = await supabase.schema('pessoas').from('pessoas').select('id,nome,email,foto_url').in('id', ids);
    const papel = new Map((data ?? []).map((m: { pessoa_id: string; papel: 'admin' | 'membro' }) => [m.pessoa_id, m.papel]));
    setMembros(((ps ?? []) as PessoaChat[]).map((p) => ({ ...p, papel: papel.get(p.id) ?? 'membro' }))
      .sort((a, b) => nomeDe(a).localeCompare(nomeDe(b), 'pt-BR')));
  }, [canal]);
  useEffect(() => {
    setMembros([]);
    carregar();
    if (!canal) return;
    const ch = supabase.channel(`membros:${canal}`)
      .on('postgres_changes', { event: '*', schema: 'chat', table: 'membros', filter: `canal_id=eq.${canal}` }, () => carregar())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [canal, carregar]);
  return { membros, recarregar: carregar };
}

export async function pessoasDoChat(): Promise<PessoaChat[]> {
  const { data } = await chatDb().rpc('pessoas_do_chat');
  return (data ?? []) as PessoaChat[];
}

/** Busca aproximada: letras na ordem, sem acento; quem começa com o digitado vem primeiro. */
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function filtrarPessoas<T extends PessoaChat>(lista: T[], termo: string): T[] {
  const t = semAcento(termo.trim());
  if (!t) return lista;
  const nota = (p: T) => {
    const n = semAcento(`${p.nome ?? ''} ${p.email}`);
    if (n.startsWith(t) || n.split(/[\s.@]/).some((w) => w.startsWith(t))) return 0;
    if (n.includes(t)) return 1;
    let i = 0;
    for (const c of n) if (c === t[i]) i++;
    return i === t.length ? 2 : 9;
  };
  return lista.map((p) => [p, nota(p)] as const).filter(([, n]) => n < 9).sort((a, b) => a[1] - b[1]).map(([p]) => p);
}
