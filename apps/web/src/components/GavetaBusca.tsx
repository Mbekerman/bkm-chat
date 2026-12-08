import { useEffect, useMemo, useState } from 'react';
import Icone from './Icone';
import { LinhaAchado } from './Busca';
import { buscarMensagens, nomeDe, type Achado, type Conversa, type FiltrosBusca, type PessoaChat } from '../lib/chat';

export interface PedidoGaveta { texto: string; filtros: FiltrosBusca; titulo?: string }

type Periodo = '' | 'hoje' | '7' | '30' | 'datas';

const hojeIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const diasAtras = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

/** Pesquisa estruturada: gaveta à direita com o texto, os filtros e os resultados. Os filtros
 *  são os de chat.buscar; Onde aceita vários lugares ao mesmo tempo. */
export default function GavetaBusca({ pedido, conversas, pessoas, euId, lugar, quando, aoAbrir, aoFechar, alca }: {
  alca?: React.ReactNode;
  pedido: PedidoGaveta; conversas: Conversa[]; pessoas: PessoaChat[]; euId: string;
  lugar: (canal: string) => string; quando: (iso: string) => string;
  aoAbrir: (a: Achado) => void; aoFechar: () => void;
}) {
  const [texto, setTexto] = useState(pedido.texto);
  const [f, setF] = useState<FiltrosBusca>(pedido.filtros);
  const [periodo, setPeriodo] = useState<Periodo>(pedido.filtros.desde || pedido.filtros.ate ? 'datas' : '');
  const [verFiltros, setVerFiltros] = useState(!pedido.texto && !pedido.filtros.favoritas);
  const [escolherLugar, setEscolherLugar] = useState(false);
  const [res, setRes] = useState<Achado[] | null>(null);
  const [limite, setLimite] = useState(50);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => { setTexto(pedido.texto); setF(pedido.filtros); setLimite(50); }, [pedido]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [aoFechar]);

  const mudar = (p: Partial<FiltrosBusca>) => { setF((x) => ({ ...x, ...p })); setLimite(50); };
  const alternar = (campo: 'de' | 'com' | 'menciona' | 'canais', id: string) => {
    const atual = f[campo] ?? [];
    mudar({ [campo]: atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id] });
  };
  const alternarOnde = (o: 'canais' | 'conversas') => {
    const atual = f.onde ?? [];
    mudar({ onde: atual.includes(o) ? atual.filter((x) => x !== o) : [...atual, o] });
  };
  const escolherPeriodo = (p: Periodo) => {
    setPeriodo(p);
    if (p === '') mudar({ desde: undefined, ate: undefined });
    if (p === 'hoje') mudar({ desde: hojeIso(), ate: undefined });
    if (p === '7') mudar({ desde: diasAtras(7), ate: undefined });
    if (p === '30') mudar({ desde: diasAtras(30), ate: undefined });
  };

  const podeBuscar = texto.trim().length >= 2 || !!f.favoritas;
  const chave = JSON.stringify([texto.trim(), f, limite]);
  useEffect(() => {
    if (!podeBuscar) { setRes(null); return; }
    let vivo = true;
    setCarregando(true);
    const h = setTimeout(async () => {
      try {
        const r = await buscarMensagens(texto.trim(), f, limite + 1);
        if (vivo) { setRes(r); setErro(null); }
      } catch (e) { if (vivo) { setRes([]); setErro((e as Error).message); } }
      if (vivo) setCarregando(false);
    }, 300);
    return () => { vivo = false; clearTimeout(h); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, podeBuscar]);

  const nFiltros = [f.canais?.length, f.onde?.length, f.de?.length, f.com?.length, f.menciona?.length,
    f.desde || f.ate, f.tipo, f.objeto_id, f.favoritas, f.nao_lidas, f.arquivados].filter(Boolean).length;
  const limpar = () => { setF({}); setPeriodo(''); };

  // Lugares para escolher: canais com os subcanais embaixo, depois grupos e conversas.
  const lugares = useMemo(() => {
    const raiz = conversas.filter((c) => !c.pai_id).sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'));
    return raiz.flatMap((c) => [c, ...conversas.filter((s) => s.pai_id === c.id).sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))]);
  }, [conversas]);
  const outros = pessoas.filter((p) => p.id !== euId);
  const lista = res?.slice(0, limite) ?? [];

  const Chip = ({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) => (
    <button type="button" className={`chip-filtro${ativo ? ' ativo' : ''}`} aria-pressed={ativo} onClick={onClick}>{children}</button>
  );

  return (
    <aside className="gaveta-busca" aria-label="Pesquisa">
      {alca}
      <header className="gaveta-cab">
        <strong>{pedido.titulo ?? 'Pesquisa'}</strong>
        <button className="btn-icone" aria-label="Fechar pesquisa" onClick={aoFechar}><Icone nome="fechar" /></button>
      </header>
      <label className="busca gaveta-campo">
        <Icone nome="busca" tam={20} />
        <input autoFocus placeholder="Pesquisar mensagens" value={texto} onChange={(e) => { setTexto(e.target.value); setLimite(50); }} />
      </label>
      <div className="gaveta-rolagem">
        <button className="gaveta-alterna" onClick={() => setVerFiltros((v) => !v)} aria-expanded={verFiltros}>
          <span>Filtros{nFiltros > 0 && ` (${nFiltros})`}</span>
          <span className={`seta${verFiltros ? ' aberta' : ''}`}><Icone nome="seta" tam={18} /></span>
        </button>
        {verFiltros && (
          <div className="gaveta-filtros">
            <div className="filtro">
              <div className="filtro-rotulo">Onde</div>
              <div className="chips">
                <Chip ativo={!!f.onde?.includes('canais')} onClick={() => alternarOnde('canais')}>Todos os canais</Chip>
                <Chip ativo={!!f.onde?.includes('conversas')} onClick={() => alternarOnde('conversas')}>Todas as conversas</Chip>
                <Chip ativo={escolherLugar || !!f.canais?.length} onClick={() => setEscolherLugar((v) => !v)}>
                  Escolher{f.canais?.length ? ` (${f.canais.length})` : '…'}</Chip>
              </div>
              {(escolherLugar || !!f.canais?.length) && (
                <div className="lista-marcar">
                  {lugares.map((c) => (
                    <label key={c.id} className={`marcar${c.pai_id ? ' sub' : ''}`}>
                      <input type="checkbox" checked={!!f.canais?.includes(c.id)} onChange={() => alternar('canais', c.id)} />
                      <span>{c.pai_id ? `# ${c.nome}` : c.nome ?? 'Conversa'}{c.arquivado && <span className="suave"> · arquivado</span>}</span>
                    </label>
                  ))}
                  <label className="marcar forte">
                    <input type="checkbox" checked={!!f.subcanais} onChange={(e) => mudar({ subcanais: e.target.checked || undefined })} />
                    <span>Incluir os subcanais dos canais marcados</span>
                  </label>
                </div>
              )}
            </div>

            <div className="filtro">
              <div className="filtro-rotulo">De</div>
              <div className="chips">
                <Chip ativo={!!f.de?.includes(euId)} onClick={() => alternar('de', euId)}>Eu</Chip>
                {outros.map((p) => <Chip key={p.id} ativo={!!f.de?.includes(p.id)} onClick={() => alternar('de', p.id)}>{nomeDe(p)}</Chip>)}
              </div>
            </div>

            <div className="filtro">
              <div className="filtro-rotulo">Marca</div>
              <div className="chips">
                <Chip ativo={!!f.menciona?.includes(euId)} onClick={() => alternar('menciona', euId)}>Me marcaram</Chip>
                {outros.map((p) => <Chip key={p.id} ativo={!!f.menciona?.includes(p.id)} onClick={() => alternar('menciona', p.id)}>{nomeDe(p)}</Chip>)}
              </div>
            </div>

            <div className="filtro">
              <div className="filtro-rotulo">Com (conversas em que a pessoa está)</div>
              <div className="chips">
                {outros.map((p) => <Chip key={p.id} ativo={!!f.com?.includes(p.id)} onClick={() => alternar('com', p.id)}>{nomeDe(p)}</Chip>)}
              </div>
            </div>

            <div className="filtro">
              <div className="filtro-rotulo">Período</div>
              <div className="chips">
                {([['', 'Qualquer data'], ['hoje', 'Hoje'], ['7', '7 dias'], ['30', '30 dias'], ['datas', 'Datas…']] as const).map(([k, r]) => (
                  <Chip key={k} ativo={periodo === k} onClick={() => escolherPeriodo(k)}>{r}</Chip>
                ))}
              </div>
              {periodo === 'datas' && (
                <div className="datas">
                  <label>De <input type="date" value={f.desde ?? ''} onChange={(e) => mudar({ desde: e.target.value || undefined })} /></label>
                  <label>Até <input type="date" value={f.ate ?? ''} onChange={(e) => mudar({ ate: e.target.value || undefined })} /></label>
                </div>
              )}
            </div>

            <div className="filtro">
              <div className="filtro-rotulo">Tipo</div>
              <div className="chips">
                {([['conversa', 'Fora de thread'], ['thread', 'Respostas em thread'], ['link', 'Com link']] as const).map(([k, r]) => (
                  <Chip key={k} ativo={f.tipo === k} onClick={() => mudar({ tipo: f.tipo === k ? undefined : k })}>{r}</Chip>
                ))}
              </div>
            </div>

            <div className="filtro">
              <div className="filtro-rotulo">Item de sistema (terreno, pedido...)</div>
              <input className="campo-texto" placeholder="Código, ex.: A123 ou 4521" value={f.objeto_id ?? ''}
                onChange={(e) => mudar({ objeto_id: e.target.value.trim().toUpperCase() || undefined })} />
            </div>

            <div className="filtro">
              <div className="filtro-rotulo">Situação</div>
              <div className="chips">
                <Chip ativo={!!f.favoritas} onClick={() => mudar({ favoritas: !f.favoritas || undefined })}><Icone nome="estrela" tam={16} /> Só favoritas</Chip>
                <Chip ativo={!!f.nao_lidas} onClick={() => mudar({ nao_lidas: !f.nao_lidas || undefined })}>Só não lidas</Chip>
                <Chip ativo={!!f.arquivados} onClick={() => mudar({ arquivados: !f.arquivados || undefined })}>Incluir arquivados</Chip>
              </div>
            </div>

            <div className="filtro">
              <div className="filtro-rotulo">Ordenar</div>
              <div className="chips">
                <Chip ativo={f.ordem !== 'recentes'} onClick={() => mudar({ ordem: undefined })}>Relevância</Chip>
                <Chip ativo={f.ordem === 'recentes'} onClick={() => mudar({ ordem: 'recentes' })}>Mais recentes</Chip>
              </div>
            </div>
            {nFiltros > 0 && <button className="btn texto" onClick={limpar}>Limpar filtros</button>}
          </div>
        )}

        <div className="lista-titulo">
          {!podeBuscar ? 'Digite pelo menos 2 letras (ou ligue "Só favoritas")'
            : carregando && !res ? 'Pesquisando…'
            : `${lista.length}${res && res.length > limite ? '+' : ''} ${lista.length === 1 ? 'mensagem' : 'mensagens'}`}
        </div>
        {erro && <div className="lista-vazia erro">{erro}</div>}
        {lista.map((a) => (
          <LinhaAchado key={a.id} a={a} busca={texto.trim()} lugar={lugar(a.canal_id)} quando={quando(a.criado_em)} aoAbrir={() => aoAbrir(a)} />
        ))}
        {res && res.length > limite && <button className="linha-voltar" onClick={() => setLimite((l) => Math.min(l + 50, 199))}>Mostrar mais</button>}
      </div>
    </aside>
  );
}
