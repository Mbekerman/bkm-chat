import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY as key, SUPABASE_URL as url } from './config';

export const configurado = Boolean(url && key);

// Os esquemas `pessoas` (e, a partir da fase 1, `chat`) precisam estar em Settings → API → Exposed schemas.
export const supabase = createClient(url ?? 'http://localhost', key ?? 'sem-chave', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

export const pessoasDb = () => supabase.schema('pessoas');

/** Converte erro do PostgREST em mensagem legível. */
export function mensagemErro(e: unknown): string {
  if (!e) return 'Erro desconhecido';
  if (typeof e === 'object' && 'message' in e) {
    const m = String((e as { message: string }).message);
    if (m.includes('Failed to fetch')) return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
    if (m.includes('Invalid schema')) return 'O banco ainda não expõe o esquema do chat (Settings › API › Exposed schemas).';
    return m;
  }
  return String(e);
}
