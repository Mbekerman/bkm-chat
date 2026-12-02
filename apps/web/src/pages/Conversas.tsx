import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Avatar from '../components/Avatar';
import Icone from '../components/Icone';
import MenuTema from '../components/MenuTema';
import ConversaAberta from '../components/Conversa';
import { NovaConversa, NovoCanal, NovoGrupo } from '../components/Janelas';
import PaginaConversa from '../components/PaginaConversa';
import { useUrl } from '../components/Anexos';
import { LinhaAchado } from '../components/Busca';
import GavetaBusca, { type PedidoGaveta } from '../components/GavetaBusca';
import Alca from '../components/Alca';
import { useLargura } from '../lib/larguras';
import { buscarMensagens, chatDb, nomeDe, pessoasDoChat, type Achado, type Conversa, type PessoaChat, useConversas } from '../lib/chat';
import { mensagemErro } from '../lib/supabase';
import { useSessao } from '../lib/sessao';

type Filtro = 'tudo' | 'nao_lidas' | 'canais' | 'conversas';

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Hora da última mensagem como no WhatsApp: hora hoje, "Ontem", dia da semana na semana, data antes. */
export function quando(iso: string): string {
  const d = new Date(iso);
  const hoje = new Date();
  const dias = Math.floor((new Date(hoje.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  if (dias === 0) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (dias === 1) return 'Ontem';
  if (dias < 7) return d.toLocaleDateString('pt-BR', { weekday: 'long' });
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

/** Conversa a dois ainda sem mensagem: abrir não é contato. Ela fica fora da lista das conversas
 *  e a pessoa continua em "Pessoas", na ordem do nome, até a primeira mensagem enviada ou recebida. */
const semMensagem = (c: Conversa) => c.tipo === 'individual' && c.ultima_texto == null;

/** Tela principal: a barra das conversas à esquerda (canais com os subcanais embaixo, grupos e
 *  conversas individuais, pela última mensagem) e a conversa aberta à direita. */
export default function Conversas() {
  const { id } = useParams();
  const nav = useNavigate();
  const { conversas, erro, carregando, recarregar } = useConversas();
  const [filtro, setFiltro] = useState<Filtro>('tudo');
  const [busca, setBusca] = useState('');
  const [arquivados, setArquivados] = useState(false);
  const [menuNovo, setMenuNovo] = useState(false);
  const [menuMais, setMenuMais] = useState(false);
  const [janela, setJanela] = useState<'canal' | 'conversa' | 'grupo' | null>(null);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  // canal aberto cujos subcanais a pessoa recolheu (sem isso, o canal aberto mostra os subcanais)
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());
  const { eu } = useSessao();
  const [pessoas, setPessoas] = useState<PessoaChat[]>([]);
  const [erroPessoa, setErroPessoa] = useState<string | null>(null);
  useEffect(() => { pessoasDoChat().then(setPessoas); }, []);

  const aberta = conversas.find((c) => c.id === id) ?? null;
  const raizAberta = aberta?.pai_id ?? aberta?.id;

  const { linhas, nArquivados } = useMemo(() => {
    const subs = new Map<string, Conversa[]>();
    for (const c of conversas) if (c.pai_id) subs.set(c.pai_id, [...(subs.get(c.pai_id) ?? []), c]);
    const raiz = conversas.filter((c) => !c.pai_id);
    const nArq = raiz.filter((c) => c.arquivado).length;
    const b = semAcento(busca.trim());
    const lista = raiz
      .filter((c) => !semMensagem(c))
      .filter((c) => (arquivados ? c.arquivado : !c.arquivado))
      .filter((c) => c.na_barra || c.id === raizAberta || !!b)
      .map((c) => {
        const s = (subs.get(c.id) ?? []).sort((x, y) => (x.nome ?? '').localeCompare(y.nome ?? '', 'pt-BR'));
        const nao = c.nao_lidas + s.reduce((a, x) => a + x.nao_lidas, 0);
        const men = c.mencoes_nao_lidas + s.reduce((a, x) => a + x.mencoes_nao_lidas, 0);
        const ult = [c, ...s].reduce((a, x) => (x.ultima_em > a.ultima_em ? x : a), c);
        return { c, subs: s, nao, men, ult };
      })
      .filter((l) => filtro === 'tudo' || (filtro === 'nao_lidas' && l.nao > 0)
        || (filtro === 'canais' && (l.c.tipo === 'canal' || l.c.tipo === 'sistema'))
        || (filtro === 'conversas' && (l.c.tipo === 'individual' || l.c.tipo === 'grupo')))
      .filter((l) => !b || semAcento([l.c.nome, ...l.subs.map((s) => s.nome)].join(' ')).includes(b))
      .sort((x, y) => (y.ult.ultima_em > x.ult.ultima_em ? 1 : -1));
    return { linhas: lista, nArquivados: nArq };
  }, [conversas, filtro, busca, arquivados, raizAberta]);

  // Como a agenda do WhatsApp: todas as pessoas do chat com quem ainda não há conversa a dois
  // ficam na barra, depois das conversas, em ordem de nome; o clique abre a conversa.
  const semConversa = useMemo(() => {
    if (arquivados || (filtro !== 'tudo' && filtro !== 'conversas')) return [];
    const com = new Set(conversas.filter((c) => c.tipo === 'individual' && !semMensagem(c)).map((c) => c.outro_id));
    const b = semAcento(busca.trim());
    return pessoas
      .filter((p) => p.id !== eu?.id && !com.has(p.id))
      .filter((p) => !b || semAcento(`${p.nome ?? ''} ${p.email}`).includes(b))
      .sort((x, y) => nomeDe(x).localeCompare(nomeDe(y), 'pt-BR'));
  }, [pessoas, conversas, eu, busca, filtro, arquivados]);

  // Busca geral: as mensagens de todas as conversas da pessoa, pelo banco (sem acento, palavra
  // pela metade), respeitando o filtro de cima e a lista de arquivados.
  const [gaveta, setGavetaBruta] = useState<PedidoGaveta | null>(null);
  // Terceira coluna: a gaveta de pesquisa ou a página da conversa, uma de cada vez.
  const [pagina, setPaginaBruta] = useState<string | null>(null);
  const setGaveta = (g: PedidoGaveta | null) => { setGavetaBruta(g); if (g) setPaginaBruta(null); };
  const setPagina = (p: string | null) => { setPaginaBruta(p); if (p) setGavetaBruta(null); };
  // trocar de conversa fecha a página da anterior
  useEffect(() => { setPaginaBruta((p) => (p && p !== id ? null : p)); }, [id]);
  const paginaConv = pagina ? conversas.find((c) => c.id === pagina) ?? null : null;
  const [achados, setAchados] = useState<Achado[] | null>(null);
  const [maisAchados, setMaisAchados] = useState(false);
  const [limite, setLimite] = useState(20);
  useEffect(() => { setLimite(20); }, [busca, filtro, arquivados]);
  useEffect(() => {
    const t = busca.trim();
    if (t.length < 2) { setAchados(null); return; }
    let vivo = true;
    const h = setTimeout(async () => {
      try {
        const r = await buscarMensagens(t, {
          onde: filtro === 'canais' ? ['canais'] : filtro === 'conversas' ? ['conversas'] : undefined,
          nao_lidas: filtro === 'nao_lidas' || undefined,
          arquivados: arquivados || undefined,
        }, limite + 1);
        if (!vivo) return;
        // na lista de arquivados, só o que é de canal arquivado
        const porId = new Map(conversas.map((c) => [c.id, c]));
        const lista = arquivados ? r.filter((a) => { const c = porId.get(a.canal_id); const raiz = c?.pai_id ? porId.get(c.pai_id) : c; return !!raiz?.arquivado; }) : r;
        setMaisAchados(lista.length > limite); setAchados(lista.slice(0, limite));
      } catch { if (vivo) setAchados([]); }
    }, 250);
    return () => { vivo = false; clearTimeout(h); };
  }, [busca, filtro, arquivados, limite, conversas]);

  const lugar = (canalId: string) => {
    const c = conversas.find((x) => x.id === canalId);
    if (!c) return 'Conversa';
    const pai = c.pai_id ? conversas.find((x) => x.id === c.pai_id) : null;
    return pai ? `${pai.nome} › ${c.nome}` : c.nome ?? 'Conversa';
  };
  const abrirAchado = (a: Achado) => nav(`/c/${a.canal_id}?${a.fio_id ? `fio=${a.fio_id}&` : ''}m=${a.id}`);

  async function conversarCom(p: PessoaChat) {
    setErroPessoa(null);
    const { data, error } = await chatDb().rpc('abrir_conversa', { p_pessoas: [p.id] });
    if (error) { setErroPessoa(mensagemErro(error)); return; }
    recarregar(); nav(`/c/${data as string}`);
  }

  const alternar = (cid: string, expandido: boolean) => {
    setAbertos((a) => { const n = new Set(a); if (expandido) n.delete(cid); else n.add(cid); return n; });
    setRecolhidos((a) => { const n = new Set(a); if (expandido) n.add(cid); else n.delete(cid); return n; });
  };
  const [lLista, setLista, padraoLista] = useLargura('lista');
  const [lGaveta, setGaveta_, padraoGaveta] = useLargura('gaveta');
  const alcaGaveta = <Alca lado="esq" largura={lGaveta} aoMudar={setGaveta_} aoPadrao={padraoGaveta} rotulo="Largura do painel da direita" />;
  // Clicar de novo no canal já aberto recolhe ou abre os subcanais; nos outros, abre a conversa.
  const clicar = (c: Conversa, temSubs: boolean, expandido: boolean) => {
    if (c.id === id && temSubs) alternar(c.id, expandido); else nav(`/c/${c.id}`);
  };

  return (
    <div className={`conversas${id ? ' com-aberta' : ''}${gaveta || pagina ? ' com-gaveta' : ''}`}
      style={{ '--l-lista': `${lLista}px`, '--l-gaveta': `${lGaveta}px` } as React.CSSProperties}>
      <aside className="lista-conversas" aria-label="Conversas">
        <Alca lado="dir" largura={lLista} aoMudar={setLista} aoPadrao={padraoLista} rotulo="Largura da barra das conversas" />
        <div className="lista-cab">
          <h2>{arquivados ? 'Arquivados' : 'Conversas'}</h2>
          <div className="menu-ancora">
            <button className="btn-icone" title="Nova conversa ou canal" aria-label="Nova conversa ou canal" onClick={() => setMenuNovo((v) => !v)}><Icone nome="mais" /></button>
            {menuNovo && (
              <div className="menu menu-baixo" role="menu" onMouseLeave={() => setMenuNovo(false)}>
                <button role="menuitem" className="menu-item" onClick={() => { setMenuNovo(false); setJanela('conversa'); }}><Icone nome="conversas" tam={20} /> Nova conversa</button>
                <button role="menuitem" className="menu-item" onClick={() => { setMenuNovo(false); setJanela('grupo'); }}><Icone nome="grupo" tam={20} /> Novo grupo</button>
                <button role="menuitem" className="menu-item" onClick={() => { setMenuNovo(false); setJanela('canal'); }}><Icone nome="canal" tam={20} /> Novo canal</button>
              </div>
            )}
          </div>
          <div className="menu-ancora">
            <button className="btn-icone" title="Mais opções" aria-label="Mais opções" onClick={() => setMenuMais((v) => !v)}><Icone nome="menu" /></button>
            {menuMais && (
              <div className="menu menu-baixo direita" role="menu" onMouseLeave={() => setMenuMais(false)}>
                <MenuTema aoEscolher={() => setMenuMais(false)} />
              </div>
            )}
          </div>
        </div>
        <label className="busca">
          <Icone nome="busca" tam={20} />
          <input placeholder="Pesquisar conversas e mensagens" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <button className="btn-icone pequeno" type="button" title="Pesquisa com filtros" aria-label="Pesquisa com filtros"
            onClick={(e) => { e.preventDefault(); setGaveta({ texto: busca.trim(), filtros: {} }); }}><Icone nome="filtro" tam={20} /></button>
        </label>
        {!arquivados && (
          <div className="chips-filtro" role="tablist">
            {([['tudo', 'Tudo'], ['nao_lidas', 'Não lidas'], ['canais', 'Canais'], ['conversas', 'Conversas']] as const).map(([k, r]) => (
              <button key={k} role="tab" aria-selected={filtro === k} className={`chip-filtro${filtro === k ? ' ativo' : ''}`} onClick={() => setFiltro(k)}>{r}</button>
            ))}
          </div>
        )}
        <div className="lista-rolagem">
          {arquivados && <button className="linha-voltar" onClick={() => setArquivados(false)}><Icone nome="voltar" tam={20} /> Voltar às conversas</button>}
          {erro && <div className="lista-vazia erro">{erro}</div>}
          {carregando && <div className="lista-vazia suave">Carregando…</div>}
          {!carregando && !erro && linhas.length === 0 && semConversa.length === 0 && !achados?.length && (
            <div className="lista-vazia suave">{busca ? 'Nada encontrado.' : arquivados ? 'Nenhum canal arquivado.' : 'Nenhuma conversa ainda. Comece pelo + acima.'}</div>
          )}
          {linhas.map(({ c, subs, nao, men, ult }) => {
            const expandido = subs.length > 0 && (abertos.has(c.id) || (raizAberta === c.id && !recolhidos.has(c.id)));
            return (
              <div key={c.id}>
                <div className={`linha-conversa${c.id === id ? ' ativa' : ''}`} onClick={() => clicar(c, subs.length > 0, expandido)} role="button" tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') clicar(c, subs.length > 0, expandido); }}>
                  <AvatarConversa c={c} />
                  <div className="linha-meio">
                    <div className="linha-topo">
                      <span className={`linha-nome${nao ? ' forte' : ''}`}>{c.nome ?? 'Conversa'}</span>
                      <span className={`linha-hora${nao ? ' novo' : ''}`}>{ult.ultima_texto ? quando(ult.ultima_em) : ''}</span>
                    </div>
                    <div className="linha-baixo">
                      <span className="linha-previa">
                        {ult.ultima_texto
                          ? <>{ult.id !== c.id && <span className="previa-sub"># {ult.nome} · </span>}{c.tipo !== 'individual' && ult.ultima_autor ? `${ult.ultima_autor}: ` : ''}{ult.ultima_texto}</>
                          : c.descricao ?? (c.tipo === 'canal' ? 'Canal novo' : 'Sem mensagens')}
                      </span>
                      {c.avisos !== 'tudo' && <span className="icone-mudo" title={c.avisos === 'nada' ? 'Sem avisos' : 'Avisa só menções'}><Icone nome="silencio" tam={16} /></span>}
                      {men > 0 && <span className="selo-mencao" title="Você foi marcado">@</span>}
                      {nao > 0 && <span className={`selo-nao-lidas${c.avisos !== 'tudo' ? ' mudo' : ''}`}>{nao}</span>}
                      {subs.length > 0 && (
                        <button className="btn-sub" aria-label={expandido ? 'Esconder subcanais' : 'Mostrar subcanais'} aria-expanded={expandido}
                          onClick={(e) => { e.stopPropagation(); alternar(c.id, expandido); }}>
                          <span className={`seta${expandido ? ' aberta' : ''}`}><Icone nome="seta" tam={18} /></span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {expandido && subs.map((s) => (
                  <div key={s.id} className={`linha-sub${s.id === id ? ' ativa' : ''}`} onClick={() => nav(`/c/${s.id}`)} role="button" tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter') nav(`/c/${s.id}`); }}>
                    <Icone nome="canal" tam={16} />
                    <span className={`linha-nome${s.nao_lidas ? ' forte' : ''}`}>{s.nome}</span>
                    {s.mencoes_nao_lidas > 0 && <span className="selo-mencao">@</span>}
                    {s.nao_lidas > 0 && <span className="selo-nao-lidas">{s.nao_lidas}</span>}
                  </div>
                ))}
              </div>
            );
          })}
          {semConversa.length > 0 && (
            <>
              <div className="lista-titulo">Pessoas</div>
              {erroPessoa && <div className="lista-vazia erro">{erroPessoa}</div>}
              {semConversa.map((p) => (
                <div key={p.id} className={`linha-conversa${aberta?.tipo === 'individual' && aberta.outro_id === p.id ? ' ativa' : ''}`} onClick={() => conversarCom(p)} role="button" tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') conversarCom(p); }}>
                  <Avatar nome={nomeDe(p)} foto={p.foto_url} tam={48} />
                  <div className="linha-meio">
                    <span className="linha-nome">{nomeDe(p)}</span>
                    <span className="linha-previa">{p.email}</span>
                  </div>
                </div>
              ))}
            </>
          )}
          {achados && achados.length > 0 && (
            <>
              <div className="lista-titulo">Mensagens</div>
              {achados.map((a) => (
                <LinhaAchado key={a.id} a={a} busca={busca.trim()} lugar={lugar(a.canal_id)} quando={quando(a.criado_em)} aoAbrir={() => abrirAchado(a)} />
              ))}
              {maisAchados && <button className="linha-voltar" onClick={() => setLimite((l) => l + 30)}>Mostrar mais mensagens</button>}
              <button className="linha-voltar" onClick={() => setGaveta({ texto: busca.trim(), filtros: {} })}><Icone nome="filtro" tam={20} /> Pesquisar com filtros</button>
            </>
          )}
          {!arquivados && nArquivados > 0 && (
            <button className="linha-voltar" onClick={() => setArquivados(true)}><Icone nome="arquivo" tam={20} /> Arquivados ({nArquivados})</button>
          )}
        </div>
      </aside>
      {id
        ? <ConversaAberta key={id} id={id} conversa={aberta} todas={conversas} aoMudar={recarregar} aoGaveta={setGaveta} aoPagina={() => setPagina(pagina === id ? null : id)} />
        : (
          <section className="conversa-aberta vazio-pagina">
            <img src="/bkm-logo.svg" alt="" className="logo-grande" />
            <h1>BKM Chat</h1>
            <p className="suave">Escolha uma conversa à esquerda ou comece uma nova pelo +.</p>
          </section>
        )}
      {gaveta && eu && (
        <GavetaBusca pedido={gaveta} conversas={conversas} pessoas={pessoas} euId={eu.id} lugar={lugar} quando={quando}
          aoAbrir={abrirAchado} aoFechar={() => setGaveta(null)} alca={alcaGaveta} />
      )}
      {pagina && paginaConv && (
        <PaginaConversa key={pagina} c={paginaConv} todas={conversas} aoFechar={() => setPagina(null)} aoMudar={recarregar} aoGaveta={setGaveta} alca={alcaGaveta} />
      )}
      {janela === 'grupo' && <NovoGrupo aoFechar={() => setJanela(null)} aoCriar={(cid) => { setJanela(null); recarregar(); nav(`/c/${cid}`); }} />}
      {janela === 'canal' && <NovoCanal aoFechar={() => setJanela(null)} aoCriar={(cid) => { setJanela(null); recarregar(); nav(`/c/${cid}`); }} />}
      {janela === 'conversa' && <NovaConversa aoFechar={() => setJanela(null)} aoCriar={(cid) => { setJanela(null); recarregar(); nav(`/c/${cid}`); }} />}
    </div>
  );
}

export function AvatarConversa({ c, tam = 48 }: { c: Conversa; tam?: number }) {
  const foto = useUrl(c.tipo === 'individual' ? null : c.foto, undefined, 'chat-fotos');
  if (c.tipo === 'individual') return <Avatar nome={c.nome} foto={c.outro_foto} tam={tam} />;
  if (foto) return <img className="avatar" src={foto} alt="" width={tam} height={tam} />;
  return (
    <span className={`avatar-conversa ${c.tipo}`} style={{ width: tam, height: tam }}>
      <Icone nome={c.tipo === 'grupo' ? 'grupo' : 'canal'} tam={tam * 0.5} />
    </span>
  );
}
