import { useEffect, useRef, useState } from 'react';
import Avatar from './Avatar';
import Icone from './Icone';
import { buscarMensagens, nomeDe, trecho, type Achado, type FiltrosBusca } from '../lib/chat';

/** Texto com as palavras buscadas em destaque. */
export function Trecho({ texto, busca, raio }: { texto: string; busca: string; raio?: number }) {
  return <>{trecho(texto, busca, raio).map((p, i) => (p.marca ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>))}</>;
}

/** Linha de resultado: autor, onde está, trecho com a palavra destacada e quando. */
export function LinhaAchado({ a, busca, lugar, quando, aoAbrir }: {
  a: Achado; busca: string; lugar: string; quando: string; aoAbrir: () => void;
}) {
  const autor = nomeDe({ nome: a.autor_nome, email: a.autor_email });
  return (
    <div className="linha-conversa linha-achado" onClick={aoAbrir} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') aoAbrir(); }}>
      <Avatar nome={autor} foto={a.autor_foto} tam={40} />
      <div className="linha-meio">
        <div className="linha-topo">
          <span className="linha-nome">{lugar}{a.fio_id && <span className="suave"> · thread</span>}</span>
          <span className="linha-hora">{quando}</span>
        </div>
        <div className="achado-texto"><strong>{autor.split(' ')[0]}:</strong> <Trecho texto={a.texto} busca={busca} /></div>
      </div>
    </div>
  );
}

/** Barra da lupa dentro da conversa ou da thread: busca ali, mostra "N de M" e anda entre os
 *  resultados pelas setas (ou Enter e Shift+Enter), da mais recente para a mais antiga. */
export function BuscaLocal({ filtros, placeholder, aoIr, aoFechar }: {
  filtros: FiltrosBusca; placeholder: string; aoIr: (a: Achado, busca: string) => void; aoFechar: () => void;
}) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Achado[] | null>(null);
  const [i, setI] = useState(0);
  const [buscando, setBuscando] = useState(false);
  const ir = useRef(aoIr); ir.current = aoIr;
  const chave = JSON.stringify(filtros);

  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setRes(null); return; }
    let vivo = true;
    setBuscando(true);
    const h = setTimeout(async () => {
      try {
        const r = await buscarMensagens(t, { ...JSON.parse(chave), ordem: 'recentes' }, 200);
        if (!vivo) return;
        setRes(r); setI(0);
        if (r[0]) ir.current(r[0], t);
      } catch { if (vivo) setRes([]); }
      if (vivo) setBuscando(false);
    }, 300);
    return () => { vivo = false; clearTimeout(h); };
  }, [q, chave]);

  const andar = (k: number) => {
    if (!res?.length) return;
    const n = (k + res.length) % res.length;
    setI(n); ir.current(res[n]!, q.trim());
  };

  return (
    <div className="busca-local" role="search">
      <Icone nome="busca" tam={20} />
      <input autoFocus placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} aria-label={placeholder}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); andar(e.shiftKey ? i - 1 : i + 1); }
          if (e.key === 'Escape') { e.preventDefault(); aoFechar(); }
        }} />
      <span className="suave pequeno busca-local-conta" aria-live="polite">
        {buscando ? '…' : res ? (res.length ? `${i + 1} de ${res.length}` : 'Nada encontrado') : ''}
      </span>
      <button className="btn-icone" aria-label="Mais antiga" title="Mais antiga (Enter)" disabled={!res?.length} onClick={() => andar(i + 1)}><Icone nome="cima" tam={20} /></button>
      <button className="btn-icone" aria-label="Mais recente" title="Mais recente (Shift+Enter)" disabled={!res?.length} onClick={() => andar(i - 1)}><Icone nome="baixo" tam={20} /></button>
      <button className="btn-icone" aria-label="Fechar busca" onClick={aoFechar}><Icone nome="fechar" tam={20} /></button>
    </div>
  );
}
