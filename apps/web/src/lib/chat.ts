import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { mensagemErro, supabase } from './supabase';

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
  /** caminho da foto no bucket chat-fotos (o subcanal mostra a do canal) */
  foto: string | null;
  so_admin_edita: boolean;
  so_admin_convida: boolean;
  so_admin_envia: boolean;
  /** quem está logado muda nome, descrição e foto */
  pode_editar: boolean;
  criado_por: string | null;
  criado_em: string;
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
  /** quem está logado favoritou */
  favorita: boolean;
  anexos: Anexo[];
  /** posição enviada pelo clipe (some com a mensagem apagada) */
  local: { lat: number; lng: number; precisao?: number | null } | null;
  /** cópia encaminhada de mensagem que outra pessoa escreveu primeiro */
  encaminhada: boolean;
  ultima_resposta_em: string | null;
  mencoes: string[];
  /** objetos de outros sistemas citados (terreno, pedido...): só código e nome público */
  citacoes: Citacao[];
}

/** Citação de um objeto de outro sistema. rotulo é o texto escrito na mensagem ("Terreno A123"). */
export interface Citacao { sistema: string; tipo: string; id: string; rotulo: string; nome?: string | null; url?: string | null; icone?: string | null; ativo?: boolean }
/** Tipo de objeto que se cita com /atalho. */
export interface TipoCitavel { sistema: string; tipo: string; nome: string; icone: string | null; atalho: string; sistema_nome: string }

export interface PessoaChat { id: string; nome: string | null; email: string; foto_url: string | null }
export interface Membro extends PessoaChat { papel: 'admin' | 'membro' }

export const nomeDe = (p: { nome: string | null; email: string }) => p.nome ?? p.email.split('@')[0]!;
export const primeiroNome = (p: { nome: string | null; email: string }) => nomeDe(p).split(' ')[0]!;

/** Barra lateral, refeita a cada mensagem ou mudança de membros que chega pelo Realtime. */
/** Lista da barra lateral, ao vivo. Uma só para o site todo (ConversasProvider, na moldura), para
 *  a barra, os avisos e o número na aba usarem o mesmo pedido. */
function useConversasVivas() {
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

type ConversasVivas = ReturnType<typeof useConversasVivas>;
const ConversasCtx = createContext<ConversasVivas | null>(null);
export function ConversasProvider({ children }: { children: ReactNode }) {
  const v = useConversasVivas();
  return createElement(ConversasCtx.Provider, { value: v }, children);
}
export function useConversas(): ConversasVivas {
  const v = useContext(ConversasCtx);
  if (!v) throw new Error('useConversas fora do ConversasProvider');
  return v;
}

const CAMPOS = 'id,canal_id,autor_id,autor_nome,autor_email,autor_foto,texto,resposta_a,fio_id,criado_em,editado_em,apagado_em,respostas,ultima_resposta_em,mencoes,respostas_nao_lidas,favorita,anexos,local,encaminhada,citacoes';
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

  // Carrega da mensagem id até a mais nova (para ir a uma mensagem antiga achada na busca).
  const carregarDesde = useCallback(async (id: number) => {
    if (!canal) return;
    const { data, error } = await base().gte('id', id).order('id', { ascending: true }).limit(2000);
    if (error) { setErro(error.message); return; }
    const lista = data as Mensagem[];
    setMsgs(lista); setTemMais(!fio && lista.length > 0 && lista[0]!.id === id);
  }, [canal, fio, base]);

  return { msgs, carregando, temMais, maisAntigas, erro, reler, carregarDesde };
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
export const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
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

/** Mensagem achada pela busca (chat.buscar). */
export interface Achado {
  id: number; canal_id: string; fio_id: number | null; autor_id: string; autor_nome: string | null;
  autor_email: string; autor_foto: string | null; texto: string; criado_em: string; nota: number;
}

/** Filtros da busca: ver chat.buscar no banco. */
export interface FiltrosBusca {
  canais?: string[]; subcanais?: boolean; onde?: ('canais' | 'conversas')[]; fio?: number;
  de?: string[]; com?: string[]; menciona?: string[]; desde?: string; ate?: string;
  tipo?: 'conversa' | 'thread' | 'link'; objeto_id?: string; arquivados?: boolean; nao_lidas?: boolean;
  favoritas?: boolean; ordem?: 'relevancia' | 'recentes';
}

export async function buscarMensagens(texto: string, filtros: FiltrosBusca = {}, limite = 30): Promise<Achado[]> {
  const { data, error } = await chatDb().rpc('buscar', { p_texto: texto, p_filtros: filtros, p_limite: limite });
  if (error) throw error;
  return (data ?? []) as Achado[];
}

/** Partes do texto com as palavras buscadas marcadas, cortado em volta da primeira ocorrência. */
export function trecho(texto: string, busca: string, raio = 50): { t: string; marca: boolean }[] {
  const termos = semAcento(busca).split(/\s+/).filter((t) => t.length >= 2);
  const norm = semAcento(texto);
  const marcas = new Array<boolean>(texto.length).fill(false);
  let primeira = -1;
  for (const t of termos) {
    for (let i = norm.indexOf(t); i >= 0; i = norm.indexOf(t, i + 1)) {
      if (primeira < 0 || i < primeira) primeira = i;
      for (let k = i; k < i + t.length && k < marcas.length; k++) marcas[k] = true;
    }
  }
  let ini = 0, fim = texto.length;
  if (texto.length > raio * 2.5) {
    ini = Math.max(0, (primeira < 0 ? 0 : primeira) - raio);
    fim = Math.min(texto.length, ini + raio * 2.5);
  }
  const partes: { t: string; marca: boolean }[] = [];
  if (ini > 0) partes.push({ t: '…', marca: false });
  for (let i = ini; i < fim; i++) {
    const ult = partes[partes.length - 1];
    if (ult && ult.marca === marcas[i] && ult.t !== '…') ult.t += texto[i]; else partes.push({ t: texto[i]!, marca: marcas[i]! });
  }
  if (fim < texto.length) partes.push({ t: '…', marca: false });
  return partes;
}

/** Arquivo anexado a uma mensagem (bucket privado chat-anexos, pasta da conversa). */
export interface Anexo {
  id: number; caminho: string; nome: string; tipo: string; tamanho: number | null; largura: number | null; altura: number | null;
}
/** Anexo já enviado ao armazenamento, à espera da mensagem. */
export interface AnexoNovo { caminho: string; nome: string; tipo: string; tamanho: number; largura?: number; altura?: number }

/** Imagens que o navegador mostra (as demais, como DWG ou HEIC, viram cartão para baixar). */
export const ehImagem = (tipo: string) => /^image\/(png|jpe?g|gif|webp|avif|bmp)$/.test(tipo);

export const LIMITE_ANEXO = 25 * 1024 * 1024;
export const MAX_ANEXOS = 10;

function medidas(file: File): Promise<{ largura?: number; altura?: number }> {
  if (!ehImagem(file.type)) return Promise.resolve({});
  return new Promise((ok) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { ok({ largura: img.naturalWidth, altura: img.naturalHeight }); URL.revokeObjectURL(url); };
    img.onerror = () => { ok({}); URL.revokeObjectURL(url); };
    img.src = url;
  });
}

