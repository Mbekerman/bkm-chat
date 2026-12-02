// chat-diretorio: lê a lista do Google Workspace e grava no cadastro central de pessoas com o
// login de quem pediu (pessoas.sincronizar_diretorio só aceita administrador do cadastro).
//   GET  /diretorio/saude
//   POST /diretorio/sincronizar   Authorization: Bearer <token do Supabase>
import { createServer } from 'node:http';
import { tokenDelegado, usuarios } from './google.js';

const { SUPABASE_URL, SUPABASE_KEY, DIRETORIO_ADMIN, PORT = '8080' } = process.env;

async function rpc(nome, corpo, token) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
      'Content-Profile': 'pessoas', 'Accept-Profile': 'pessoas' },
    body: JSON.stringify(corpo),
  });
  const t = await r.text();
  if (!r.ok) { const e = new Error(t); e.status = r.status; throw e; }
  return t ? JSON.parse(t) : null;
}

let rodando = false;
function responder(res, status, corpo) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(corpo));
}

createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/diretorio/saude') {
      return responder(res, 200, { ok: true, configurado: !!(SUPABASE_URL && SUPABASE_KEY && DIRETORIO_ADMIN) });
    }
    if (req.method !== 'POST' || req.url !== '/diretorio/sincronizar') return responder(res, 404, { erro: 'Não encontrado.' });
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) return responder(res, 401, { erro: 'Faça login.' });
    // confere o administrador antes de ler o Google
    if (!await rpc('eh_administrador', {}, token)) return responder(res, 403, { erro: 'Só o administrador do cadastro.' });
    if (rodando) return responder(res, 409, { erro: 'Já está atualizando. Tente em um minuto.' });
    rodando = true;
    try {
      const lista = await usuarios(await tokenDelegado(DIRETORIO_ADMIN));
      const r = await rpc('sincronizar_diretorio', { p_usuarios: lista }, token);
      return responder(res, 200, { ...r, lidas: lista.length });
    } finally { rodando = false; }
  } catch (e) {
    console.error(e);
    return responder(res, e.status === 401 ? 401 : 502, { erro: String(e.message ?? e).slice(0, 400) });
  }
}).listen(Number(PORT), () => console.log(`chat-diretorio na porta ${PORT}`));
