import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Avatar from './Avatar';
import Icone, { iconeOuDocumento } from './Icone';
import Compositor from './Compositor';
import { Confirmar, NovoSubcanal } from './Janelas';
import { BuscaLocal, Trecho } from './Busca';
import Anexos from './Anexos';
import type { PedidoGaveta } from './GavetaBusca';
import { AvatarConversa, quando } from '../pages/Conversas';
import { chatDb, nomeDe, primeiroNome, useMembros, useMensagens, type Achado, type AnexoNovo, type Citacao, type Conversa, type Membro, type Mensagem } from '../lib/chat';
import { mensagemErro } from '../lib/supabase';
import { useSessao } from '../lib/sessao';
import { useLargura } from '../lib/larguras';
import Alca from './Alca';
import CartaoLocal from './Local';
import Encaminhar from './Encaminhar';
import MenuTema from './MenuTema';
import type { Local } from '../lib/local';

type Janela = 'subcanal' | null;

/** A conversa aberta: cabeçalho (com os subcanais do canal em chips), mensagens ao vivo, caixa de
 *  escrever e, quando aberto, o fio de respostas num painel à direita (?fio=N no endereço). */
export default function ConversaAberta({ id, conversa: c, todas, aoMudar, aoGaveta, aoPagina }: {
  id: string; conversa: Conversa | null; todas: Conversa[]; aoMudar: () => void; aoGaveta: (p: PedidoGaveta) => void;
  /** abre ou fecha a página da conversa (dados, mídias, pessoas) */
  aoPagina: () => void;
}) {
  const { eu } = useSessao();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const fio = params.get('fio') ? Number(params.get('fio')) : null;
  const raiz = c?.pai_id ? todas.find((x) => x.id === c.pai_id) ?? null : c;
  const subs = useMemo(() => (raiz ? todas.filter((x) => x.pai_id === raiz.id).sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')) : []), [todas, raiz]);
  const { membros } = useMembros(id);
  const [janela, setJanela] = useState<Janela>(null);
  const [lFio, setFio, padraoFio] = useLargura('fio');
  const [menu, setMenu] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [fioLido, setFioLido] = useState<{ id: number; n: number } | null>(null);
  // Lupa da conversa e da thread, e a mensagem para onde ir (da busca ou do endereço ?m=N).
  const [lupa, setLupa] = useState(false);
  const [lupaFio, setLupaFio] = useState(false);
  const [realce, setRealce] = useState('');
  const [realceFio, setRealceFio] = useState('');
  const [alvo, setAlvo] = useState<{ id: number; fio: boolean; n: number } | null>(null);
  const alvoUrl = params.get('m') ? Number(params.get('m')) : null;
  useEffect(() => {
    if (alvoUrl) setAlvo((a) => ({ id: alvoUrl, fio: !!params.get('fio'), n: (a?.n ?? 0) + 1 }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alvoUrl]);
  useEffect(() => { if (!fio) { setLupaFio(false); setRealceFio(''); } }, [fio]);

  if (!c || !raiz || !eu) {
    return <section className="conversa-aberta vazio-pagina"><p className="suave">{todas.length ? 'Conversa não encontrada ou você não está nela.' : 'Carregando…'}</p></section>;
  }

  const ehCanal = raiz.tipo === 'canal' || raiz.tipo === 'sistema';
  const souAdmin = raiz.papel === 'admin';
  const titulo = c.pai_id ? `${raiz.nome} › ${c.nome}` : c.nome ?? 'Conversa';
  const sub = c.tipo === 'individual' ? membros.find((m) => m.id !== eu.id)?.email
    : c.descricao ?? `${membros.length} ${membros.length === 1 ? 'pessoa' : 'pessoas'}`;

  async function rpc(fn: string, args: Record<string, unknown>) {
    setMenu(false); setErro(null);
    const { error } = await chatDb().rpc(fn, args);
    if (error) setErro(mensagemErro(error)); else aoMudar();
    return !error;
  }

  const abrirFio = (m: number | null) => { const p = new URLSearchParams(params); p.delete('m'); if (m) p.set('fio', String(m)); else p.delete('fio'); setParams(p); };
  // Ir a um resultado da lupa: resposta de thread abre a thread ao lado.
  const irAchado = (a: Achado, emFio: boolean) => {
    if (!emFio && a.fio_id) { if (fio !== a.fio_id) abrirFio(a.fio_id); setAlvo((x) => ({ id: a.id, fio: true, n: (x?.n ?? 0) + 1 })); return; }
    setAlvo((x) => ({ id: a.id, fio: emFio, n: (x?.n ?? 0) + 1 }));
  };

  return (
    <div className={`area-conversa${fio ? ' com-fio' : ''}`} style={{ '--l-fio': `${lFio}px` } as React.CSSProperties}>
      <section className="conversa-aberta">
        <header className="conversa-cab">
          <button className="btn-icone so-estreito" aria-label="Voltar" onClick={() => nav('/')}><Icone nome="voltar" /></button>
          <button className="avatar-botao" aria-label="Dados da conversa" onClick={aoPagina}><AvatarConversa c={raiz} tam={40} /></button>
          <button className="conversa-titulo" title="Dados da conversa" onClick={aoPagina}>
            <strong>{titulo}</strong>
            <span className="suave pequeno">{sub}</span>
          </button>
          <button className={`btn-icone${lupa ? ' ligado' : ''}`} aria-label="Pesquisar nesta conversa" title="Pesquisar nesta conversa"
            onClick={() => { setLupa((v) => !v); setRealce(''); }}><Icone nome="busca" /></button>
          <div className="menu-ancora">
            <button className="btn-icone" aria-label="Mais opções" onClick={() => setMenu((v) => !v)}><Icone nome="menu" /></button>
            {menu && (
              <div className="menu menu-baixo direita" role="menu" onMouseLeave={() => setMenu(false)}>
                <button role="menuitem" className="menu-item" onClick={() => { setMenu(false); aoPagina(); }}>
                  <Icone nome={raiz.tipo === 'grupo' ? 'grupo' : raiz.tipo === 'individual' ? 'pessoas' : 'canal'} tam={20} />
                  {raiz.tipo === 'grupo' ? 'Dados do grupo' : raiz.tipo === 'individual' ? 'Dados da conversa' : c.pai_id ? 'Dados do subcanal' : 'Dados do canal'}</button>
                <button role="menuitem" className="menu-item" onClick={() => { setMenu(false); aoGaveta({ texto: '', titulo: 'Mensagens favoritas', filtros: { favoritas: true, canais: [c.id], ordem: 'recentes', arquivados: true } }); }}>
                  <Icone nome="estrela" tam={20} /> Mensagens favoritas</button>
                <button role="menuitem" className="menu-item" onClick={() => { setMenu(false); aoGaveta({ texto: '', filtros: { canais: [c.id], arquivados: true } }); }}>
                  <Icone nome="filtro" tam={20} /> Pesquisar com filtros</button>
                {ehCanal && !raiz.arquivado && <button role="menuitem" className="menu-item" onClick={() => { setMenu(false); setJanela('subcanal'); }}><Icone nome="canal" tam={20} /> Novo subcanal</button>}
                {raiz.tipo === 'sistema' && (
                  <button role="menuitem" className="menu-item" onClick={() => rpc('seguir', { p_canal: raiz.id, p_sim: !raiz.na_barra })}>
                    <Icone nome="seguir" tam={20} /> {raiz.na_barra ? 'Deixar de seguir' : 'Seguir'}</button>
                )}
                {ehCanal && souAdmin && (
                  <button role="menuitem" className="menu-item" onClick={() => rpc('arquivar', { p_canal: raiz.id, p_sim: !raiz.arquivado })}>
                    <Icone nome="arquivo" tam={20} /> {raiz.arquivado ? 'Desarquivar' : 'Arquivar canal'}</button>
                )}
                {raiz.tipo !== 'individual' && (
                  <button role="menuitem" className="menu-item" onClick={async () => { if (await rpc('remover', { p_canal: raiz.id, p_pessoa: eu.id })) nav('/'); }}>
                    <Icone nome="sair" tam={20} /> Sair {raiz.tipo === 'grupo' ? 'do grupo' : 'do canal'}</button>
                )}
                <div className="menu-divisor" />
                <MenuTema aoEscolher={() => setMenu(false)} />
              </div>
            )}
          </div>
        </header>
        {lupa && <BuscaLocal key={c.id} filtros={{ canais: [c.id], arquivados: true }} placeholder={`Pesquisar em ${c.pai_id ? c.nome : titulo}`}
          aoIr={(a, b) => { setRealce(b); if (a.fio_id) setRealceFio(b); irAchado(a, false); }} aoFechar={() => { setLupa(false); setRealce(''); }} />}
        {ehCanal && (subs.length > 0 || !raiz.arquivado) && (
          <nav className="chips-sub" aria-label="Subcanais">
            <button className={`chip-filtro${!c.pai_id ? ' ativo' : ''}`} onClick={() => nav(`/c/${raiz.id}`)}>
              Geral{raiz.nao_lidas > 0 && <span className="selo-nao-lidas">{raiz.nao_lidas}</span>}</button>
            {subs.map((s) => (
              <button key={s.id} className={`chip-filtro${s.id === c.id ? ' ativo' : ''}`} onClick={() => nav(`/c/${s.id}`)}>
                {s.nome}{s.nao_lidas > 0 && <span className="selo-nao-lidas">{s.nao_lidas}</span>}</button>
            ))}
            {!raiz.arquivado && <button className="chip-filtro novo" onClick={() => setJanela('subcanal')}><Icone nome="mais" tam={16} /> Subcanal</button>}
          </nav>
        )}
        {erro && <div className="faixa-erro">{erro}<button className="btn-icone" onClick={() => setErro(null)} aria-label="Fechar"><Icone nome="fechar" tam={18} /></button></div>}
        <Fluxo canal={c} membros={membros} arquivado={raiz.arquivado} podeDesarquivar={ehCanal && souAdmin}
          aoDesarquivar={() => rpc('arquivar', { p_canal: raiz.id, p_sim: false })} aoAbrirFio={abrirFio} aoLido={aoMudar} fioLido={fioLido}
          alvo={alvo && !alvo.fio ? alvo : null} realce={realce} />
      </section>
      {fio && (
        <aside className="painel-fio" aria-label="Thread">
          <Alca lado="esq" largura={lFio} aoMudar={setFio} aoPadrao={padraoFio} rotulo="Largura da thread" />
          <header className="conversa-cab">
            <span className="conversa-titulo"><strong>Thread</strong><span className="suave pequeno">{c.nome}</span></span>
            <button className={`btn-icone${lupaFio ? ' ligado' : ''}`} aria-label="Pesquisar na thread" title="Pesquisar na thread"
              onClick={() => { setLupaFio((v) => !v); setRealceFio(''); }}><Icone nome="busca" /></button>
            <button className="btn-icone" aria-label="Favoritas da thread" title="Favoritas da thread"
              onClick={() => aoGaveta({ texto: '', titulo: 'Favoritas da thread', filtros: { favoritas: true, fio, ordem: 'recentes', arquivados: true } })}><Icone nome="estrelaVazia" /></button>
            <button className="btn-icone" aria-label="Fechar thread" onClick={() => abrirFio(null)}><Icone nome="fechar" /></button>
          </header>
          {lupaFio && <BuscaLocal key={fio} filtros={{ fio, arquivados: true }} placeholder="Pesquisar na thread"
            aoIr={(a, b) => { setRealceFio(b); irAchado(a, true); }} aoFechar={() => { setLupaFio(false); setRealceFio(''); }} />}
          <Fluxo key={fio} canal={c} membros={membros} fio={fio} arquivado={raiz.arquivado} podeDesarquivar={false} aoDesarquivar={() => undefined} aoAbrirFio={abrirFio}
            aoLido={() => { aoMudar(); setFioLido((n) => ({ id: fio, n: (n?.n ?? 0) + 1 })); }}
            alvo={alvo && alvo.fio ? alvo : null} realce={realceFio} />
        </aside>
      )}
      {janela === 'subcanal' && <NovoSubcanal pai={raiz} aoFechar={() => setJanela(null)} aoCriar={(sid) => { setJanela(null); aoMudar(); nav(`/c/${sid}`); }} />}
    </div>
  );
}

/** Lista de mensagens (da conversa ou de um fio) com a caixa de escrever embaixo. */
function Fluxo({ canal, membros, fio = null, arquivado, podeDesarquivar, aoDesarquivar, aoAbrirFio, aoLido, fioLido, alvo, realce = '' }: {
  canal: Conversa; membros: Membro[]; fio?: number | null; arquivado: boolean; podeDesarquivar: boolean;
  aoDesarquivar: () => void; aoAbrirFio: (id: number | null) => void; aoLido: () => void;
  /** a thread aberta ao lado foi lida: relê a mãe para tirar o aviso */
  fioLido?: { id: number; n: number } | null;
  /** mensagem para onde rolar e acender (n muda a cada pedido) */
  alvo?: { id: number; n: number } | null;
  /** palavras da busca, destacadas nos balões */
  realce?: string;
}) {
  const { eu } = useSessao();
  const nav = useNavigate();
  const { msgs, carregando, temMais, maisAntigas, erro, reler, carregarDesde } = useMensagens(canal.id, fio);
  useEffect(() => { if (fioLido) reler(fioLido.id); }, [fioLido, reler]);
  const [respondendo, setRespondendo] = useState<Mensagem | null>(null);
  const [editando, setEditando] = useState<Mensagem | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [foco, setFoco] = useState(0);
  const rolagem = useRef<HTMLDivElement>(null);
  const noFim = useRef(true);
  const porId = useMemo(() => new Map(msgs.map((m) => [m.id, m])), [msgs]);

  // Rola para o fim ao abrir e quando chega mensagem com a pessoa já no fim.
  useLayoutEffect(() => {
    const r = rolagem.current;
    if (r && noFim.current) r.scrollTop = r.scrollHeight;
  }, [msgs]);

  // Marca como lido até a última mensagem vista.
  const ultima = msgs.length ? msgs[msgs.length - 1]!.id : 0;
  useEffect(() => {
    if (!ultima) return;
    // o builder do supabase-js só envia o pedido quando é esperado (then/await)
    const pedir = () => fio ? chatDb().rpc('marcar_fio_lido', { p_fio: fio, p_ate: ultima })
                            : chatDb().rpc('marcar_lido', { p_canal: canal.id, p_ate: ultima });
    const marcar = () => { if (document.visibilityState === 'visible') pedir().then(({ error }) => { if (!error) aoLido(); }); };
    marcar();
    document.addEventListener('visibilitychange', marcar);
    return () => document.removeEventListener('visibilitychange', marcar);
  }, [ultima, canal.id, fio]);

  async function enviar(texto: string, mencoes: string[], anexos: AnexoNovo[] = [], local?: Local, citacoes: Citacao[] = []) {
    setFalha(null);
    const cits = citacoes.map((c) => ({ sistema: c.sistema, tipo: c.tipo, id: c.id }));
    const { error } = editando
      ? await chatDb().rpc('editar', { p_mensagem: editando.id, p_texto: texto, p_mencoes: mencoes, p_citacoes: cits })
      : await chatDb().rpc('enviar', { p_canal: canal.id, p_texto: texto, p_mencoes: mencoes, p_resposta_a: respondendo?.id ?? null, p_fio: fio, p_anexos: anexos, ...(local ? { p_local: local } : {}), p_citacoes: cits });
    if (error) { setFalha(mensagemErro(error)); return false; }
    noFim.current = true;
    setRespondendo(null); setEditando(null);
    return true;
  }

  const [aApagar, setAApagar] = useState<Mensagem | null>(null);
  // Encaminhar: escolhe as mensagens (seleção, como no WhatsApp) e depois para quem.
  const [selecao, setSelecao] = useState<Set<number> | null>(null);
  const [escolherDestino, setEscolherDestino] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => { setSelecao(null); setEscolherDestino(false); }, [canal.id]);
  useEffect(() => {
    if (!selecao) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !escolherDestino) setSelecao(null); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [selecao, escolherDestino]);
  useEffect(() => { if (!aviso) return; const t = window.setTimeout(() => setAviso(null), 4000); return () => window.clearTimeout(t); }, [aviso]);
  const alternarSel = (id: number) => setSelecao((x) => { const n = new Set(x ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  function encaminhado(canais: string[]) {
    const n = selecao?.size ?? 0;
    setEscolherDestino(false); setSelecao(null);
    if (canais.length === 1 && canais[0] !== canal.id) { nav(`/c/${canais[0]}`); return; }
    setAviso(`${n === 1 ? 'Mensagem encaminhada' : `${n} mensagens encaminhadas`}${canais.length > 1 ? ` para ${canais.length} conversas` : ''}.`);
  }
  const [soltos, setSoltos] = useState<{ files: File[]; n: number } | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const podeAnexar = !arquivado && !editando;
  async function apagar(m: Mensagem) {
    const { error } = await chatDb().rpc('apagar', { p_mensagem: m.id });
    if (error) setFalha(mensagemErro(error));
  }

  async function favoritar(m: Mensagem) {
    const { error } = await chatDb().rpc('favoritar', { p_mensagem: m.id, p_sim: !m.favorita });
    if (error) setFalha(mensagemErro(error)); else reler(m.id);
  }

  const irPara = (mid: number) => {
    const el = document.getElementById(`m${fio ?? ''}-${mid}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('acesa'); void el.offsetWidth; el.classList.add('acesa');
  };

  // Vai até a mensagem pedida, carregando as mais antigas se ela ainda não está na tela.
  const alvoFeito = useRef(0);
  const alvoTentou = useRef(0);
  useEffect(() => {
    if (!alvo || carregando || alvoFeito.current === alvo.n) return;
    noFim.current = false;
    if (porId.has(alvo.id)) {
      alvoFeito.current = alvo.n;
      requestAnimationFrame(() => irPara(alvo.id));
    } else if (alvoTentou.current !== alvo.n) {
      alvoTentou.current = alvo.n;
      carregarDesde(alvo.id);
    } else alvoFeito.current = alvo.n;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alvo, carregando, porId]);

  return (
    <>
      <div className={`mensagens${arrastando ? ' arrastando' : ''}`} ref={rolagem}
        onDragOver={(e) => { if (podeAnexar && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setArrastando(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setArrastando(false); }}
        onDrop={(e) => { setArrastando(false); if (!podeAnexar) return; e.preventDefault(); const f = Array.from(e.dataTransfer.files); if (f.length) setSoltos((x) => ({ files: f, n: (x?.n ?? 0) + 1 })); }} onScroll={(e) => { const r = e.currentTarget; noFim.current = r.scrollHeight - r.scrollTop - r.clientHeight < 80; }}>
        {temMais && <button className="btn texto antigas" onClick={() => { noFim.current = false; maisAntigas(); }}>Mensagens anteriores</button>}
        {carregando && <div className="suave centro">Carregando…</div>}
        {erro && <div className="erro centro">{erro}</div>}
        {!carregando && !msgs.length && <div className="vazio-conversa suave">{arquivado ? 'Canal arquivado, sem mensagens.' : 'Nenhuma mensagem ainda. Escreva a primeira.'}</div>}
        {msgs.map((m, i) => {
          const ant = msgs[i - 1];
          const novoDia = !ant || new Date(ant.criado_em).toDateString() !== new Date(m.criado_em).toDateString();
          const seguida = !novoDia && ant && ant.autor_id === m.autor_id && !m.resposta_a
            && new Date(m.criado_em).getTime() - new Date(ant.criado_em).getTime() < 5 * 60_000;
          return (
            <Fragment key={m.id}>
              {fio && i === 1 && <div className="dia fio-sep"><span>{msgs.length - 1} {msgs.length === 2 ? 'resposta' : 'respostas'}</span></div>}
              {novoDia && <div className="dia"><span>{dia(m.criado_em)}</span></div>}
              <Balao m={m} minha={m.autor_id === eu?.id} seguida={!!seguida} mostrarNome={canal.tipo !== 'individual'}
                citada={m.resposta_a ? porId.get(m.resposta_a) ?? null : null} membros={membros} idDom={`m${fio ?? ''}-${m.id}`}
                emFio={!!fio} somenteLeitura={arquivado}
                aoResponder={() => { setEditando(null); setRespondendo(m); setFoco((f) => f + 1); }}
                aoFio={() => aoAbrirFio(m.id)} aoEditar={() => { setRespondendo(null); setEditando(m); setFoco((f) => f + 1); }}
                aoApagar={() => setAApagar(m)} aoIrPara={irPara} realce={realce} aoFavoritar={() => favoritar(m)}
                selecionando={!!selecao} selecionada={!!selecao?.has(m.id)} aoSelecionar={() => alternarSel(m.id)}
                aoEncaminhar={() => setSelecao(new Set([m.id]))} />
            </Fragment>
          );
        })}
      </div>
      {aApagar && <Confirmar texto="Tem certeza que deseja excluir essa mensagem?" botao="Excluir"
        aoConfirmar={() => apagar(aApagar)} aoFechar={() => setAApagar(null)} />}
      {escolherDestino && selecao && <Encaminhar mensagens={[...selecao].sort((a, b) => a - b)} aoFechar={() => setEscolherDestino(false)} aoFeito={encaminhado} />}
      {aviso && <div className="faixa-ok" role="status"><Icone nome="ok" tam={18} /> {aviso}</div>}
      {falha && <div className="faixa-erro">{falha}<button className="btn-icone" onClick={() => setFalha(null)} aria-label="Fechar"><Icone nome="fechar" tam={18} /></button></div>}
      {selecao ? (
        <div className="barra-selecao">
          <button className="btn-icone" aria-label="Cancelar seleção" title="Cancelar (Esc)" onClick={() => setSelecao(null)}><Icone nome="fechar" /></button>
          <span>{selecao.size === 0 ? 'Escolha as mensagens' : selecao.size === 1 ? '1 mensagem selecionada' : `${selecao.size} mensagens selecionadas`}</span>
          <span className="espaco" />
          <button className="btn primario" disabled={!selecao.size} onClick={() => setEscolherDestino(true)}><Icone nome="encaminhar" tam={18} /> Encaminhar</button>
        </div>
      ) : arquivado ? (
        <div className="faixa-arquivado">
          <Icone nome="arquivo" tam={20} /> Canal arquivado: dá para ler, não para escrever.
          {podeDesarquivar && <button className="btn texto" onClick={aoDesarquivar}>Desarquivar</button>}
        </div>
      ) : canal.so_admin_envia && canal.papel !== 'admin' ? (
        <div className="faixa-arquivado"><Icone nome="canal" tam={20} /> Só os administradores enviam mensagens aqui.</div>
      ) : (
        <Compositor membros={membros} euId={eu?.id ?? ''} aoEnviar={enviar} foco={foco}
          canalAnexos={editando ? undefined : canal.id} soltos={soltos}
          inicial={editando?.texto ?? ''} mencoesIniciais={editando?.mencoes ?? []} citacoesIniciais={editando?.citacoes ?? []}
          placeholder={fio ? 'Responder na thread' : editando ? 'Editar mensagem' : 'Mensagem'}
          aoCancelar={editando || respondendo ? () => { setEditando(null); setRespondendo(null); } : undefined}
          acima={(respondendo || editando) && (
            <div className="compositor-acima">
              <div className="citacao">
                <strong>{editando ? 'Editando' : `Respondendo a ${primeiroNome({ nome: respondendo!.autor_nome, email: respondendo!.autor_email })}`}</strong>
                <span>{(editando ?? respondendo)!.texto}</span>
              </div>
              <button className="btn-icone" aria-label="Cancelar" onClick={() => { setEditando(null); setRespondendo(null); }}><Icone nome="fechar" tam={20} /></button>
            </div>
          )} />
      )}
    </>
  );
}

function dia(iso: string) {
  const d = new Date(iso); const h = new Date();
  const dias = Math.floor((new Date(h.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  if (dias === 0) return 'Hoje';
  if (dias === 1) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { weekday: dias < 7 ? 'long' : undefined, day: '2-digit', month: 'long', year: d.getFullYear() === h.getFullYear() ? undefined : 'numeric' });
}

function Balao({ m, minha, seguida, mostrarNome, citada, membros, idDom, emFio, somenteLeitura, aoResponder, aoFio, aoEditar, aoApagar, aoIrPara, realce, aoFavoritar,
  selecionando, selecionada, aoSelecionar, aoEncaminhar }: {
  m: Mensagem; minha: boolean; seguida: boolean; mostrarNome: boolean; citada: Mensagem | null; membros: Membro[]; idDom: string;
  emFio: boolean; somenteLeitura: boolean; aoResponder: () => void; aoFio: () => void; aoEditar: () => void; aoApagar: () => void; aoIrPara: (id: number) => void;
  realce: string; aoFavoritar: () => void;
  /** modo de seleção (encaminhar): o clique marca ou desmarca a mensagem */
  selecionando: boolean; selecionada: boolean; aoSelecionar: () => void; aoEncaminhar: () => void;
}) {
  const apagada = !!m.apagado_em;
  const autor = { nome: m.autor_nome, email: m.autor_email };
  const hora = new Date(m.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!ctx) return;
    const fechar = () => setCtx(null);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setCtx(null); };
    document.addEventListener('mousedown', fechar); document.addEventListener('keydown', esc);
    document.addEventListener('scroll', fechar, true);
    return () => { document.removeEventListener('mousedown', fechar); document.removeEventListener('keydown', esc); document.removeEventListener('scroll', fechar, true); };
  }, [ctx]);
  const acao = (f: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); setCtx(null); f(); };
  return (
    <div id={idDom} className={`linha-msg${minha ? ' minha' : ''}${seguida ? ' seguida' : ''}${ctx ? ' com-menu' : ''}${selecionando ? ' selecionando' : ''}${selecionada ? ' selecionada' : ''}`}
      onClickCapture={selecionando ? (e) => { e.preventDefault(); e.stopPropagation(); if (!apagada) aoSelecionar(); } : undefined}
      onContextMenu={(e) => { if (apagada || selecionando) return; e.preventDefault(); setCtx({ x: Math.min(e.clientX, window.innerWidth - 240), y: Math.min(e.clientY, window.innerHeight - 260) }); }}>
      {ctx && (
        <div className="menu menu-ctx" role="menu" style={{ left: ctx.x, top: ctx.y }} onMouseDown={(e) => e.stopPropagation()}>
          {!somenteLeitura && <button role="menuitem" className="menu-item" onClick={acao(aoResponder)}><Icone nome="responder" tam={20} /> Responder</button>}
          {!somenteLeitura && !emFio && <button role="menuitem" className="menu-item" onClick={acao(aoFio)}><Icone nome="fio" tam={20} /> Abrir thread</button>}
          <button role="menuitem" className="menu-item" onClick={acao(aoEncaminhar)}><Icone nome="encaminhar" tam={20} /> Encaminhar</button>
          <button role="menuitem" className="menu-item" onClick={acao(() => navigator.clipboard?.writeText(m.texto ?? ''))}><Icone nome="copiar" tam={20} /> Copiar texto</button>
          <button role="menuitem" className="menu-item" onClick={acao(aoFavoritar)}><Icone nome={m.favorita ? 'estrela' : 'estrelaVazia'} tam={20} /> {m.favorita ? 'Desfavoritar' : 'Favoritar'}</button>
          {minha && !somenteLeitura && !m.encaminhada && (m.texto || !m.local) && <button role="menuitem" className="menu-item" onClick={acao(aoEditar)}><Icone nome="editar" tam={20} /> Editar</button>}
          {minha && !somenteLeitura && <button role="menuitem" className="menu-item" onClick={acao(aoApagar)}><Icone nome="apagar" tam={20} /> Apagar</button>}
        </div>
      )}
      {selecionando && <span className={`marca-sel${apagada ? ' vaga' : ''}`} aria-hidden>{selecionada && <Icone nome="ok" tam={16} />}</span>}
      {!minha && (seguida ? <span className="avatar-vago" /> : <Avatar nome={nomeDe(autor)} foto={m.autor_foto} tam={32} />)}
      <div className="balao-col">
        <div className={`balao${apagada ? ' apagada' : ''}`}>
          {mostrarNome && !minha && !seguida && <div className="balao-autor">{nomeDe(autor)}</div>}
          {m.encaminhada && !apagada && <div className="balao-encaminhada"><Icone nome="encaminhar" tam={14} /> Encaminhada</div>}
          {citada && (
            <button className="citacao" onClick={() => aoIrPara(citada.id)}>
              <strong>{citada.autor_id === m.autor_id && minha ? 'Você' : nomeDe({ nome: citada.autor_nome, email: citada.autor_email })}</strong>
              <span>{citada.apagado_em ? 'Mensagem apagada' : citada.texto}</span>
            </button>
          )}
          {!apagada && m.anexos?.length > 0 && <Anexos anexos={m.anexos} />}
          {!apagada && m.local && <CartaoLocal local={m.local} />}
          <div className={`balao-texto${!apagada && !m.texto ? ' so-hora' : ''}`}>
            {apagada ? <em>Mensagem apagada</em> : <Texto texto={m.texto ?? ''} mencoes={m.mencoes} citacoes={m.citacoes ?? []} membros={membros} realce={realce} />}
            <span className="balao-hora">{m.favorita && <span className="balao-estrela" title="Favorita"><Icone nome="estrela" tam={14} /></span>}{m.editado_em && !apagada ? 'editada · ' : ''}{hora}</span>
          </div>
        </div>
        {!emFio && m.respostas > 0 && (
          <button className={`link-fio${m.respostas_nao_lidas > 0 ? ' nova' : ''}`} onClick={aoFio}>
            <Icone nome="fio" tam={16} /> {m.respostas} {m.respostas === 1 ? 'resposta' : 'respostas'}
            {m.respostas_nao_lidas > 0 && <span className="selo-nao-lidas" title="Respostas não lidas">{m.respostas_nao_lidas}</span>}
            {m.ultima_resposta_em && <span className="suave"> · última {quando(m.ultima_resposta_em).toLowerCase()}</span>}
          </button>
        )}
      </div>
      {!apagada && !selecionando && (
        <div className="acoes-msg" role="toolbar" aria-label="Ações da mensagem">
          {!somenteLeitura && <button className="btn-icone" title="Responder" aria-label="Responder" onClick={aoResponder}><Icone nome="responder" tam={18} /></button>}
          <button className="btn-icone" title={m.favorita ? 'Desfavoritar' : 'Favoritar'} aria-label={m.favorita ? 'Desfavoritar' : 'Favoritar'} onClick={aoFavoritar}><Icone nome={m.favorita ? 'estrela' : 'estrelaVazia'} tam={18} /></button>
          {!somenteLeitura && !emFio && <button className="btn-icone" title="Abrir thread" aria-label="Abrir thread" onClick={aoFio}><Icone nome="fio" tam={18} /></button>}
          <button className="btn-icone" title="Encaminhar" aria-label="Encaminhar" onClick={aoEncaminhar}><Icone nome="encaminhar" tam={18} /></button>
          <button className="btn-icone" title="Copiar texto" aria-label="Copiar texto" onClick={() => navigator.clipboard?.writeText(m.texto ?? '')}><Icone nome="copiar" tam={18} /></button>
          {minha && !somenteLeitura && !m.encaminhada && (m.texto || !m.local) && <button className="btn-icone" title="Editar" aria-label="Editar" onClick={aoEditar}><Icone nome="editar" tam={18} /></button>}
          {minha && !somenteLeitura && <button className="btn-icone" title="Apagar" aria-label="Apagar" onClick={aoApagar}><Icone nome="apagar" tam={18} /></button>}
        </div>
      )}
    </div>
  );
}

/** Texto com os @ das pessoas marcadas destacados, as citações de objetos como chip (abre no sistema
 *  dono, que confere o acesso) e os links clicáveis. */
function Texto({ texto, mencoes, citacoes = [], membros, realce = '' }: { texto: string; mencoes: string[]; citacoes?: Citacao[]; membros: Membro[]; realce?: string }) {
  const simples = (t: string, k: number) => (realce ? <Trecho key={`r${k}`} texto={t} busca={realce} raio={1e9} /> : t);
  const nomes = mencoes.map((id) => membros.find((x) => x.id === id)).filter((x): x is Membro => !!x)
    .map((p) => `@${nomeDe(p)}`).sort((a, b) => b.length - a.length);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cits = [...citacoes].sort((a, b) => b.rotulo.length - a.rotulo.length);
  const partes = [...nomes.map(esc), ...cits.map((c) => esc(c.rotulo)), 'https?://[^\\s]+'];
  const re = new RegExp(`(${partes.join('|')})`, 'g');
  const out: ReactNode[] = [];
  let ultimo = 0; let k = 0;
  for (const mm of texto.matchAll(re)) {
    const i = mm.index ?? 0;
    if (i > ultimo) out.push(simples(texto.slice(ultimo, i), k++));
    const t = mm[0];
    const c = cits.find((x) => x.rotulo === t);
    if (c) {
      const dentro = <><Icone nome={iconeOuDocumento(c.icone)} tam={16} /> {c.rotulo}</>;
      const dica = [c.nome, c.ativo === false ? 'inativo no sistema' : null].filter(Boolean).join(' · ') || undefined;
      out.push(c.url
        ? <a key={k++} className="citacao-chip" href={c.url} target="_blank" rel="noreferrer noopener" title={dica}>{dentro}</a>
        : <span key={k++} className="citacao-chip" title={dica}>{dentro}</span>);
      ultimo = i + t.length; continue;
    }
    out.push(t.startsWith('@')
      ? <span key={k++} className="mencao">{t}</span>
      : <a key={k++} href={t} target="_blank" rel="noreferrer noopener">{t}</a>);
    ultimo = i + t.length;
  }
  if (ultimo < texto.length) out.push(simples(texto.slice(ultimo), k++));
  return <>{out}</>;
}
