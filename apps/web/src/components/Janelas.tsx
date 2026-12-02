import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import Avatar from './Avatar';
import Icone from './Icone';
import { chatDb, filtrarPessoas, nomeDe, pessoasDoChat, type Conversa, type Membro, type PessoaChat } from '../lib/chat';
import { mensagemErro } from '../lib/supabase';
import { useSessao } from '../lib/sessao';

/** Janela (diálogo) do Material 3: fecha no X, no Esc e no clique fora. */
export function Janela({ titulo, aoFechar, children, largura = 480 }: { titulo: string; aoFechar: () => void; children: ReactNode; largura?: number }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [aoFechar]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="janela" role="dialog" aria-modal="true" aria-label={titulo} style={{ width: `min(${largura}px, calc(100vw - 32px))` }}>
        <div className="janela-cab">
          <h2>{titulo}</h2>
          <button className="btn-icone" onClick={aoFechar} aria-label="Fechar"><Icone nome="fechar" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Lista das pessoas habilitadas no chat para marcar, com busca aproximada. */
function SeletorPessoas({ marcadas, aoMudar, tirar = [] }: { marcadas: Set<string>; aoMudar: (s: Set<string>) => void; tirar?: string[] }) {
  const { eu } = useSessao();
  const [todas, setTodas] = useState<PessoaChat[]>([]);
  const [busca, setBusca] = useState('');
  useEffect(() => { pessoasDoChat().then(setTodas); }, []);
  const lista = useMemo(() => filtrarPessoas(todas.filter((p) => p.id !== eu?.id && !tirar.includes(p.id)), busca), [todas, busca, eu, tirar]);
  const alternar = (id: string) => { const n = new Set(marcadas); if (n.has(id)) n.delete(id); else n.add(id); aoMudar(n); };
  return (
    <div className="seletor">
      {marcadas.size > 0 && (
        <div className="seletor-marcadas">
          {todas.filter((p) => marcadas.has(p.id)).map((p) => (
            <span key={p.id} className="chip-pessoa"><Avatar nome={nomeDe(p)} foto={p.foto_url} tam={24} />{nomeDe(p)}
              <button aria-label={`Tirar ${nomeDe(p)}`} onClick={() => alternar(p.id)}><Icone nome="fechar" tam={16} /></button></span>
          ))}
        </div>
      )}
      <label className="busca busca-janela">
        <Icone nome="busca" tam={20} />
        <input autoFocus placeholder="Pesquisar pessoas" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      <div className="seletor-lista">
        {lista.length === 0 && <div className="suave lista-vazia">Ninguém encontrado. Só aparece quem está habilitado no BKM Chat.</div>}
        {lista.map((p) => (
          <label key={p.id} className="linha-pessoa">
            <input type="checkbox" checked={marcadas.has(p.id)} onChange={() => alternar(p.id)} />
            <Avatar nome={nomeDe(p)} foto={p.foto_url} tam={36} />
            <span><div>{nomeDe(p)}</div><div className="suave pequeno">{p.email}</div></span>
          </label>
        ))}
      </div>
    </div>
  );
}

function Rodape({ erro, children }: { erro: string | null; children: ReactNode }) {
  return <div className="janela-rodape">{erro && <span className="erro">{erro}</span>}<span className="espaco" />{children}</div>;
}

export function NovaConversa({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: (id: string) => void }) {
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  async function criar() {
    const { data, error } = await chatDb().rpc('abrir_conversa', { p_pessoas: [...marcadas], p_nome: nome || null });
    if (error) setErro(mensagemErro(error)); else aoCriar(data as string);
  }
  return (
    <Janela titulo="Nova conversa" aoFechar={aoFechar}>
      <p className="suave janela-texto">Escolha uma pessoa para conversar a dois, ou várias para um grupo.</p>
      <SeletorPessoas marcadas={marcadas} aoMudar={setMarcadas} />
      {marcadas.size > 1 && (
        <label className="campo">Nome do grupo (opcional)<input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} /></label>
      )}
      <Rodape erro={erro}>
        <button className="btn texto" onClick={aoFechar}>Cancelar</button>
        <button className="btn primario" disabled={!marcadas.size} onClick={criar}>{marcadas.size > 1 ? 'Criar grupo' : 'Conversar'}</button>
      </Rodape>
    </Janela>
  );
}

export function NovoCanal({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: (id: string) => void }) {
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  async function criar(e: FormEvent) {
    e.preventDefault();
    const { data, error } = await chatDb().rpc('criar_canal', { p_nome: nome, p_descricao: descricao || null, p_pessoas: [...marcadas] });
    if (error) setErro(mensagemErro(error)); else aoCriar(data as string);
  }
  return (
    <Janela titulo="Novo canal" aoFechar={aoFechar} largura={520}>
      <form onSubmit={criar}>
        <label className="campo">Nome<input required autoFocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder="Ex.: Comercial" /></label>
        <label className="campo">Descrição (opcional)<input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={500} /></label>
        <div className="campo-rotulo">Convidar (você será o administrador)</div>
        <SeletorPessoas marcadas={marcadas} aoMudar={setMarcadas} />
        <Rodape erro={erro}>
          <button type="button" className="btn texto" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="btn primario" disabled={!nome.trim()}>Criar canal</button>
        </Rodape>
      </form>
    </Janela>
  );
}

