import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';

const ORIGIN = 'https://jardim.test';
const dir = mkdtempSync(join(tmpdir(), 'bmq-'));
const dbPath = join(dir, 'test.db');
let app, login, base, loginUrl, loginDown = false, seenCookie;

const listen = (server) => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`)));
const close = (server) => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
const call = (method, path, { as, body, origin = ORIGIN, type = 'application/json' } = {}) =>
  fetch(base + path, {
    method,
    headers: { ...(as && { cookie: `outro=x; __Secure-better-auth.session_token=${as}` }), ...(origin && { origin }), ...(body !== undefined && { 'content-type': type }) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
const names = async (as) => (await (await call('GET', '/api/suitors', { as })).json()).suitors.map((s) => s.name);

before(async () => {
  login = createServer((request, response) => {
    seenCookie = request.headers.cookie;
    const user = /session_token=(ana|bia)$/.exec(request.headers.cookie ?? '')?.[1];
    response.writeHead(loginDown ? 500 : 200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(user ? { session: {}, user: { id: user } } : null));
  });
  loginUrl = await listen(login);
  app = createApp({ dbPath, publicUrl: ORIGIN, loginUrl });
  base = await listen(app);
});
after(async () => { await close(app); await close(login); rmSync(dir, { recursive: true }); });

test('sem sessão ou com sessão inválida responde 401', async () => {
  assert.equal((await call('GET', '/api/suitors')).status, 401);
  assert.equal((await call('GET', '/api/suitors', { as: 'falsa' })).status, 401);
  assert.equal((await call('PUT', '/api/suitors/a1', { body: { name: 'Zé' } })).status, 401);
});

test('cada pessoa só enxerga e altera o próprio jardim', async () => {
  assert.equal((await call('PUT', '/api/suitors/x1', { as: 'ana', body: { name: 'Zé' } })).status, 200);
  assert.equal((await call('PUT', '/api/suitors/x1', { as: 'bia', body: { name: 'Beto' } })).status, 200);
  assert.equal((await call('DELETE', '/api/suitors/x1', { as: 'bia' })).status, 200);
  assert.deepEqual(await names('ana'), ['Zé']);
  assert.deepEqual(await names('bia'), []);
});

test('só o cookie de sessão é repassado ao login', async () => {
  await names('ana');
  assert.equal(seenCookie, '__Secure-better-auth.session_token=ana');
});

test('escrita de outra origem é recusada', async () => {
  for (const origin of ['https://outro.test', null]) {
    assert.equal((await call('DELETE', '/api/suitors/x1', { as: 'ana', origin })).status, 403);
  }
  assert.deepEqual(await names('ana'), ['Zé']);
});

test('entrada inválida é recusada e a válida é normalizada', async () => {
  assert.equal((await call('PUT', '/api/suitors/x2', { as: 'ana', body: { name: ' ' } })).status, 400);
  assert.equal((await call('PUT', '/api/suitors/x2', { as: 'ana', body: 'null' })).status, 400);
  assert.equal((await call('PUT', '/api/suitors/x2', { as: 'ana', body: '{' })).status, 400);
  assert.equal((await call('PUT', '/api/suitors/x2', { as: 'ana', body: '{}', type: 'text/plain' })).status, 415);
  assert.equal((await call('PUT', '/api/suitors/x2', { as: 'ana', body: 'x'.repeat(1100000) })).status, 413);
  const { suitor } = await (await call('PUT', '/api/suitors/x1', { as: 'ana', body: { name: 'Zé', id: 'outro', color: 'url(x)', r: { humor: 99 } } })).json();
  assert.deepEqual([suitor.id, suitor.color, suitor.r.humor], ['x1', '#c2185b', 5]);
});

test('lote acima do limite não grava nada', async () => {
  const body = Array.from({ length: 201 }, (_, i) => ({ id: `n${i}`, name: `N${i}` }));
  assert.equal((await call('POST', '/api/suitors', { as: 'bia', body })).status, 409);
  assert.deepEqual(await names('bia'), []);
});

test('login fora do ar vira 503, não 401', async () => {
  loginDown = true;
  try { assert.equal((await call('GET', '/api/suitors', { as: 'ana' })).status, 503); } finally { loginDown = false; }
});

test('os dados sobrevivem a um reinício', async () => {
  await close(app);
  app = createApp({ dbPath, publicUrl: ORIGIN, loginUrl });
  base = await listen(app);
  assert.deepEqual(await names('ana'), ['Zé']);
});

test('não serve arquivos fora da lista', async () => {
  assert.equal((await call('GET', '/')).status, 200);
  for (const path of ['/server/app.js', '/..%2fpackage.json', '/data/bem-me-quer.db']) assert.equal((await call('GET', path)).status, 404);
});
