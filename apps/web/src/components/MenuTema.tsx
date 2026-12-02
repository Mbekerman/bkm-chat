import Icone from './Icone';
import { useTema, type Tema } from '../lib/tema';

const OPCOES: [Tema, string][] = [['claro', 'Claro'], ['escuro', 'Escuro'], ['auto', 'Automático']];

/** Itens de tema para os menus dos três pontinhos: Claro, Escuro ou Automático (segue o sistema). */
export default function MenuTema({ aoEscolher }: { aoEscolher?: () => void }) {
  const [tema, mudar] = useTema();
  return (
    <div role="group" aria-label="Tema" className="menu-grupo">
      <div className="menu-titulo">Tema</div>
      {OPCOES.map(([t, rotulo]) => (
        <button key={t} role="menuitemradio" aria-checked={tema === t} className="menu-item"
          onClick={() => { mudar(t); aoEscolher?.(); }}>
          <span className="menu-marca">{tema === t && <Icone nome="ok" tam={20} />}</span>{rotulo}
        </button>
      ))}
    </div>
  );
}
