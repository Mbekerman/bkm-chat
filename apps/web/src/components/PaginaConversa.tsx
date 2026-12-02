import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Avatar from './Avatar';
import Icone from './Icone';
import { Audio, CartaoArquivo, Visualizador, useUrl } from './Anexos';
import { Confirmar, Janela, SeletorPessoas } from './Janelas';
import type { PedidoGaveta } from './GavetaBusca';
import { AvatarConversa } from '../pages/Conversas';
import {
  chatDb, nomeDe, trocarFoto, useMembros,
  type Contagem, type Conversa, type ItemConteudo, type TipoConteudo,
} from '../lib/chat';
import { mensagemErro } from '../lib/supabase';
import { useSessao } from '../lib/sessao';

const data = (s: string) => new Date(s).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

/** Página da conversa, como os "Dados do grupo" do WhatsApp: foto, nome e descrição (editados no
 *  lugar por quem pode), mídias, links e arquivos, favoritas, permissões (admin), pessoas e sair. */
export default function PaginaConversa({ c, todas, aoFechar, aoMudar, aoGaveta, alca }: {
  alca?: React.ReactNode;
  c: Conversa; todas: Conversa[]; aoFechar: () => void; aoMudar: () => void; aoGaveta: (p: PedidoGaveta) => void;
}) {
  const { eu } = useSessao();
  const nav = useNavigate();
  const raiz = c.pai_id ? todas.find((x) => x.id === c.pai_id) ?? c : c;
  const { membros } = useMembros(raiz.id);
  const [erro, setErro] = useState<string | null>(null);
  const [adicionando, setAdicionando] = useState(false);
  const [confirmar, setConfirmar] = useState<{ texto: string; botao: string; fazer: () => void } | null>(null);
  const [menuDe, setMenuDe] = useState<string | null>(null);
  const [aba, setAba] = useState<TipoConteudo>('midias');
  const [cont, setCont] = useState<Contagem | null>(null);
  const [nVisto, setNVisto] = useState(0);
  const arquivoFoto = useRef<HTMLInputElement>(null);
  const [subindoFoto, setSubindoFoto] = useState(false);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !adicionando && !confirmar) aoFechar(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [aoFechar, adicionando, confirmar]);

  useEffect(() => {
    let vivo = true;
    chatDb().rpc('conteudo_contagem', { p_canal: c.id }).then(({ data: d }) => { if (vivo) setCont(((d as Contagem[] | null) ?? [])[0] ?? null); });
    return () => { vivo = false; };
  }, [c.id, nVisto]);

  const individual = c.tipo === 'individual';
  const grupo = raiz.tipo === 'grupo';
  const ehCanal = raiz.tipo === 'canal' || raiz.tipo === 'sistema';
  const souAdmin = raiz.papel === 'admin';
  const outro = individual ? membros.find((m) => m.id !== eu?.id) : undefined;
  const temFoto = !c.pai_id && (c.tipo === 'canal' || c.tipo === 'grupo');
  const podeNome = c.pode_editar && !(c.tipo === 'sistema' && !c.pai_id);
  const podeConvidar = !raiz.arquivado && !individual && (grupo ? souAdmin || !raiz.so_admin_convida : souAdmin);
  const titulo = individual ? 'Dados da conversa' : grupo ? 'Dados do grupo' : c.pai_id ? 'Dados do subcanal' : 'Dados do canal';
  const criador = membros.find((m) => m.id === c.criado_por);
  const subsDe = (x: Conversa) => (x.pai_id ? [] : todas.filter((y) => y.pai_id === x.id));

  async function rpc(fn: string, args: Record<string, unknown>) {
    setErro(null); setMenuDe(null);
    const { error } = await chatDb().rpc(fn, args);
    if (error) setErro(mensagemErro(error)); else aoMudar();
    return !error;
  }

  async function escolherFoto(f: File | undefined) {
    if (!f) return;
    setErro(null); setSubindoFoto(true);
    try { await trocarFoto(c.id, f); aoMudar(); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
    setSubindoFoto(false);
  }

  const ordenados = [...membros].sort((a, b) =>
    Number(b.papel === 'admin') - Number(a.papel === 'admin') || Number(b.id === eu?.id) - Number(a.id === eu?.id)
    || nomeDe(a).localeCompare(nomeDe(b), 'pt-BR'));

  return (
    <aside className="gaveta-busca pagina-conversa" aria-label={titulo}>
      {alca}
      <div className="gaveta-cab"><strong>{titulo}</strong>
        <button className="btn-icone" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar" /></button></div>
      <div className="gaveta-rolagem">
        <div className="pc-topo">
          <div className="pc-foto">
            {individual ? <Avatar nome={outro ? nomeDe(outro) : c.nome} foto={outro?.foto_url ?? c.outro_foto} tam={112} /> : <AvatarConversa c={c} tam={112} />}
            {temFoto && c.pode_editar && (
              <button className="pc-foto-trocar" aria-label={c.foto ? 'Trocar foto' : 'Pôr foto'} title={c.foto ? 'Trocar foto' : 'Pôr foto'}
                disabled={subindoFoto} onClick={() => arquivoFoto.current?.click()}>
                <Icone nome="camera" tam={20} /></button>
            )}
            <input ref={arquivoFoto} type="file" accept="image/jpeg,image/png,image/webp" hidden
              onChange={(e) => { escolherFoto(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          {subindoFoto && <div className="suave pequeno">Enviando a foto…</div>}
          {temFoto && c.pode_editar && c.foto && !subindoFoto && (
            <button className="btn texto pequeno" onClick={() => rpc('definir_foto', { p_canal: c.id, p_caminho: null })}>Tirar foto</button>
          )}
          <CampoNoLugar valor={individual ? (outro ? nomeDe(outro) : c.nome ?? '') : c.nome ?? ''} classe="pc-nome"
            vazio={grupo ? 'Grupo sem nome' : ''} editavel={podeNome} max={80} rotulo="Nome"
            aoSalvar={(v) => rpc('renomear', { p_canal: c.id, p_nome: v, p_descricao: c.descricao })} />
          <div className="suave">
            {individual ? outro?.email
              : `${grupo ? 'Grupo' : c.pai_id ? `Subcanal de ${raiz.nome}` : c.tipo === 'sistema' ? 'Canal de sistema' : 'Canal'} · ${membros.length} ${membros.length === 1 ? 'pessoa' : 'pessoas'}`}
          </div>
        </div>

        {!individual && (
          <section className="pc-secao">
            <CampoNoLugar valor={c.descricao ?? ''} classe="pc-descricao" vazio={podeNome ? 'Adicionar descrição' : 'Sem descrição'}
              editavel={podeNome} max={500} varias rotulo="Descrição"
              aoSalvar={(v) => rpc('renomear', { p_canal: c.id, p_nome: c.nome, p_descricao: v })} />
            {!c.pai_id && <div className="suave pequeno pc-criado">
              Criado{criador ? ` por ${criador.id === eu?.id ? 'você' : nomeDe(criador)}` : ''} em {data(c.criado_em)}</div>}
          </section>
        )}

        <section className="pc-secao">
          <div className="pc-abas" role="tablist">
            {([['midias', 'Mídias', 'imagem'], ['links', 'Links', 'link'], ['arquivos', 'Arquivos', 'documento']] as const).map(([k, rot, ic]) => (
              <button key={k} role="tab" aria-selected={aba === k} className={`pc-aba${aba === k ? ' ativa' : ''}`} onClick={() => setAba(k)}>
                <Icone nome={ic} tam={18} /> {rot}{cont ? ` (${cont[k]})` : ''}</button>
            ))}
          </div>
          <Conteudo key={`${c.id}-${aba}-${nVisto}`} canal={c.id} tipo={aba} sub={!c.pai_id && ehCanal}
            aoIr={(i) => nav(`/c/${i.canal_id}?m=${i.mensagem_id}`)} />
          <button className="linha-acao" onClick={() => aoGaveta({ texto: '', titulo: 'Mensagens favoritas', filtros: { favoritas: true, canais: [c.id], ordem: 'recentes', arquivados: true } })}>
            <span className="avatar-acao"><Icone nome="estrela" /></span> Mensagens favoritas{cont ? ` (${cont.favoritas})` : ''}</button>
        </section>

        <section className="pc-secao">
          <h3 className="pc-tit">Avisos de mensagem nova</h3>
          <div className="segmentado pc-segmentado" role="radiogroup" aria-label="Avisos">
            {([['tudo', 'Todas'], ['mencoes', 'Só menções'], ['nada', 'Nenhum']] as const).map(([k, rot]) => (
              <button key={k} role="radio" aria-checked={c.avisos === k} className={c.avisos === k ? 'ativo' : ''}
                onClick={() => Promise.all([c, ...subsDe(c)].map((x) => chatDb().rpc('definir_avisos', { p_canal: x.id, p_avisos: k })))
                  .then((r) => { const e = r.find((x) => x.error)?.error; if (e) setErro(mensagemErro(e)); aoMudar(); })}>{rot}</button>
            ))}
          </div>
          {!c.pai_id && ehCanal && <p className="suave pequeno pc-nota">Vale para o canal e todos os subcanais; cada subcanal pode mudar depois.</p>}
        </section>

        {!c.pai_id && !individual && souAdmin && !raiz.arquivado && (
          <section className="pc-secao">
            <h3 className="pc-tit">Permissões</h3>
            {grupo && <Chave rotulo="Só administradores editam nome, foto e descrição" ligada={raiz.so_admin_edita}
              aoMudar={(v) => rpc('definir_permissoes', { p_canal: raiz.id, p_edita: v })} />}
            {grupo && <Chave rotulo="Só administradores adicionam pessoas" ligada={raiz.so_admin_convida}
              aoMudar={(v) => rpc('definir_permissoes', { p_canal: raiz.id, p_convida: v })} />}
            <Chave rotulo="Só administradores enviam mensagens" ligada={raiz.so_admin_envia}
              aoMudar={(v) => rpc('definir_permissoes', { p_canal: raiz.id, p_envia: v })} />
          </section>
        )}

        {!individual && (
          <section className="pc-secao">
            <h3 className="pc-tit">{membros.length} {membros.length === 1 ? 'pessoa' : 'pessoas'}</h3>
            {c.pai_id && <p className="suave pequeno pc-nota">O subcanal tem as mesmas pessoas do canal {raiz.nome}.</p>}
            {podeConvidar && (
              <button className="linha-acao" onClick={() => setAdicionando(true)}><span className="avatar-acao"><Icone nome="mais" /></span> Adicionar pessoas</button>
            )}
            {ordenados.map((m) => (
              <div key={m.id} className="linha-pessoa pc-pessoa">
                <Avatar nome={nomeDe(m)} foto={m.foto_url} tam={40} />
                <span className="espaco"><div>{m.id === eu?.id ? 'Você' : nomeDe(m)}</div><div className="suave pequeno">{m.email}</div></span>
                {m.papel === 'admin' && <span className="chip">Admin</span>}
                {souAdmin && m.id !== eu?.id && !raiz.arquivado && (
                  <div className="menu-ancora">
                    <button className="btn-icone" aria-label={`Opções de ${nomeDe(m)}`} onClick={() => setMenuDe(menuDe === m.id ? null : m.id)}><Icone nome="menu" tam={20} /></button>
                    {menuDe === m.id && (
                      <div className="menu menu-baixo direita" role="menu" onMouseLeave={() => setMenuDe(null)}>
                        <button role="menuitem" className="menu-item" onClick={() => rpc('definir_papel', { p_canal: raiz.id, p_pessoa: m.id, p_papel: m.papel === 'admin' ? 'membro' : 'admin' })}>
                          {m.papel === 'admin' ? 'Tirar de administrador' : 'Tornar administrador'}</button>
                        <button role="menuitem" className="menu-item" onClick={() => {
                          setMenuDe(null);
                          setConfirmar({ texto: `Tirar ${nomeDe(m)} ${grupo ? 'do grupo' : 'do canal'}?`, botao: 'Tirar', fazer: () => rpc('remover', { p_canal: raiz.id, p_pessoa: m.id }) });
                        }}>Tirar {grupo ? 'do grupo' : 'do canal'}</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}

        {!individual && eu && (
          <section className="pc-secao pc-fim">
            {ehCanal && souAdmin && (
              <button className="linha-acao" onClick={() => rpc('arquivar', { p_canal: raiz.id, p_sim: !raiz.arquivado })}>
                <span className="avatar-acao"><Icone nome="arquivo" /></span> {raiz.arquivado ? 'Desarquivar canal' : 'Arquivar canal'}</button>
            )}
            <button className="linha-acao perigo" onClick={() => setConfirmar({
              texto: `Sair ${grupo ? 'do grupo' : 'do canal'} ${raiz.nome ?? ''}?`.replace(/ \?$/, '?'), botao: 'Sair',
              fazer: async () => { if (await rpc('remover', { p_canal: raiz.id, p_pessoa: eu.id })) { aoFechar(); nav('/'); } },
            })}><span className="avatar-acao"><Icone nome="sair" /></span> Sair {grupo ? 'do grupo' : 'do canal'}</button>
          </section>
        )}
        {erro && <div className="faixa-erro">{erro}<button className="btn-icone" onClick={() => setErro(null)} aria-label="Fechar"><Icone nome="fechar" tam={18} /></button></div>}
      </div>
      {adicionando && <Adicionar raiz={raiz} jaEstao={membros.map((m) => m.id)} aoFechar={() => setAdicionando(false)}
        aoAdicionar={() => { setAdicionando(false); aoMudar(); setNVisto((n) => n + 1); }} />}
      {confirmar && <Confirmar texto={confirmar.texto} botao={confirmar.botao} aoConfirmar={confirmar.fazer} aoFechar={() => setConfirmar(null)} />}
    </aside>
  );
}

/** Texto que vira campo ao clicar (para quem pode editar); grava ao sair ou no Enter, Esc desiste. */
function CampoNoLugar({ valor, classe, vazio, editavel, max, varias, rotulo, aoSalvar }: {
  valor: string; classe: string; vazio: string; editavel: boolean; max: number; varias?: boolean; rotulo: string;
  aoSalvar: (v: string) => Promise<boolean>;
}) {
  const [editando, setEditando] = useState(false);
  const [v, setV] = useState(valor);
  useEffect(() => { if (!editando) setV(valor); }, [valor, editando]);
  const salvar = async () => { setEditando(false); if (v.trim() !== valor.trim()) await aoSalvar(v.trim()); };
  const tecla = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); setV(valor); setEditando(false); }
    if (e.key === 'Enter' && (!varias || !e.shiftKey)) { e.preventDefault(); salvar(); }
  };
  if (editando) {
    return varias
      ? <textarea className={`${classe} pc-campo`} autoFocus value={v} maxLength={max} rows={3} aria-label={rotulo}
          onChange={(e) => setV(e.target.value)} onBlur={salvar} onKeyDown={tecla} />
      : <input className={`${classe} pc-campo`} autoFocus value={v} maxLength={max} aria-label={rotulo}
          onChange={(e) => setV(e.target.value)} onBlur={salvar} onKeyDown={tecla} />;
  }
  if (!editavel) return valor || vazio ? <div className={`${classe}${valor ? '' : ' suave'}`}>{valor || vazio}</div> : null;
  return (
    <button className={`${classe} pc-editavel${valor ? '' : ' suave'}`} title={`Editar ${rotulo.toLowerCase()}`} onClick={() => setEditando(true)}>
      <span>{valor || vazio}</span><Icone nome="editar" tam={18} />
    </button>
  );
}

function Chave({ rotulo, ligada, aoMudar }: { rotulo: string; ligada: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <div className="pc-chave">
      <span>{rotulo}</span>
      <button role="switch" aria-checked={ligada} aria-label={rotulo} className={`chave${ligada ? ' ligada' : ''}`} onClick={() => aoMudar(!ligada)}><span /></button>
    </div>
  );
}

/** Mídias em grade, links e arquivos em lista, do mais novo ao mais antigo, com "Mostrar mais". */
function Conteudo({ canal, tipo, sub, aoIr }: { canal: string; tipo: TipoConteudo; sub: boolean; aoIr: (i: ItemConteudo) => void }) {
  const [itens, setItens] = useState<ItemConteudo[] | null>(null);
  const [fim, setFim] = useState(false);
  const [aberta, setAberta] = useState<number | null>(null);
  const POR = 60;
  const carregar = useCallback(async (antes: number | null) => {
    const { data: d } = await chatDb().rpc('conteudo', { p_canal: canal, p_tipo: tipo, p_antes: antes, p_limite: POR });
    const novos = (d ?? []) as ItemConteudo[];
    setItens((x) => [...(antes ? x ?? [] : []), ...novos]);
    setFim(novos.length < POR);
  }, [canal, tipo]);
  useEffect(() => { carregar(null); }, [carregar]);

  if (!itens) return <div className="suave pc-vazio">Carregando…</div>;
  if (!itens.length) return <div className="suave pc-vazio">{tipo === 'midias' ? 'Nenhuma foto ainda.' : tipo === 'links' ? 'Nenhum link ainda.' : 'Nenhum arquivo ainda.'}</div>;
  const meta = (i: ItemConteudo) => `${i.autor_nome.split(' ')[0]} · ${data(i.criado_em)}${sub && i.canal_nome ? ` · ${i.canal_nome}` : ''}`;
  const mais = !fim && <button className="btn texto pequeno pc-mais" onClick={() => carregar(itens[itens.length - 1]!.mensagem_id)}>Mostrar mais</button>;

  if (tipo === 'midias') {
    const lista = itens.map((i) => i.anexo!);
    return (
      <>
        <div className="pc-grade">
          {itens.map((i, k) => <Miniatura key={`${i.mensagem_id}-${i.anexo!.id}`} caminho={i.anexo!.caminho} nome={i.anexo!.nome} aoAbrir={() => setAberta(k)} />)}
        </div>
        {mais}
        {aberta !== null && <Visualizador lista={lista} inicio={aberta} aoFechar={() => setAberta(null)}
          extra={(k) => <button className="btn texto pequeno visualizador-ir" onClick={() => { setAberta(null); aoIr(itens[k]!); }}>Ver na conversa</button>} />}
      </>
    );
  }
  return (
    <div className="pc-lista">
      {itens.map((i) => (
        <div key={`${i.mensagem_id}-${i.anexo?.id ?? i.link}`} className="pc-item">
          {tipo === 'arquivos'
            ? (i.anexo!.tipo.startsWith('audio/') ? <Audio a={i.anexo!} /> : <CartaoArquivo a={i.anexo!} />)
            : <a className="pc-link" href={i.link!} target="_blank" rel="noreferrer noopener"><Icone nome="link" tam={20} /><span>{i.link}</span></a>}
          <button className="pc-meta suave pequeno" title="Ver na conversa" onClick={() => aoIr(i)}>{meta(i)}</button>
        </div>
      ))}
      {mais}
    </div>
  );
}

function Miniatura({ caminho, nome, aoAbrir }: { caminho: string; nome: string; aoAbrir: () => void }) {
  const url = useUrl(caminho);
  return <button className="pc-mini" onClick={aoAbrir} aria-label={`Abrir ${nome}`}>{url && <img src={url} alt={nome} loading="lazy" />}</button>;
}

function Adicionar({ raiz, jaEstao, aoFechar, aoAdicionar }: { raiz: Conversa; jaEstao: string[]; aoFechar: () => void; aoAdicionar: () => void }) {
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  async function adicionar() {
    const { error } = await chatDb().rpc('convidar', { p_canal: raiz.id, p_pessoas: [...marcadas] });
    if (error) setErro(mensagemErro(error)); else aoAdicionar();
  }
  return (
    <Janela titulo={`Adicionar a ${raiz.nome ?? 'este grupo'}`} aoFechar={aoFechar} largura={520}>
      <SeletorPessoas marcadas={marcadas} aoMudar={setMarcadas} tirar={jaEstao} />
      <div className="janela-rodape">{erro && <span className="erro">{erro}</span>}<span className="espaco" />
        <button className="btn texto" onClick={aoFechar}>Cancelar</button>
        <button className="btn primario" disabled={!marcadas.size} onClick={adicionar}>Adicionar</button>
      </div>
    </Janela>
  );
}
