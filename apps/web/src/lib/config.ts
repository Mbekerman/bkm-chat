/**
 * Configuração do ambiente, lida das metas da página. No Cloud Run o Caddy põe ali os valores das
 * variáveis do serviço (SUPABASE_URL, SUPABASE_KEY, AMBIENTE); assim dev e produção usam o mesmo build.
 * No `npm run dev` as metas chegam sem trocar ("{% env ... %}") e valem as VITE_* do .env.local.
 */
function meta(nome: string): string | undefined {
  const v = document.querySelector<HTMLMetaElement>(`meta[name="${nome}"]`)?.content?.trim();
  return v && !v.startsWith('{%') ? v : undefined;
}

export const SUPABASE_URL = meta('supabase-url') ?? (import.meta.env.VITE_SUPABASE_URL as string | undefined);
export const SUPABASE_KEY = meta('supabase-key') ?? (import.meta.env.VITE_SUPABASE_KEY as string | undefined);
/** 'dev' no ambiente de desenvolvimento; vazio em produção. */
export const AMBIENTE = meta('bkm-ambiente') ?? (import.meta.env.VITE_AMBIENTE as string | undefined) ?? '';
export const EH_DEV = AMBIENTE === 'dev';
/** Domínio do Google Workspace que entra no sistema. */
export const DOMINIO = 'bkm.com.br';

declare const __VERSAO__: { pr: number; build: string };
export const VERSAO = __VERSAO__;
/** Chave do Google Maps (variável GOOGLE_MAPS_KEY do serviço; a mesma do BKM Terrenos, restrita por
 *  site e por API no Google Cloud). Sem ela, o mapa da localização usa o OpenStreetMap. */
export const GMAPS_KEY = meta('gmaps-key') ?? (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined);
