import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import Avatar from './Avatar';
import Icone from './Icone';
import { filtrarPessoas, nomeDe, type Membro } from '../lib/chat';

/** Caixa de escrever: Enter envia, Shift+Enter quebra a linha, Esc cancela a edição ou a resposta.
 *  O @ abre a lista de quem está na conversa (só eles podem ser marcados). */
export default function Compositor({ membros, euId, aoEnviar, inicial = '', mencoesIniciais = [], placeholder, acima, aoCancelar, foco }: {
  membros: Membro[];
  euId: string;
  aoEnviar: (texto: string, mencoes: string[]) => Promise<boolean>;
  inicial?: string;
  mencoesIniciais?: string[];
  placeholder: string;
  acima?: React.ReactNode;
  aoCancelar?: () => void;
  foco?: number;
}) {
  const [texto, setTexto] = useState(inicial);
  const [marcadas, setMarcadas] = useState<string[]>(mencoesIniciais);
  const [termo, setTermo] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setTexto(inicial); setMarcadas(mencoesIniciais); /* eslint-disable-next-line */ }, [inicial]);
  useEffect(() => { ref.current?.focus(); }, [foco]);
  useEffect(() => {
    const t = ref.current; if (!t) return;
    t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 200)}px`;
  }, [texto]);

  const opcoes = useMemo(() => termo === null ? [] : filtrarPessoas(membros.filter((m) => m.id !== euId), termo).slice(0, 8), [termo, membros, euId]);

  function aoDigitar(v: string, caret: number) {
    setTexto(v);
    const m = /(?:^|\s)@([^\s@]{0,30})$/.exec(v.slice(0, caret));
    setTermo(m ? m[1]! : null); setSel(0);
  }

  function escolher(p: Membro) {
    const t = ref.current!; const caret = t.selectionStart;
    const antes = texto.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${nomeDe(p)} `);
    const novo = antes + texto.slice(caret);
    setTexto(novo); setTermo(null);
    setMarcadas((a) => (a.includes(p.id) ? a : [...a, p.id]));
    requestAnimationFrame(() => { t.focus(); t.setSelectionRange(antes.length, antes.length); });
  }

  async function enviar() {
    const limpo = texto.trim();
    if (!limpo || enviando) return;
    const mencoes = marcadas.filter((id) => { const p = membros.find((m) => m.id === id); return p && limpo.includes(`@${nomeDe(p)}`); });
    setEnviando(true);
    const ok = await aoEnviar(limpo, mencoes);
    setEnviando(false);
    if (ok) { setTexto(''); setMarcadas([]); }
  }

  function tecla(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (opcoes.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => (s + 1) % opcoes.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => (s - 1 + opcoes.length) % opcoes.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); escolher(opcoes[sel]!); return; }
      if (e.key === 'Escape') { e.preventDefault(); setTermo(null); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar(); return; }
    if (e.key === 'Escape' && aoCancelar) { e.preventDefault(); aoCancelar(); }
  }

  return (
    <div className="compositor">
      {acima}
      {opcoes.length > 0 && (
        <div className="lista-mencao" role="listbox">
          {opcoes.map((p, i) => (
            <button key={p.id} role="option" aria-selected={i === sel} className={`opcao-mencao${i === sel ? ' sel' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); escolher(p); }}>
              <Avatar nome={nomeDe(p)} foto={p.foto_url} tam={28} /> <span>{nomeDe(p)}</span> <span className="suave pequeno">{p.email}</span>
            </button>
          ))}
        </div>
      )}
      <div className="compositor-linha">
        <textarea ref={ref} rows={1} value={texto} placeholder={placeholder} aria-label={placeholder}
          onChange={(e) => aoDigitar(e.target.value, e.target.selectionStart)} onKeyDown={tecla} />
        <button className="btn-enviar" onClick={enviar} disabled={!texto.trim() || enviando} aria-label="Enviar"><Icone nome="enviar" /></button>
      </div>
    </div>
  );
}
