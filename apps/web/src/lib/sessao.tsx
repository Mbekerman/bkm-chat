import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { mensagemErro, pessoasDb, supabase } from './supabase';

/** Quem está usando, como o cadastro central de pessoas devolve no login (pessoas.entrar). */
export interface Eu {
  id: string;
  email: string;
  nome: string | null;
  foto_url: string | null;
  administrador: boolean;
  ativo: boolean;
  sistemas: string[];
}

interface Sessao {
  carregando: boolean;
  session: Session | null;
  eu: Eu | null;
  erro: string | null;
  /** Habilitado no BKM Chat. */
  noChat: boolean;
  recarregar: () => Promise<void>;
  sair: () => Promise<void>;
}

const Ctx = createContext<Sessao | null>(null);

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authPronto, setAuthPronto] = useState(false);
  const [eu, setEu] = useState<Eu | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthPronto(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const recarregar = useCallback(async () => {
    setLendo(true);
    setErro(null);
    const { data, error } = await pessoasDb().rpc('entrar');
    if (error) { setErro(mensagemErro(error)); setEu(null); } else setEu(data as Eu);
    setLendo(false);
  }, []);

  const uid = session?.user?.id;
  useEffect(() => { if (uid) recarregar(); else setEu(null); }, [uid, recarregar]);

  const sair = useCallback(async () => { await supabase.auth.signOut(); setEu(null); }, []);

  const valor: Sessao = {
    carregando: !authPronto || (!!uid && !eu && !erro) || lendo,
    session, eu, erro,
    noChat: !!eu?.ativo && !!eu.sistemas.includes('chat'),
    recarregar, sair,
  };
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useSessao(): Sessao {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSessao fora do SessaoProvider');
  return s;
}