/** Sobe o arquivo para a pasta da conversa; a mensagem o liga depois (chat.enviar). */
export async function subirAnexo(canal: string, file: File): Promise<AnexoNovo> {
  if (file.size > LIMITE_ANEXO) throw new Error('Arquivo maior que 25 MB.');
  const seguro = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-120) || 'arquivo';
  const caminho = `${canal}/${crypto.randomUUID()}_${seguro}`;
  const { error } = await supabase.storage.from('chat-anexos').upload(caminho, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw new Error(error.message);
  return { caminho, nome: file.name, tipo: file.type || 'application/octet-stream', tamanho: file.size, ...(await medidas(file)) };
}

const urls = new Map<string, { url: string; expira: number }>();
/** Endereço temporário (1 hora) do arquivo; com baixar, o navegador salva com o nome original. */
export async function urlAnexo(caminho: string, baixar?: string, bucket = 'chat-anexos'): Promise<string | null> {
  const k = `${bucket}|${caminho}|${baixar ?? ''}`;
  const c = urls.get(k);
  if (c && c.expira > Date.now()) return c.url;
  const { data } = await supabase.storage.from(bucket).createSignedUrl(caminho, 3600, baixar ? { download: baixar } : undefined);
  if (!data?.signedUrl) return null;
  urls.set(k, { url: data.signedUrl, expira: Date.now() + 50 * 60_000 });
  return data.signedUrl;
}

export function tamanhoLegivel(n: number | null): string {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Foto do grupo ou do canal: recorta no meio, reduz a 512 px em JPEG, envia e grava na conversa. */
export async function trocarFoto(canal: string, file: File): Promise<void> {
  if (!ehImagem(file.type)) throw new Error('Escolha uma imagem (JPG, PNG ou WebP).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => {
      const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error('Não deu para abrir a imagem.')); i.src = url;
    });
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    const tam = Math.min(512, lado);
    const tela = document.createElement('canvas'); tela.width = tam; tela.height = tam;
    tela.getContext('2d')!.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, tam, tam);
    const blob = await new Promise<Blob>((ok, falha) => tela.toBlob((b) => (b ? ok(b) : falha(new Error('Não deu para preparar a foto.'))), 'image/jpeg', 0.88));
    const caminho = `${canal}/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage.from('chat-fotos').upload(caminho, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw new Error(error.message);
    const { error: e2 } = await chatDb().rpc('definir_foto', { p_canal: canal, p_caminho: caminho });
    if (e2) throw new Error(mensagemErro(e2));
  } finally { URL.revokeObjectURL(url); }
}

/** Item da página da conversa: uma mídia, um arquivo ou um link, com a mensagem de onde veio. */
export interface ItemConteudo {
  mensagem_id: number; canal_id: string; canal_nome: string | null; autor_nome: string; criado_em: string;
  anexo: Anexo | null; link: string | null;
}
export type TipoConteudo = 'midias' | 'links' | 'arquivos';
export interface Contagem { midias: number; arquivos: number; links: number; favoritas: number }
