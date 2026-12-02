import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Avatar from '../components/Avatar';
import Icone from '../components/Icone';
import { mensagemErro, pessoasDb, supabase } from '../lib/supabase';

interface Pessoa { id: string; email: string; nome: string | null; foto_url: string | null; ativo: boolean; administrador: boolean; ultimo_acesso: string | null; origem: string }
interface Sistema { codigo: string; nome: string }
interface Hab { pessoa_id: string; sistema: string }

const SEM_ACENTO = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Cadastro central de pessoas (só administrador): todos os e-mails da BKM e em quais sistemas
 *  cada um está habilitado. A troca grava na hora, pelo banco (pessoas.habilitar). */
export default function Pessoas() {
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [sistemas, setSistemas] = useState<Sistema[]>([]);
  const [habs, setHabs] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [incluindo, setIncluindo] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const db = pessoasDb();
    const [p, s, h] = await Promise.all([
      db.from('pessoas').select('id,email,nome,foto_url,ativo,administrador,ultimo_acesso,origem').order('nome', { nullsFirst: false }),
      db.from('sistemas').select('codigo,nome').order('ordem'),
      db.from('habilitacoes').select('pessoa_id,sistema'),
    ]);
    const e = p.error ?? s.error ?? h.error;
    if (e) setErro(mensagemErro(e));
    else {
      setPessoas(p.data as Pessoa[]);
      setSistemas(s.data as Sistema[]);
      setHabs(new Set((h.data as Hab[]).map((x) => `${x.pessoa_id}:${x.sistema}`)));
    }
    setCarregando(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function trocar(pessoa: string, sistema: string, sim: boolean) {
    const chave = `${pessoa}:${sistema}`;
    setHabs((a) => { const n = new Set(a); if (sim) n.add(chave); else n.delete(chave); return n; });
    const { error } = await pessoasDb().rpc('habilitar', { p_pessoa: pessoa, p_sistema: sistema, p_sim: sim });
    if (error) { setErro(mensagemErro(error)); carregar(); }
  }

  // Lê nome e foto de todos os e-mails da BKM no Google Workspace (serviço chat-diretorio).
  async function atualizarDoGoogle() {
    setLendo(true); setErro(null); setAviso(null);
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch('/diretorio/sincronizar', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
      const j = await r.json().catch(() => ({ erro: 'O serviço da lista do Google ainda não está ligado.' }));
      if (!r.ok) setErro(j.erro ?? 'Não deu para ler a lista do Google.');
      else {
        setAviso(`Lidas ${j.lidas} contas do Google: ${j.novas} pessoas novas, ${j.atualizadas} com nome ou foto atualizados`
          + (j.desativadas ? `, ${j.desativadas} desativadas (suspensas no Google)` : '') + '.');
        carregar();
      }
    } catch { setErro('Não deu para falar com o serviço da lista do Google.'); }
    setLendo(false);
  }

  const filtradas = useMemo(() => {
    const b = SEM_ACENTO(busca.trim());
    return b ? pessoas.filter((p) => SEM_ACENTO(`${p.nome ?? ''} ${p.email}`).includes(b)) : pessoas;
  }, [pessoas, busca]);

  return (
    <div className="pagina-conteudo">
      <div className="titulo-linha">
        <h1>Pessoas</h1>
        <span className="espaco" />
        <button className="btn" onClick={atualizarDoGoogle} disabled={lendo}><Icone nome="atualizar" tam={18} /> {lendo ? 'Lendo o Google…' : 'Atualizar do Google'}</button>
        <button className="btn" onClick={() => setIncluindo((v) => !v)}><Icone nome="mais" tam={18} /> Adicionar pessoa</button>
      </div>
      <p className="suave">Todos os e-mails da BKM e em quais sistemas cada pessoa está habilitada. Quem entra pelo Google aparece aqui sozinho, sem nenhum sistema.</p>
      {incluindo && <Incluir aoIncluir={() => { setIncluindo(false); carregar(); }} />}
      {erro && <p className="erro">{erro}</p>}
      {aviso && <p className="aviso-ok">{aviso}</p>}
      <label className="busca busca-pagina">
        <Icone nome="busca" tam={20} />
        <input placeholder="Pesquisar pelo nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      <div className="quadro">
        <table className="tabela">
          <thead>
            <tr>
              <th>Pessoa</th>
              <th>Último acesso</th>
              {sistemas.map((s) => <th key={s.codigo} className="centro">{s.nome}</th>)}
            </tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan={2 + sistemas.length} className="suave">Carregando…</td></tr>}
            {!carregando && filtradas.length === 0 && <tr><td colSpan={2 + sistemas.length} className="suave">Ninguém encontrado.</td></tr>}
            {filtradas.map((p) => (
              <tr key={p.id} className={p.ativo ? '' : 'inativo'}>
                <td>
                  <div className="pessoa">
                    <Avatar nome={p.nome ?? p.email} foto={p.foto_url} />
                    <div>
                      <div>{p.nome ?? '—'}{p.administrador && <span className="chip">Administrador</span>}</div>
                      <div className="suave pequeno">{p.email}</div>
                    </div>
                  </div>
                </td>
                <td className="suave">{p.ultimo_acesso ? new Date(p.ultimo_acesso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca entrou'}</td>
                {sistemas.map((s) => {
                  const on = habs.has(`${p.id}:${s.codigo}`);
                  return (
                    <td key={s.codigo} className="centro">
                      <button
                        className={`chave${on ? ' ligada' : ''}`}
                        role="switch"
                        aria-checked={on}
                        aria-label={`${p.nome ?? p.email} no ${s.nome}`}
                        onClick={() => trocar(p.id, s.codigo, !on)}
                      ><span /></button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Incluir({ aoIncluir }: { aoIncluir: () => void }) {
  const [email, setEmail] = useState('');
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    const { error } = await pessoasDb().rpc('incluir', { p_email: email, p_nome: nome || null });
    if (error) setErro(mensagemErro(error)); else aoIncluir();
  }
  return (
    <form className="quadro form-incluir" onSubmit={enviar}>
      <label>E-mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@bkm.com.br" /></label>
      <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
      <button className="btn primario" type="submit">Incluir</button>
      {erro && <p className="erro">{erro}</p>}
    </form>
  );
}
