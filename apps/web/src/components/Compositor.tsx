import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import Avatar from './Avatar';
import Icone from './Icone';
import { ehImagem, filtrarPessoas, LIMITE_ANEXO, MAX_ANEXOS, nomeDe, subirAnexo, tamanhoLegivel, type AnexoNovo, type Membro } from '../lib/chat';

interface Arquivo { id: string; file: File; previa: string | null; anexo?: AnexoNovo; erro?: string }

/** Caixa de escrever: Enter envia, Shift+Enter quebra a linha, Esc cancela a edição ou a resposta.
 *  O @ abre a lista de quem está na conversa (só eles podem ser marcados). */
export default function Compositor({ membros, euId, aoEnviar, inicial = '', mencoesIniciais = [], placeholder, acima, aoCancelar, foco, canalAnexos, soltos }: {
  membros: Membro[];
  euId: string;
  aoEnviar: (texto: string, mencoes: string[], anexos: AnexoNovo[]) => Promise<boolean>;
  /** conversa onde os anexos são guardados; sem ela (editando), não há clipe */
  canalAnexos?: string;
  /** arquivos soltos sobre a conversa (arrastar e soltar), a anexar */
  soltos?: { files: File[]; n: number } | null;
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
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);

  function anexar(files: File[]) {
    if (!canalAnexos || !files.length) return;
    setAviso(null);
    const cabem = MAX_ANEXOS - arquivos.length;
    if (files.length > cabem) setAviso(`No máximo ${MAX_ANEXOS} anexos por mensagem.`);
    for (const file of files.slice(0, Math.max(cabem, 0))) {
      if (file.size > LIMITE_ANEXO) { setAviso(`${file.name}: maior que 25 MB.`); continue; }
      const id = crypto.randomUUID();
      const previa = ehImagem(file.type) ? URL.createObjectURL(file) : null;
      setArquivos((a) => [...a, { id, file, previa }]);
      subirAnexo(canalAnexos, file)
        .then((anexo) => setArquivos((a) => a.map((x) => (x.id === id ? { ...x, anexo } : x))))
        .catch((e: Error) => setArquivos((a) => a.map((x) => (x.id === id ? { ...x, erro: e.message } : x))));
    }
    ref.current?.focus();
  }
  const tirar = (id: string) => setArquivos((a) => { const x = a.find((y) => y.id === id); if (x?.previa) URL.revokeObjectURL(x.previa); return a.filter((y) => y.id !== id); });
  useEffect(() => { if (soltos?.files.length) anexar(soltos.files); /* eslint-disable-next-line */ }, [soltos]);
  const subindo = arquivos.some((a) => !a.anexo && !a.erro);
  const prontos = arquivos.filter((a) => a.anexo).map((a) => a.anexo!);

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
    if ((!limpo && !prontos.length) || enviando || subindo) return;
    const mencoes = marcadas.filter((id) => { const p = membros.find((m) => m.id === id); return p && limpo.includes(`@${nomeDe(p)}`); });
    setEnviando(true);
    const ok = await aoEnviar(limpo, mencoes, prontos);
    setEnviando(false);
    if (ok) { setTexto(''); setMarcadas([]); arquivos.forEach((a) => a.previa && URL.revokeObjectURL(a.previa)); setArquivos([]); setAviso(null); }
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
      {(arquivos.length > 0 || aviso) && (
        <div className="bandeja">
          {arquivos.map((a) => (
            <div key={a.id} className={`bandeja-item${a.erro ? ' erro' : ''}`} title={a.erro ?? a.file.name}>
              {a.previa ? <img src={a.previa} alt="" /> : <span className="anexo-ext">{a.file.name.includes('.') ? a.file.name.split('.').pop()!.toUpperCase().slice(0, 4) : 'ARQ'}</span>}
              <span className="bandeja-nome">{a.file.name}<span className="suave pequeno">{a.erro ? a.erro : a.anexo ? tamanhoLegivel(a.file.size) : 'Enviando…'}</span></span>
              <button className="btn-icone" aria-label={`Tirar ${a.file.name}`} onClick={() => tirar(a.id)}><Icone nome="fechar" tam={18} /></button>
            </div>
          ))}
          {aviso && <div className="bandeja-aviso">{aviso}</div>}
        </div>
      )}
      <div className="compositor-linha">
        {canalAnexos && (
          <>
            <button className="btn-icone btn-clipe" aria-label="Anexar arquivos" title="Anexar arquivos (ou arraste, ou cole um print)" onClick={() => entrada.current?.click()}><Icone nome="clipe" /></button>
            <input ref={entrada} type="file" multiple hidden onChange={(e) => { anexar(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          </>
        )}
        <textarea ref={ref} rows={1} value={texto} placeholder={placeholder} aria-label={placeholder}
          onChange={(e) => aoDigitar(e.target.value, e.target.selectionStart)} onKeyDown={tecla}
          onPaste={(e) => { const f = Array.from(e.clipboardData.files); if (f.length && canalAnexos) { e.preventDefault(); anexar(f); } }} />
        <button className="btn-enviar" onClick={enviar} disabled={(!texto.trim() && !prontos.length) || enviando || subindo} aria-label="Enviar" title={subindo ? 'Esperando os anexos subirem' : undefined}><Icone nome="enviar" /></button>
      </div>
    </div>
  );
}
