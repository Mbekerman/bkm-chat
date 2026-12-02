import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { EH_DEV, VERSAO } from '../lib/config';
import { useSessao } from '../lib/sessao';
import Avatar from './Avatar';
import Icone from './Icone';
import { ConversasProvider, useConversas } from '../lib/chat';
import { conversasNaoLidas, mudarPrefs, pedirPermissao, permissaoNavegador, useAvisos, usePrefsAvisos, type PermissaoNavegador } from '../lib/avisos';

/** Barra de navegação à esquerda (rail do Material 3) e a página à direita. Quem está no chat ganha
 *  a lista de conversas ao vivo para o site todo, com os avisos de mensagem nova. */
export default function Moldura() {
  const { noChat } = useSessao();
  return noChat ? <ConversasProvider><Corpo comChat /></ConversasProvider> : <Corpo comChat={false} />;
}

function NaoLidasRail() {
  const { conversas } = useConversas();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const aberta = pathname.match(/^\/c\/([^/]+)/)?.[1] ?? null;
  useAvisos(conversas, aberta, (id) => nav(`/c/${id}`));
  const n = conversasNaoLidas(conversas);
  return n ? <span className="rail-selo" aria-label={`${n} conversas não lidas`}>{n > 99 ? '99+' : n}</span> : null;
}

/** Som e aviso do navegador, no menu da conta. */
function MenuAvisos() {
  const p = usePrefsAvisos();
  const [perm, setPerm] = useState<PermissaoNavegador>(permissaoNavegador());
  async function navegador() {
    if (p.navegador && perm === 'granted') { mudarPrefs({ navegador: false }); return; }
    const r = perm === 'granted' ? perm : await pedirPermissao();
    setPerm(r);
    mudarPrefs({ navegador: r === 'granted' });
  }
  const ligadoNav = p.navegador && perm === 'granted';
  return (
    <>
      <div className="menu-titulo suave pequeno">Avisos de mensagem nova</div>
      <button role="menuitemcheckbox" aria-checked={p.som} className="menu-item menu-chave" onClick={() => mudarPrefs({ som: !p.som })}>
        <Icone nome={p.som ? 'sino' : 'silencio'} tam={20} /> <span className="espaco">Som</span>
        <span className={`chave pequena${p.som ? ' ligada' : ''}`}><span /></span></button>
      <button role="menuitemcheckbox" aria-checked={ligadoNav} className="menu-item menu-chave" disabled={perm === 'denied' || perm === 'sem-suporte'} onClick={navegador}>
        <Icone nome="conversas" tam={20} /> <span className="espaco">Aviso na tela</span>
        <span className={`chave pequena${ligadoNav ? ' ligada' : ''}`}><span /></span></button>
      {perm === 'denied' && <div className="menu-nota suave pequeno">Bloqueado neste navegador. Libere em Notificações, no cadeado ao lado do endereço do site.</div>}
      {perm === 'sem-suporte' && <div className="menu-nota suave pequeno">Este navegador não mostra avisos.</div>}
    </>
  );
}

function Corpo({ comChat }: { comChat: boolean }) {
  const { eu, sair } = useSessao();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [menu]);

  return (
    <div className="moldura">
      <nav className="rail" aria-label="Navegação">
        <img src="/favicon.svg" alt="BKM Chat" className="rail-logo" />
        {EH_DEV && <span className="selo-dev" title={`Build de ${VERSAO.build}`}>Dev</span>}
        {EH_DEV && <span className="selo-versao" title={`Build de ${VERSAO.build}`}>PR #{VERSAO.pr}</span>}
        <NavLink to="/" end className="rail-item">
          <span className="rail-pilula"><Icone nome="conversas" />{comChat && <NaoLidasRail />}</span>
          <span className="rail-rotulo">Conversas</span>
        </NavLink>
        {eu?.administrador && (
          <NavLink to="/pessoas" className="rail-item">
            <span className="rail-pilula"><Icone nome="pessoas" /></span>
            <span className="rail-rotulo">Pessoas</span>
          </NavLink>
        )}
        <div className="rail-fim" ref={ref}>
          <button className="rail-avatar" onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu} aria-label="Sua conta">
            <Avatar nome={eu?.nome ?? eu?.email ?? null} foto={eu?.foto_url} tam={36} />
          </button>
          {menu && (
            <div className="menu" role="menu">
              <div className="menu-cab">
                <strong>{eu?.nome ?? eu?.email}</strong>
                <span className="suave">{eu?.email}</span>
              </div>
              {comChat && <MenuAvisos />}
              <div className="menu-sep" />
              <button role="menuitem" className="menu-item" onClick={sair}><Icone nome="sair" tam={20} /> Sair</button>
            </div>
          )}
        </div>
      </nav>
      <main className="pagina"><Outlet /></main>
    </div>
  );
}