export function NovoSubcanal({ pai, aoFechar, aoCriar }: { pai: Conversa; aoFechar: () => void; aoCriar: (id: string) => void }) {
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  async function criar(e: FormEvent) {
    e.preventDefault();
    const { data, error } = await chatDb().rpc('criar_subcanal', { p_pai: pai.id, p_nome: nome, p_descricao: null });
    if (error) setErro(mensagemErro(error)); else aoCriar(data as string);
  }
  return (
    <Janela titulo={`Novo subcanal em ${pai.nome}`} aoFechar={aoFechar}>
      <form onSubmit={criar}>
        <p className="suave janela-texto">O subcanal tem as mesmas pessoas do canal.</p>
        <label className="campo">Nome<input required autoFocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder="Ex.: Viabilidade" /></label>
        <Rodape erro={erro}>
          <button type="button" className="btn texto" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="btn primario" disabled={!nome.trim()}>Criar subcanal</button>
        </Rodape>
      </form>
    </Janela>
  );
}

export function Renomear({ c, aoFechar }: { c: Conversa; aoFechar: () => void }) {
  const [nome, setNome] = useState(c.nome ?? '');
  const [descricao, setDescricao] = useState(c.descricao ?? '');
  const [erro, setErro] = useState<string | null>(null);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const { error } = await chatDb().rpc('renomear', { p_canal: c.id, p_nome: nome, p_descricao: descricao || null });
    if (error) setErro(mensagemErro(error)); else aoFechar();
  }
  return (
    <Janela titulo="Nome e descrição" aoFechar={aoFechar}>
      <form onSubmit={salvar}>
        <label className="campo">Nome<input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} /></label>
        <label className="campo">Descrição<input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={500} /></label>
        <Rodape erro={erro}>
          <button type="button" className="btn texto" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="btn primario">Salvar</button>
        </Rodape>
      </form>
    </Janela>
  );
}

/** Quem está na conversa: administrador convida, torna administrador e tira; no grupo, qualquer
 *  um convida. Subcanal mostra os membros do canal. */
export function Membros({ c, raiz, membros, aoFechar, aoMudar }: { c: Conversa; raiz: Conversa; membros: Membro[]; aoFechar: () => void; aoMudar: () => void }) {
  const { eu } = useSessao();
  const [convidando, setConvidando] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  const souAdmin = raiz.papel === 'admin';
  const ehCanal = raiz.tipo === 'canal' || raiz.tipo === 'sistema';
  const podeConvidar = !raiz.arquivado && (raiz.tipo === 'grupo' || (ehCanal && souAdmin));

  async function rpc(fn: string, args: Record<string, unknown>) {
    setErro(null);
    const { error } = await chatDb().rpc(fn, args);
    if (error) setErro(mensagemErro(error)); else aoMudar();
    return !error;
  }
  async function convidar() {
    if (await rpc('convidar', { p_canal: raiz.id, p_pessoas: [...marcadas] })) { setConvidando(false); setMarcadas(new Set()); }
  }

  return (
    <Janela titulo={`Pessoas (${membros.length})`} aoFechar={aoFechar} largura={520}>
      {c.pai_id && <p className="suave janela-texto">O subcanal tem as mesmas pessoas do canal {raiz.nome}.</p>}
      {convidando ? (
        <>
          <SeletorPessoas marcadas={marcadas} aoMudar={setMarcadas} tirar={membros.map((m) => m.id)} />
          <Rodape erro={erro}>
            <button className="btn texto" onClick={() => setConvidando(false)}>Voltar</button>
            <button className="btn primario" disabled={!marcadas.size} onClick={convidar}>Convidar</button>
          </Rodape>
        </>
      ) : (
        <>
          {podeConvidar && <button className="linha-acao" onClick={() => setConvidando(true)}><span className="avatar-acao"><Icone nome="mais" /></span> Convidar pessoas</button>}
          <div className="seletor-lista alta">
            {membros.map((m) => (
              <div key={m.id} className="linha-pessoa">
                <Avatar nome={nomeDe(m)} foto={m.foto_url} tam={36} />
                <span className="espaco"><div>{nomeDe(m)}{m.id === eu?.id && ' (você)'}{m.papel === 'admin' && ehCanal && <span className="chip">Administrador</span>}</div>
                  <div className="suave pequeno">{m.email}</div></span>
                {souAdmin && ehCanal && m.id !== eu?.id && !raiz.arquivado && (
                  <>
                    <button className="btn texto pequeno" onClick={() => rpc('definir_papel', { p_canal: raiz.id, p_pessoa: m.id, p_papel: m.papel === 'admin' ? 'membro' : 'admin' })}>
                      {m.papel === 'admin' ? 'Tirar admin' : 'Tornar admin'}</button>
                    <button className="btn texto pequeno" onClick={() => rpc('remover', { p_canal: raiz.id, p_pessoa: m.id })}>Tirar</button>
                  </>
                )}
              </div>
            ))}
          </div>
          <Rodape erro={erro}><button className="btn texto" onClick={aoFechar}>Fechar</button></Rodape>
        </>
      )}
    </Janela>
  );
}

/** Pergunta de confirmação no visual do chat (no lugar do confirm do navegador, que mostra o endereço do site). */
export function Confirmar({ texto, botao, aoConfirmar, aoFechar }: { texto: string; botao: string; aoConfirmar: () => void; aoFechar: () => void }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [aoFechar]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="janela confirmar" role="alertdialog" aria-modal="true" aria-label={texto} style={{ width: 'min(400px, calc(100vw - 32px))' }}>
        <p className="confirmar-texto">{texto}</p>
        <div className="janela-rodape">
          <span className="espaco" />
          <button className="btn texto" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" autoFocus onClick={() => { aoFechar(); aoConfirmar(); }}>{botao}</button>
        </div>
      </div>
    </div>
  );
}
