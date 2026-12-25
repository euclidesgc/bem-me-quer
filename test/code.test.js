import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server/app.js';

const ORIGIN = 'https://jardim.test';
const dir = mkdtempSync(join(tmpdir(), 'bmq-c-'));
const dbPath = join(dir, 'test.db');
let shared, loginUrl, app, base, mailDown = false;
const sent = [];

const listen = (server) => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`)));
const close = (server) => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
const send = (method, path, cookie, body, origin = ORIGIN) =>
  fetch(base + path, { method, headers: { ...(origin && { origin }), ...(cookie && { cookie }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
const jar = (response) => response.headers.getSetCookie().filter((c) => !c.includes('Max-Age=0')).map((c) => c.split(';')[0]).join('; ');
const garden = async (cookie) => (await send('GET', '/api/suitors', cookie)).json();
async function start(options = {}) {
  app = createApp({ dbPath, publicUrl: ORIGIN, loginUrl, perMinute: 1000, codesPerHour: 1000, sendCode: async (email, code) => { if (mailDown) throw new Error('fora'); sent.push({ email, code }); }, ...options });
  base = await listen(app);
}
async function ask(email) {
  const response = await send('POST', '/api/code', null, { email });
  return { status: response.status, cookie: jar(response), code: sent.at(-1)?.code };
}
const check = (cookie, code) => send('POST', '/api/code/check', cookie, { code });
async function enter(email) {
  const { cookie, code } = await ask(email);
  return jar(await check(cookie, code));
}
const wrong = (code) => String((Number(code) + 1) % 1000000).padStart(6, '0');

before(async () => {
  shared = createServer((request, response) => {
    const id = /session_token=(\w+)/.exec(request.headers.cookie ?? '')?.[1];
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(id ? { user: { id, name: id, email: `${id}@exemplo.com` } } : null));
  });
  loginUrl = await listen(shared);
});
after(async () => { await close(app); await close(shared); rmSync(dir, { recursive: true }); });

test('quem usava o login central mantém o jardim ao entrar com código', async () => {
  await start({ sendCode: null });
  await send('PUT', '/api/suitors/s1', 'better-auth.session_token=lia', { name: 'Par de lia' });
  assert.equal((await send('POST', '/api/code', null, { email: 'lia@exemplo.com' })).status, 401);
  await close(app);
  await start();
  const mine = await garden(await enter(' Lia@Exemplo.com '));
  assert.deepEqual([mine.name, mine.suitors.map((s) => s.name)], ['lia', ['Par de lia']]);
});

test('pessoa nova cria a conta, escolhe o nome e reencontra o jardim', async () => {
  const cookie = await enter('nova@exemplo.com');
  assert.deepEqual(await garden(cookie), { name: '', suitors: [], counselors: [], advices: [] });
  assert.equal((await send('PUT', '/api/me', cookie, { name: ' ' })).status, 400);
  assert.equal((await send('PUT', '/api/me', cookie, { name: 'Nova Silva' })).status, 200);
  await send('PUT', '/api/suitors/n1', cookie, { name: 'Novo' });
  const again = await garden(await enter('nova@exemplo.com'));
  assert.deepEqual([again.name, again.suitors.length], ['Nova', 1]);
});

test('código serve uma vez só, no navegador que pediu', async () => {
  const one = await ask('a@exemplo.com');
  const two = await ask('a@exemplo.com');
  assert.equal((await check('', two.code)).status, 400);
  if (one.code !== two.code) assert.equal((await check(one.cookie, two.code)).status, 400);
  assert.equal((await check(two.cookie, two.code)).status, 200);
  assert.equal((await check(two.cookie, two.code)).status, 400);
});

test('depois de cinco erros nem o código certo entra', async () => {
  const { cookie, code } = await ask('b@exemplo.com');
  for (let i = 0; i < 5; i++) assert.equal((await check(cookie, wrong(code))).status, 400);
  assert.equal((await check(cookie, code)).status, 400);
});

test('código vence e não fica legível no banco', async () => {
  const { cookie, code } = await ask('c@exemplo.com');
  const db = new DatabaseSync(dbPath);
  const row = db.prepare("SELECT * FROM login_codes WHERE email = 'c@exemplo.com'").get();
  assert.ok(!Object.values(row).some((value) => String(value) === code) && !cookie.includes(row.id_hash));
  db.exec("UPDATE login_codes SET created_at = created_at - 600001 WHERE email = 'c@exemplo.com'");
  db.close();
  assert.equal((await check(cookie, code)).status, 400);
});

test('e-mail inválido, outra origem e falha no envio são recusados', async () => {
  for (const email of ['', 'x', 'a@b', 'a@b.com,c@d.com', 'a@b.com\nBcc: c@d.com', '<a@b.com>']) assert.equal((await ask(email)).status, 400, email);
  assert.equal((await send('POST', '/api/code', null, { email: 'a@exemplo.com' }, 'https://outro.test')).status, 403);
  mailDown = true;
  try { assert.equal((await ask('d@exemplo.com')).status, 503); } finally { mailDown = false; }
});

test('limita códigos por e-mail e por endereço', async () => {
  for (let i = 0; i < 10; i++) assert.equal((await ask('e@exemplo.com')).status, 200);
  assert.equal((await ask('e@exemplo.com')).status, 429);
  await close(app);
  await start({ codesPerHour: 1 });
  assert.deepEqual([(await ask('f@exemplo.com')).status, (await ask('g@exemplo.com')).status], [200, 429]);
});
