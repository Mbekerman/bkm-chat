import { Navigate, Route, Routes } from 'react-router-dom';
import { useSessao } from './lib/sessao';
import { configurado } from './lib/supabase';
import Entrar from './pages/Entrar';
import Aviso from './pages/Aviso';
import Moldura from './components/Moldura';
import Conversas from './pages/Conversas';
import Pessoas from './pages/Pessoas';

export default function App() {
  const { carregando, session, eu, erro, noChat, sair, recarregar } = useSessao();

  if (!configurado) return <Aviso titulo="Sistema sem configuração" texto="Falta o endereço e a chave do banco (SUPABASE_URL e SUPABASE_KEY)." />;
  if (!session) return <Entrar />;
  if (carregando) return <Aviso titulo="Entrando…" />;
  if (erro) return <Aviso titulo="Não foi possível entrar" texto={erro} acoes={[{ rotulo: 'Tentar de novo', fazer: recarregar }, { rotulo: 'Sair', fazer: sair }]} />;
  if (!eu) return <Aviso titulo="Entrando…" />;
  if (!eu.ativo) return <Aviso titulo="Acesso desativado" texto="Seu cadastro está desativado. Fale com o TI." acoes={[{ rotulo: 'Sair', fazer: sair }]} />;

  return (
    <Routes>
      <Route element={<Moldura />}>
        <Route index element={noChat ? <Conversas /> : <SemChat />} />
        <Route path="c/:id" element={noChat ? <Conversas /> : <SemChat />} />
        <Route path="pessoas" element={eu.administrador ? <Pessoas /> : <Navigate to="/" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function SemChat() {
  return (
    <div className="vazio-pagina">
      <h1>Você ainda não está habilitado no BKM Chat</h1>
      <p className="suave">Peça ao TI para liberar o seu acesso.</p>
    </div>
  );
}
