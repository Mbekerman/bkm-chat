import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fotoDataUrl, tokenDelegado, usuarios } from '../src/google.js';

test('foto web-safe vira data URL', () => {
  assert.equal(fotoDataUrl({ photoData: 'ab-_cd**', mimeType: 'image/png' }), 'data:image/png;base64,ab+/cd==');
  assert.equal(fotoDataUrl({ photoData: 'xx', mimeType: 'text/html' }), 'data:image/jpeg;base64,xx');
  assert.equal(fotoDataUrl(null), null);
});

const resp = (corpo, ok = true) => ({ ok, status: ok ? 200 : 403, text: async () => typeof corpo === 'string' ? corpo : JSON.stringify(corpo), json: async () => corpo });

test('delegação: assina em nome do administrador', async () => {
  const pedidos = [];
  const f = async (url, init) => {
    pedidos.push({ url, init });
    if (url.endsWith('/email')) return resp('sa@x.iam.gserviceaccount.com');
    if (url.includes('metadata') && url.endsWith('/token')) return resp({ access_token: 'meta' });
    if (url.includes(':signJwt')) return resp({ signedJwt: 'jwt' });
    return resp({ access_token: 'delegado' });
  };
  assert.equal(await tokenDelegado('moises@bkm.com.br', f), 'delegado');
  const assinatura = JSON.parse(JSON.parse(pedidos[2].init.body).payload);
  assert.equal(assinatura.sub, 'moises@bkm.com.br');
  assert.equal(assinatura.iss, 'sa@x.iam.gserviceaccount.com');
  assert.match(assinatura.scope, /admin\.directory\.user\.readonly$/);
});

test('lista com páginas e fotos', async () => {
  const f = async (url) => {
    if (url.includes('/photos/thumbnail')) return url.includes('ana') ? resp({ photoData: 'QQ', mimeType: 'image/jpeg' }) : resp({}, false);
    if (url.includes('pageToken=p2')) return resp({ users: [{ primaryEmail: 'bia@bkm.com.br', name: { fullName: 'Bia' }, suspended: true }] });
    return resp({ nextPageToken: 'p2', users: [{ primaryEmail: 'ana@bkm.com.br', name: { fullName: 'Ana' }, thumbnailPhotoUrl: 'u' }] });
  };
  assert.deepEqual(await usuarios('t', f), [
    { email: 'ana@bkm.com.br', nome: 'Ana', foto: 'data:image/jpeg;base64,QQ', suspenso: false },
    { email: 'bia@bkm.com.br', nome: 'Bia', foto: null, suspenso: true },
  ]);
});
