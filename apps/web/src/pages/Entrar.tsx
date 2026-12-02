import { useState } from 'react';
import { DOMINIO } from '../lib/config';
import { mensagemErro, supabase } from '../lib/supabase';

export default function Entrar() {
  const [erro, setErro] = useState<string | null>(null);
  async function entrar() {
    setErro(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href, queryParams: { hd: DOMINIO, prompt: 'select_account' } },
    });
    if (error) setErro(mensagemErro(error));
  }
  return (
    <div className="tela-centro">
      <div className="cartao-entrar">
        <img src="/bkm-logo.svg" alt="BKM" className="logo" />
        <h1>BKM Chat</h1>
        <p className="suave">Entre com a sua conta @{DOMINIO}.</p>
        <button className="btn primario" onClick={entrar}>Entrar com Google</button>
        {erro && <p className="erro">{erro}</p>}
      </div>
    </div>
  );
}
