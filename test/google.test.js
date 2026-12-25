import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';

const ORIGIN = 'https://jardim.test';
const dir = mkdtempSync(join(tmpdir(), 'bmq-g-'));
const dbPath = join(dir, 'test.db');
const codes = new Map();
let fake, fakeUrl, app, base;

const listen = (server) => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`)));
const close = (server) => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
const get = (path, cookie) => fetch(base + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const send = (method, path, cookie, body) =>
  fetch(base + path, { method, headers: { origin: ORIGIN, cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
const jar = (response) => response.headers.getSetCookie().filter((c) => !c.includes('Max-Age=0')).map((c) => c.split(';')[0]).join('; ');
const garden = async (cookie) => (await (await get('/api/suitors', cookie)).json()).suitors.map((s) => s.name);

async function start(google) {
  app = createApp({
    dbPath, publicUrl: ORIGIN, loginUrl: fakeUrl, perMinute: 60,
    google: google && { clientId: 'cliente', clientSecret: 'segredo', endpoints: { authorizeUrl: `${fakeUrl}/authorize`, tokenUrl: `${fakeUrl}/token`, issuers: ['google'] } },
  });
  base = await listen(app);
}
async function login(profile, { claims = {}, state, extraCookie = '' } = {}) {
  const begin = await get('/auth/google');
  const url = new URL(begin.headers.get('location'));
  codes.set('codigo', {
    challenge: url.searchParams.get('code_challenge'),
    claims: { iss: 'google', aud: 'cliente', exp: Date.now() / 1000 + 60, nonce: url.searchParams.get('nonce'), email_verified: true, ...profile, ...claims },
  });
  return get(`/auth/google/callback?code=codigo&state=${state ?? url.searchParams.get('state')}`, `${jar(begin)}; ${extraCookie}`);
}

before(async () => {
  fake = createServer(async (request, response) => {
    if (request.url === '/token') {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const form = new URLSearchParams(raw);
      const saved = codes.get(form.get('code'));
      const ok = form.get('client_secret') === 'segredo' && createHash('sha256').update(form.get('code_verifier')).digest('base64url') === saved.challenge;
      response.writeHead(ok ? 200 : 400, { 'content-type': 'application/json' });
      return response.end(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify(saved.claims)).toString('base64url')}.x` }));
    }
    const id = /session_token=(\w+)/.exec(request.headers.cookie ?? '')?.[1];
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(id ? { user: { id, name: id, email: `${id}@Exemplo.com` } } : null));
  });
  fakeUrl = await listen(fake);
});
after(async () => { await close(app); await close(fake); rmSync(dir, { recursive: true }); });

test('quem usava o login central mantém o jardim ao entrar com Google', async () => {
  await start(false);
  for (const id of ['lia', 'eva']) await send('PUT', '/api/suitors/s1', `better-auth.session_token=${id}`, { name: `Par de ${id}` });
  assert.equal((await get('/auth/google')).status, 404);
  await close(app);
  await start(true);
  assert.equal((await get('/api/suitors', 'better-auth.session_token=lia')).status, 401);
  assert.deepEqual(await garden(jar(await login({ sub: 'g-lia', email: 'Lia@exemplo.com', name: 'Lia S' }))), ['Par de lia']);
});

test('pessoa nova ganha um jardim vazio e volta para ele no próximo acesso', async () => {
  const first = await login({ sub: 'g-nova', email: 'nova@exemplo.com', name: 'Nova' });
  assert.equal(first.headers.get('location'), '/');
  assert.ok(first.headers.getSetCookie().every((c) => /HttpOnly; Secure; SameSite=Lax/.test(c)));
  const cookie = jar(first);
  assert.deepEqual(await garden(cookie), []);
  await send('PUT', '/api/suitors/n1', cookie, { name: 'Novo' });
  assert.deepEqual(await garden(jar(await login({ sub: 'g-nova', email: 'mudou@exemplo.com', name: 'Nova' }))), ['Novo']);
});

test('conta já ligada não é tomada por outra com o mesmo e-mail', async () => {
  assert.deepEqual(await garden(jar(await login({ sub: 'g-intruso', email: 'lia@exemplo.com', name: 'X' }))), []);
});

test('retorno inválido do Google não abre sessão', async () => {
  const eva = { sub: 'g-eva', email: 'eva@exemplo.com' };
  const attempts = [{ state: 'outro' }, ...[{ email_verified: false }, { aud: 'x' }, { iss: 'x' }, { nonce: 'x' }, { exp: 1 }].map((claims) => ({ claims }))];
  for (const attempt of attempts) {
    const response = await login(eva, attempt);
    assert.equal(response.headers.get('location'), '/?entrada=falhou', JSON.stringify(attempt));
    assert.equal(jar(response), '');
  }
});

test('sair encerra a sessão no servidor', async () => {
  const cookie = jar(await login({ sub: 'g-nova', email: 'nova@exemplo.com' }));
  assert.equal((await send('POST', '/api/logout', cookie)).status, 200);
  assert.equal((await get('/api/suitors', cookie)).status, 401);
});

test('excluir a conta apaga tudo dela e nada das outras', async () => {
  const lia = jar(await login({ sub: 'g-lia', email: 'lia@exemplo.com', name: 'Lia' }));
  const other = jar(await login({ sub: 'g-lia', email: 'lia@exemplo.com', name: 'Lia' }));
  const nova = jar(await login({ sub: 'g-nova', email: 'nova@exemplo.com', name: 'Nova' }));
  const { token } = await (await send('POST', '/api/counselors', lia, { name: 'Tia' })).json();
  await fetch(`${base}/api/advice/s1`, { method: 'PUT', headers: { origin: ORIGIN, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{"stance":"bem"}' });
  assert.equal((await send('DELETE', '/api/account', lia)).status, 200);
  for (const cookie of [lia, other]) assert.equal((await get('/api/suitors', cookie)).status, 401);
  assert.equal((await fetch(`${base}/api/advice`, { headers: { authorization: `Bearer ${token}` } })).status, 401);
  assert.deepEqual(await garden(jar(await login({ sub: 'g-lia', email: 'lia@exemplo.com' }))), []);
  assert.deepEqual(await garden(nova), ['Novo']);
});

test('excesso de pedidos do mesmo endereço recebe 429', async () => {
  const hit = (ip) => fetch(`${base}/api/config`, { headers: { 'x-forwarded-for': `9.9.9.9, ${ip}` } }).then((r) => r.status);
  const statuses = [];
  for (let i = 0; i < 61; i++) statuses.push(await hit('1.1.1.1'));
  assert.deepEqual([statuses[59], statuses[60], await hit('2.2.2.2')], [200, 429, 200]);
});
