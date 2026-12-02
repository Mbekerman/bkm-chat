// Directory API do Google Workspace, só leitura, pela conta de serviço do próprio Cloud Run, sem
// chave: o servidor de metadados dá o token da conta, a IAM Credentials assina com ela o pedido de
// delegação em nome de um administrador do Workspace (DIRETORIO_ADMIN) e o Google devolve o token
// com o escopo admin.directory.user.readonly, que o administrador autorizou uma vez no Admin.
const ESCOPO = 'https://www.googleapis.com/auth/admin.directory.user.readonly';
const META = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default';

async function json(r, oque) {
  const t = await r.text();
  if (!r.ok) throw new Error(`${oque}: ${r.status} ${t.slice(0, 300)}`);
  return JSON.parse(t);
}

export async function tokenDelegado(admin, f = fetch) {
  const h = { 'Metadata-Flavor': 'Google' };
  const conta = (await (await f(`${META}/email`, { headers: h })).text()).trim();
  const { access_token } = await json(await f(`${META}/token`, { headers: h }), 'token da conta');
  const agora = Math.floor(Date.now() / 1000);
  const payload = { iss: conta, sub: admin, scope: ESCOPO, aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 600 };
  const { signedJwt } = await json(await f(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${conta}:signJwt`, {
    method: 'POST', headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: JSON.stringify(payload) }),
  }), 'assinatura');
  const tk = await json(await f('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedJwt }),
  }), 'delegação (o administrador autorizou a conta no Admin do Google?)');
  return tk.access_token;
}

// A foto vem em base64 "web-safe"; vira data: URL, que o navegador mostra sem login no Google.
export function fotoDataUrl(foto) {
  if (!foto?.photoData) return null;
  const b64 = foto.photoData.replace(/-/g, '+').replace(/_/g, '/').replace(/\*/g, '=').replace(/\./g, '=');
  const tipo = /^image\/(jpeg|png|gif|webp)$/.test(foto.mimeType ?? '') ? foto.mimeType : 'image/jpeg';
  return `data:${tipo};base64,${b64}`;
}

/** Todos os usuários do Workspace, com nome, foto e se está suspenso. */
export async function usuarios(token, f = fetch) {
  const api = 'https://admin.googleapis.com/admin/directory/v1/users';
  const auth = { Authorization: `Bearer ${token}` };
  const lista = [];
  let pagina;
  do {
    const q = new URLSearchParams({ customer: 'my_customer', maxResults: '500', projection: 'basic',
      fields: 'nextPageToken,users(primaryEmail,name/fullName,suspended,thumbnailPhotoUrl)' });
    if (pagina) q.set('pageToken', pagina);
    const j = await json(await f(`${api}?${q}`, { headers: auth }), 'lista de usuários');
    lista.push(...(j.users ?? []));
    pagina = j.nextPageToken;
  } while (pagina);
  const saida = [];
  for (let i = 0; i < lista.length; i += 8) {
    saida.push(...await Promise.all(lista.slice(i, i + 8).map(async (u) => {
      let foto = null;
      if (u.thumbnailPhotoUrl) {
        const r = await f(`${api}/${encodeURIComponent(u.primaryEmail)}/photos/thumbnail`, { headers: auth });
        if (r.ok) foto = fotoDataUrl(await r.json());
      }
      return { email: u.primaryEmail, nome: u.name?.fullName ?? null, foto, suspenso: !!u.suspended };
    })));
  }
  return saida;
}
