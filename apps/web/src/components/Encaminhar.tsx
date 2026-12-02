import { useEffect, useMemo, useState } from 'react';
import Avatar from './Avatar';
import Icone from './Icone';
import { Janela } from './Janelas';
import { AvatarConversa } from '../pages/Conversas';
import { chatDb, filtrarPessoas, nomeDe, pessoasDoChat, useConversas, type Conversa, type PessoaChat } from '../lib/chat';
import { mensagemErro } from '../lib/supabase';
import { useSessao } from '../lib/sessao';

/** Um destino: conversa que já existe ou pessoa ainda sem conversa a dois (a conversa nasce ao encaminhar). */
type Destino = { chave: string; nome: string; sub: string; conversa?: Conversa; pessoa?: PessoaChat };

/** Encaminhar as mensagens escolhidas para uma ou mais conversas: pessoas, grupos, canais e subcanais
 *  onde quem está logado pode escrever. Devolve as conversas que receberam. */
export default function Encaminhar({ mensagens, aoFechar, aoFeito }: {
  mensagens: number[]; aoFechar: () => void; aoFeito: (canais: string[]) => void;
}) {
  const { eu } = useSessao();
  const { conversas } = useConversas();
  const [pessoas, setPessoas] = useState<PessoaChat[]>([]);
  const [busca, setBusca] = useState('');
  const [marcados, setMarcados] = useState<Destino[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { pessoasDoChat().then(setPessoas); }, []);

  const destinos = useMemo<Destino[]>(() => {
    const porId = new Map(conversas.map((c) => [c.id, c]));
    const arquivada = (c: Conversa) => c.arquivado || (c.pai_id ? !!porId.get(c.pai_id)?.arquivado : false);
    const conv = conversas
      .filter((c) => !arquivada(c) && !(c.so_admin_envia && c.papel !== 'admin'))
      .sort((a, b) => (b.ultima_em ?? '').localeCompare(a.ultima_em ?? ''))
      .map<Destino>((c) => {
        const pai = c.pai_id ? porId.get(c.pai_id) : null;
        return {
          chave: c.id, conversa: c,
          nome: pai ? `${pai.nome} › ${c.nome}` : c.nome ?? 'Conversa',
          sub: c.tipo === 'individual' ? 'Conversa' : c.tipo === 'grupo' ? 'Grupo' : pai ? 'Subcanal' : 'Canal',
        };
      });
    const comConversa = new Set(conversas.filter((c) => c.tipo === 'individual').map((c) => c.outro_id));
    const soltas = pessoas.filter((p) => p.id !== eu?.id && !comConversa.has(p.id))
      .map<Destino>((p) => ({ chave: `p:${p.id}`, pessoa: p, nome: nomeDe(p), sub: p.email }));
    return [...conv, ...soltas];
  }, [conversas, pessoas, eu]);

  const lista = useMemo(() => {
    const t = busca.trim();
    if (!t) return destinos;
    const porChave = new Map(destinos.map((d) => [d.chave, d]));
    return filtrarPessoas(destinos.map((d) => ({ id: d.chave, nome: d.nome, email: d.sub, foto_url: null })), t)
      .map((x) => porChave.get(x.id)!);
  }, [destinos, busca]);

  const marcado = (d: Destino) => marcados.some((m) => m.chave === d.chave);
  const alternar = (d: Destino) => setMarcados((x) => (x.some((m) => m.chave === d.chave) ? x.filter((m) => m.chave !== d.chave) : [...x, d]));

  async function encaminhar() {
    setErro(null); setEnviando(true);
    const canais: string[] = [];
    for (const d of marcados) {
      if (d.conversa) { canais.push(d.conversa.id); continue; }
      const { data, error } = await chatDb().rpc('abrir_conversa', { p_pessoas: [d.pessoa!.id] });
      if (error) { setErro(mensagemErro(error)); setEnviando(false); return; }
      canais.push(data as string);
    }
    const { error } = await chatDb().rpc('encaminhar', { p_mensagens: mensagens, p_canais: canais });
    setEnviando(false);
    if (error) setErro(mensagemErro(error)); else aoFeito(canais);
  }

  const n = mensagens.length;
  return (
    <Janela titulo={n === 1 ? 'Encaminhar mensagem' : `Encaminhar ${n} mensagens`} aoFechar={aoFechar} largura={480}>
      <div className="seletor">
        {marcados.length > 0 && (
          <div className="seletor-marcadas">
            {marcados.map((d) => (
              <span key={d.chave} className="chip-pessoa">
                {d.conversa ? <AvatarConversa c={d.conversa} tam={24} /> : <Avatar nome={d.nome} foto={d.pessoa?.foto_url ?? null} tam={24} />}{d.nome}
                <button aria-label={`Tirar ${d.nome}`} onClick={() => alternar(d)}><Icone nome="fechar" tam={16} /></button></span>
            ))}
          </div>
        )}
        <label className="busca busca-janela">
          <Icone nome="busca" tam={20} />
          <input autoFocus placeholder="Pesquisar pessoas, grupos e canais" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <div className="seletor-lista alta">
          {lista.length === 0 && <div className="suave lista-vazia">Nada encontrado.</div>}
          {lista.map((d) => (
            <label key={d.chave} className="linha-pessoa">
              <input type="checkbox" checked={marcado(d)} onChange={() => alternar(d)} />
              {d.conversa ? <AvatarConversa c={d.conversa} tam={36} /> : <Avatar nome={d.nome} foto={d.pessoa?.foto_url ?? null} tam={36} />}
              <span><div>{d.nome}</div><div className="suave pequeno">{d.sub}</div></span>
            </label>
          ))}
        </div>
      </div>
      <div className="janela-rodape">
        {erro && <span className="erro">{erro}</span>}<span className="espaco" />
        <button className="btn texto" onClick={aoFechar}>Cancelar</button>
        <button className="btn primario" disabled={!marcados.length || enviando} onClick={encaminhar}>
          <Icone nome="encaminhar" tam={18} /> {enviando ? 'Encaminhando…' : 'Encaminhar'}</button>
      </div>
    </Janela>
  );
}
