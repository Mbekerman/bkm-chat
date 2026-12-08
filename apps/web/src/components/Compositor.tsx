import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import Avatar from './Avatar';
import Icone, { iconeOuDocumento } from './Icone';
import Camera from './Camera';
import { EnviarLocal } from './Local';
import type { Local } from '../lib/local';
import { chatDb, ehImagem, filtrarPessoas, LIMITE_ANEXO, MAX_ANEXOS, nomeDe, subirAnexo, tamanhoLegivel, type AnexoNovo, type Citacao, type Membro, type TipoCitavel } from '../lib/chat';

interface Arquivo { id: string; file: File; previa: string | null; anexo?: AnexoNovo; erro?: string }

/** Caixa de escrever: Enter envia, Shift+Enter quebra a linha, Esc cancela a edição ou a resposta.
 *  O @ abre a lista de quem está na conversa (só eles podem ser marcados). A barra abre os tipos de
 *  objeto dos sistemas (/t terreno, /pedido...) e, depois do atalho, os objetos que a pessoa pode citar. */
export default function Compositor({ membros, euId, aoEnviar, inicial = '', mencoesIniciais = [], citacoesIniciais = [], placeholder, acima, aoCancelar, foco, canalAnexos, soltos }: {
  membros: Membro[];
  euId: string;
  aoEnviar: (texto: string, mencoes: string[], anexos: AnexoNovo[], local?: Local, citacoes?: Citacao[]) => Promise<boolean>;
  citacoesIniciais?: Citacao[];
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
  const [citadas, setCitadas] = useState<Citacao[]>(citacoesIniciais);
  const barra = useBarra();
  const [enviando, setEnviando] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const grav = useGravador();
  const [menuClipe, setMenuClipe] = useState(false);
  const [janela, setJanela] = useState<'camera' | 'local' | null>(null);
  useEffect(() => {
    if (!menuClipe) return;
    const fora = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.clipe-ancora')) setMenuClipe(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [menuClipe]);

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

  useEffect(() => { setTexto(inicial); setMarcadas(mencoesIniciais); setCitadas(citacoesIniciais); /* eslint-disable-next-line */ }, [inicial]);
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
    barra.ler(m ? null : v.slice(0, caret));
  }

  /** Troca o pedaço da barra (/t vil) pelo texto escolhido. */
  function trocarBarra(por: string, aoFim?: () => void) {
    const t = ref.current!; const caret = t.selectionStart;
    const antes = texto.slice(0, caret).replace(/\/[a-z0-9]{0,12}(?: [^\n/]{0,40})?$/i, por);
    setTexto(antes + texto.slice(caret)); setSel(0);
    aoFim?.();
    barra.ler(antes);
    requestAnimationFrame(() => { t.focus(); t.setSelectionRange(antes.length, antes.length); });
  }
  function escolherCit(i: number) {
    const o = barra.itens[i]; if (!o) return;
    if (o.k === 'tipo') trocarBarra(`/${o.t.atalho} `);
    else trocarBarra(`${o.c.rotulo} `, () => setCitadas((a) => (a.some((x) => x.rotulo === o.c.rotulo) ? a : [...a, o.c])));
  }

  function escolher(p: Membro) {
    const t = ref.current!; const caret = t.selectionStart;
    const antes = texto.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${nomeDe(p)} `);
    const novo = antes + texto.slice(caret);
    setTexto(novo); setTermo(null);
    setMarcadas((a) => (a.includes(p.id) ? a : [...a, p.id]));
    requestAnimationFrame(() => { t.focus(); t.setSelectionRange(antes.length, antes.length); });
  }

  async function enviarAudio() {
    const file = await grav.parar();
    if (!file || !canalAnexos) return;
    setEnviando(true); setAviso(null);
    try {
      const anexo = await subirAnexo(canalAnexos, file);
      await aoEnviar('', [], [anexo]);
    } catch (e) { setAviso(`O áudio não foi enviado: ${e instanceof Error ? e.message : String(e)}`); }
    setEnviando(false);
  }
  useEffect(() => { if (grav.limite) enviarAudio(); /* eslint-disable-next-line */ }, [grav.limite]);

  async function enviar() {
    const limpo = texto.trim();
    if ((!limpo && !prontos.length) || enviando || subindo) return;
    const mencoes = marcadas.filter((id) => { const p = membros.find((m) => m.id === id); return p && limpo.includes(`@${nomeDe(p)}`); });
    setEnviando(true);
    const citacoes = citadas.filter((c) => limpo.includes(c.rotulo));
    const ok = await aoEnviar(limpo, mencoes, prontos, undefined, citacoes);
    setEnviando(false);
    if (ok) { setTexto(''); setMarcadas([]); setCitadas([]); barra.ler(null); arquivos.forEach((a) => a.previa && URL.revokeObjectURL(a.previa)); setArquivos([]); setAviso(null); }
  }

  function tecla(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (opcoes.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => (s + 1) % opcoes.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => (s - 1 + opcoes.length) % opcoes.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); escolher(opcoes[sel]!); return; }
      if (e.key === 'Escape') { e.preventDefault(); setTermo(null); return; }
    }
    if (barra.itens.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => (s + 1) % barra.itens.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => (s - 1 + barra.itens.length) % barra.itens.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); escolherCit(sel); return; }
      if (e.key === 'Escape') { e.preventDefault(); barra.ler(null); return; }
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
      {!opcoes.length && barra.itens.length > 0 && (
        <div className="lista-mencao" role="listbox" aria-label="Citar">
          {barra.itens.map((o, i) => (
            <button key={o.k === 'tipo' ? `${o.t.sistema}.${o.t.tipo}` : `${o.c.sistema}.${o.c.tipo}.${o.c.id}`} role="option" aria-selected={i === sel}
              className={`opcao-mencao${i === sel ? ' sel' : ''}`} onMouseDown={(e) => { e.preventDefault(); escolherCit(i); }}>
              <span className="opcao-icone"><Icone nome={iconeOuDocumento(o.k === 'tipo' ? o.t.icone : o.icone)} tam={20} /></span>
              {o.k === 'tipo'
                ? <><span>/{o.t.atalho}</span> <span className="suave pequeno">{o.t.nome} · {o.t.sistema_nome}</span></>
                : <><span>{o.c.rotulo}</span> {o.c.nome && <span className="suave pequeno">{o.c.nome}</span>}</>}
            </button>
          ))}
        </div>
      )}
      {(arquivos.length > 0 || aviso || (enviando && grav.estado === 'parado' && !texto)) && (
        <div className="bandeja">
          {arquivos.map((a) => (
            <div key={a.id} className={`bandeja-item${a.erro ? ' erro' : ''}`} title={a.erro ?? a.file.name}>
              {a.previa ? <img src={a.previa} alt="" /> : <span className="anexo-ext">{a.file.name.includes('.') ? a.file.name.split('.').pop()!.toUpperCase().slice(0, 4) : 'ARQ'}</span>}
              <span className="bandeja-nome">{a.file.name}<span className="suave pequeno">{a.erro ? a.erro : a.anexo ? tamanhoLegivel(a.file.size) : 'Enviando…'}</span></span>
              <button className="btn-icone" aria-label={`Tirar ${a.file.name}`} onClick={() => tirar(a.id)}><Icone nome="fechar" tam={18} /></button>
            </div>
          ))}
          {aviso && <div className="bandeja-aviso">{aviso}</div>}
          {!aviso && !arquivos.length && enviando && <div className="bandeja-aviso suave">Enviando o áudio…</div>}
        </div>
      )}
      {grav.estado !== 'parado' ? (
        <div className="compositor-linha gravando">
          <button className="btn-icone" aria-label="Descartar o áudio" title="Descartar" onClick={grav.cancelar}><Icone nome="apagar" /></button>
          <span className="grav-ponto" aria-hidden="true" />
          <span className="grav-tempo" aria-live="off">{grav.estado === 'pedindo' ? 'Liberando o microfone…' : relogio(grav.segundos)}</span>
          <span className="espaco suave pequeno">{grav.estado === 'gravando' ? 'Gravando' : ''}</span>
          <button className="btn-enviar" onClick={enviarAudio} disabled={grav.estado !== 'gravando' || enviando} aria-label="Enviar áudio"><Icone nome="enviar" /></button>
        </div>
      ) : (
      <div className="compositor-linha">
        {canalAnexos && (
          <>
            <div className="clipe-ancora">
              <button className={`btn-icone btn-clipe${menuClipe ? ' ligado' : ''}`} aria-label="Anexar" aria-haspopup="menu" aria-expanded={menuClipe}
                title="Anexar (ou arraste, ou cole um print)" onClick={() => setMenuClipe((v) => !v)}><Icone nome="clipe" /></button>
              {menuClipe && (
                <div className="menu menu-clipe" role="menu">
                  <button role="menuitem" className="menu-item" onClick={() => { setMenuClipe(false); entrada.current?.click(); }}><Icone nome="documento" tam={20} /> Documento ou foto</button>
                  <button role="menuitem" className="menu-item" onClick={() => { setMenuClipe(false); setJanela('camera'); }}><Icone nome="camera" tam={20} /> Câmera</button>
                  <button role="menuitem" className="menu-item" onClick={() => { setMenuClipe(false); setJanela('local'); }}><Icone nome="local" tam={20} /> Localização</button>
                </div>
              )}
            </div>
            <input ref={entrada} type="file" multiple hidden onChange={(e) => { anexar(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
            {janela === 'camera' && <Camera aoFechar={() => setJanela(null)} aoUsar={(f) => { setJanela(null); anexar([f]); }} />}
            {janela === 'local' && <EnviarLocal aoFechar={() => setJanela(null)} aoEnviar={(l) => aoEnviar('', [], [], l)} />}
          </>
        )}
        <textarea ref={ref} rows={1} value={texto} placeholder={placeholder} aria-label={placeholder}
          onChange={(e) => aoDigitar(e.target.value, e.target.selectionStart)} onKeyDown={tecla}
          onPaste={(e) => { const f = Array.from(e.clipboardData.files); if (f.length && canalAnexos) { e.preventDefault(); anexar(f); } }} />
        {canalAnexos && !texto.trim() && !arquivos.length ? (
          <button className="btn-enviar microfone" onClick={async () => { setAviso(null); const e = await grav.comecar(); if (e) setAviso(e); }}
            disabled={enviando} aria-label="Gravar áudio" title="Gravar áudio"><Icone nome="microfone" /></button>
        ) : (
        <button className="btn-enviar" onClick={enviar} disabled={(!texto.trim() && !prontos.length) || enviando || subindo} aria-label="Enviar" title={subindo ? 'Esperando os anexos subirem' : undefined}><Icone nome="enviar" /></button>
        )}
      </div>
      )}
    </div>
  );
}

const relogio = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const MAX_AUDIO_S = 30 * 60;

/** Gravador de áudio do navegador (MediaRecorder). Opus em WebM onde há (Chrome, Edge, Firefox),
 *  senão MP4/AAC (Safari). Para sozinho e envia aos 30 minutos. */
function useGravador() {
  const [estado, setEstado] = useState<'parado' | 'pedindo' | 'gravando'>('parado');
  const [segundos, setSegundos] = useState(0);
  const [limite, setLimite] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const partes = useRef<Blob[]>([]);
  const inicio = useRef(0);

  useEffect(() => {
    if (estado !== 'gravando') return;
    const iv = window.setInterval(() => {
      const s = (Date.now() - inicio.current) / 1000;
      setSegundos(s);
      if (s >= MAX_AUDIO_S) setLimite((n) => n + 1);
    }, 250);
    return () => window.clearInterval(iv);
  }, [estado]);
  useEffect(() => () => { rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  async function comecar(): Promise<string | null> {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return 'Este navegador não grava áudio.';
    setEstado('pedindo');
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setEstado('parado'); return 'Sem acesso ao microfone. Libere em Microfone, no cadeado ao lado do endereço do site.'; }
    const tipo = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream, tipo ? { mimeType: tipo, audioBitsPerSecond: 32000 } : undefined);
    partes.current = [];
    r.ondataavailable = (e) => { if (e.data.size) partes.current.push(e.data); };
    r.start(1000);
    rec.current = r; inicio.current = Date.now(); setSegundos(0); setEstado('gravando');
    return null;
  }

  function encerrar(): Promise<Blob | null> {
    const r = rec.current;
    if (!r) return Promise.resolve(null);
    return new Promise((ok) => {
      r.onstop = () => {
        r.stream.getTracks().forEach((t) => t.stop());
        ok(partes.current.length ? new Blob(partes.current, { type: (r.mimeType || 'audio/webm').split(';')[0] }) : null);
      };
      if (r.state !== 'inactive') r.stop(); else r.onstop(new Event('stop'));
      rec.current = null; setEstado('parado');
    });
  }

  async function parar(): Promise<File | null> {
    const blob = await encerrar();
    if (!blob) return null;
    const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
    const d = new Date();
    const nome = `Áudio ${d.toLocaleDateString('pt-BR').replace(/\//g, '-')} ${d.toTimeString().slice(0, 5).replace(':', 'h')}.${ext}`;
    return new File([blob], nome, { type: blob.type });
  }

  return { estado, segundos, limite, comecar, parar, cancelar: () => { encerrar(); } };
}

type ItemBarra = { k: 'tipo'; t: TipoCitavel } | { k: 'objeto'; c: Citacao; icone: string | null };

/** Citação pela barra: lê o fim do texto (até o cursor) e devolve os tipos (/pe → /pedido) ou, depois
 *  do atalho e de um espaço, os objetos que a pessoa pode citar daquele tipo. */
function useBarra() {
  const [tipos, setTipos] = useState<TipoCitavel[] | null>(null);
  const [itens, setItens] = useState<ItemBarra[]>([]);
  const pedido = useRef(0);
  const carregou = useRef(false);

  async function ler(antes: string | null) {
    const n = ++pedido.current;
    const m = antes === null ? null : /(?:^|\s)\/([a-z0-9]{0,12})(?: ([^\n/]{0,40}))?$/i.exec(antes);
    if (!m) { setItens([]); return; }
    let ts = tipos;
    if (!ts) {
      if (carregou.current) return;
      carregou.current = true;
      const { data } = await chatDb().rpc('tipos_citaveis');
      ts = (data ?? []) as TipoCitavel[]; setTipos(ts);
      if (n !== pedido.current) return;
    }
    const atalho = m[1]!.toLowerCase();
    if (m[2] === undefined) {
      setItens(ts.filter((t) => t.atalho.startsWith(atalho)).slice(0, 8).map((t) => ({ k: 'tipo', t })));
      return;
    }
    const t = ts.find((x) => x.atalho === atalho);
    if (!t) { setItens([]); return; }
    const { data } = await chatDb().rpc('buscar_citaveis', { p_sistema: t.sistema, p_tipo: t.tipo, p_termo: m[2], p_limite: 8 });
    if (n !== pedido.current) return;
    setItens(((data ?? []) as { sistema: string; tipo: string; id: string; nome: string | null; rotulo: string }[])
      .map((o) => ({ k: 'objeto', c: { sistema: o.sistema, tipo: o.tipo, id: o.id, rotulo: o.rotulo, nome: o.nome }, icone: t.icone })));
  }
  return { itens, ler };
}
