import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { EH_DEV, VERSAO } from '../lib/config';
import { useSessao } from '../lib/sessao';
import Avatar from './Avatar';
import Icone from './Icone';

/** Barra de navegação à esquerda (rail do Material 3) e a página à direita. */
export default function Moldura() {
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
          <span className="rail-pilula"><Icone nome="conversas" /></span>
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
              <button role="menuitem" className="menu-item" onClick={sair}><Icone nome="sair" tam={20} /> Sair</button>
            </div>
          )}
        </div>
      </nav>
      <main className="pagina"><Outlet /></main>
    </div>
  );
}
