import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { clean } from '../site/model.js';
import { createGoogle } from './google.js';

const MAX_BODY = 1024 * 1024;
const MAX_SUITORS = 200;
const MAX_COUNSELORS = 30;
const MAX_ADVICE = 280;
const SESSION_DAYS = 60;
const OWN_COOKIE = '__Host-bmq';
const FLOW_COOKIE = '__Host-bmq-login';
const CODE_COOKIE = '__Host-bmq-code';
const CODE_MINUTES = 10;
const CODE_ATTEMPTS = 5;
const CODES_PER_EMAIL_A_DAY = 10;
const CODES_A_DAY = 300;
const HOUR = 3600000;
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/;
const SESSION_COOKIE = /^(__Secure-)?better-auth\.session_token=/;
const ID = /^[\w-]{1,40}$/;

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/privacidade': ['privacidade.html', 'text/html; charset=utf-8'],
  '/view.js': ['view.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/conselho': ['conselho.html', 'text/html; charset=utf-8'],
  '/conselho.js': ['conselho.js', 'text/javascript; charset=utf-8'],
  '/model.js': ['model.js', 'text/javascript; charset=utf-8'],
  '/fonts/bagel.woff2': ['fonts/bagel.woff2', 'font/woff2'],
  '/fonts/figtree.woff2': ['fonts/figtree.woff2', 'font/woff2'],
};

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const cookies = (request) => (request.headers.cookie ?? '').split(/;\s*/);
const readCookie = (request, name) =>
  cookies(request).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
const writeCookie = (name, value, maxAge) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
const clientAddress = (request) =>
  request.headers['x-forwarded-for']?.split(',').at(-1).trim() ?? request.socket.remoteAddress;
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function createLimiter(limit, windowMs) {
  let hits = new Map();
  let windowStart = Date.now();
  return (key) => {
    if (Date.now() - windowStart > windowMs) {
      hits = new Map();
      windowStart = Date.now();
    }
    const count = (hits.get(key) ?? 0) + 1;
    hits.set(key, count);
    return count <= limit;
  };
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS suitors (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS counselors (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE INDEX IF NOT EXISTS counselors_by_user ON counselors (user_id);
    CREATE TABLE IF NOT EXISTS advices (
      counselor_id TEXT NOT NULL REFERENCES counselors (id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      suitor_id TEXT NOT NULL,
      stance TEXT NOT NULL CHECK (stance IN ('bem', 'mal')),
      text TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (counselor_id, suitor_id),
      FOREIGN KEY (user_id, suitor_id) REFERENCES suitors (user_id, id) ON DELETE CASCADE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS advices_by_suitor ON advices (user_id, suitor_id);
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      google_sub TEXT UNIQUE,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE INDEX IF NOT EXISTS users_by_email ON users (email);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions (user_id);
    CREATE TABLE IF NOT EXISTS login_codes (
      id_hash TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS login_codes_by_email ON login_codes (email);
  `);
  const select = db.prepare('SELECT data FROM suitors WHERE user_id = ? ORDER BY rowid');
  const count = db.prepare('SELECT count(*) AS n FROM suitors WHERE user_id = ?');
  const remove = db.prepare('DELETE FROM suitors WHERE user_id = ? AND id = ?');
  const upsert = db.prepare(`
    INSERT INTO suitors (user_id, id, data) VALUES (?, ?, ?)
    ON CONFLICT (user_id, id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP
  `);
  const counselorsOf = db.prepare('SELECT id, name FROM counselors WHERE user_id = ? ORDER BY rowid');
  const counselorByToken = db.prepare('SELECT id, user_id AS userId, owner_name AS owner, name FROM counselors WHERE token_hash = ?');
  const insertCounselor = db.prepare('INSERT INTO counselors (id, user_id, owner_name, name, token_hash) VALUES (?, ?, ?, ?, ?)');
  const removeCounselor = db.prepare('DELETE FROM counselors WHERE user_id = ? AND id = ?');
  const advicesOf = db.prepare(`
    SELECT a.suitor_id AS suitorId, a.counselor_id AS counselorId, c.name, a.stance, a.text, a.updated_at AS updatedAt
    FROM advices a JOIN counselors c ON c.id = a.counselor_id
    WHERE a.user_id = ? ORDER BY a.updated_at
  `);
  const advicesBy = db.prepare('SELECT suitor_id AS suitorId, stance, text FROM advices WHERE counselor_id = ?');
  const upsertAdvice = db.prepare(`
    INSERT INTO advices (counselor_id, user_id, suitor_id, stance, text) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (counselor_id, suitor_id) DO UPDATE
    SET stance = excluded.stance, text = excluded.text, updated_at = CURRENT_TIMESTAMP
  `);
  const rememberUser = db.prepare(`
    INSERT INTO users (id, email, name) VALUES (?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET email = excluded.email, name = excluded.name
    WHERE email <> excluded.email OR name <> excluded.name
  `);
  const userBySub = db.prepare('SELECT id FROM users WHERE google_sub = ?');
  const unlinkedByEmail = db.prepare('SELECT id FROM users WHERE email = ? AND google_sub IS NULL');
  const anyByEmail = db.prepare('SELECT id FROM users WHERE email = ? ORDER BY created_at, rowid LIMIT 1');
  const insertUser = db.prepare('INSERT INTO users (id, email, name) VALUES (?, ?, ?)');
  const renameUser = db.prepare('UPDATE users SET name = ? WHERE id = ?');
  const linkGoogle = db.prepare(`
    UPDATE users SET google_sub = ?, email = ?, name = CASE WHEN name = '' THEN ? ELSE name END WHERE id = ?
  `);
  const insertCode = db.prepare('INSERT INTO login_codes (id_hash, email, code_hash, created_at) VALUES (?, ?, ?, ?)');
  const countCodes = db.prepare('SELECT count(*) AS total, count(*) FILTER (WHERE email = ?) AS mine FROM login_codes');
  const removeOldCodes = db.prepare('DELETE FROM login_codes WHERE created_at <= ?');
  const tryCode = db.prepare(`
    UPDATE login_codes SET attempts = attempts + 1
    WHERE id_hash = ? AND attempts < ${CODE_ATTEMPTS} AND created_at > ?
    RETURNING email, code_hash AS codeHash
  `);
  const spendCode = db.prepare(`UPDATE login_codes SET attempts = ${CODE_ATTEMPTS} WHERE id_hash = ?`);
  const insertSession = db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)');
  const sessionUser = db.prepare(`
    SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?
  `);
  const removeSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const removeExpired = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const accountTables = ['advices', 'counselors', 'suitors', 'sessions'].map((table) =>
    db.prepare(`DELETE FROM ${table} WHERE user_id = ?`),
  );
  const removeUser = db.prepare('DELETE FROM users WHERE id = ?');
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function openSession(id) {
    const token = randomBytes(32).toString('base64url');
    removeExpired.run(Date.now());
    insertSession.run(hashToken(token), id, Date.now() + SESSION_DAYS * 86400000);
    return token;
  }
  function createUser(email, name) {
    const id = randomUUID();
    insertUser.run(id, email, name);
    return id;
  }
  return {
    createCode: (email) =>
      transaction(() => {
        removeOldCodes.run(Date.now() - 24 * HOUR);
        const { total, mine } = countCodes.get(email);
        if (mine >= CODES_PER_EMAIL_A_DAY) throw new HttpError(429, 'Muitos códigos pedidos para este e-mail. Tente amanhã.');
        if (total >= CODES_A_DAY) throw new HttpError(503, 'O envio de códigos chegou ao limite de hoje. Tente amanhã.');
        const id = randomBytes(32).toString('base64url');
        const code = String(randomInt(1000000)).padStart(6, '0');
        insertCode.run(hashToken(id), email, hashToken(`${id}.${code}`), Date.now());
        return { id, code };
      }),
    checkCode(id, code) {
      const found = tryCode.get(hashToken(id), Date.now() - CODE_MINUTES * 60000);
      if (!found || found.codeHash !== hashToken(`${id}.${code}`)) return null;
      spendCode.run(hashToken(id));
      return found.email;
    },
    signInByEmail: (email) => transaction(() => openSession(anyByEmail.get(email)?.id ?? createUser(email, ''))),
    renameUser: (id, name) => renameUser.run(name, id),
    rememberUser: ({ id, email, name }) => rememberUser.run(id, email, name),
    signIn: ({ sub, email, name }) =>
      transaction(() => {
        const id = (userBySub.get(sub) ?? unlinkedByEmail.get(email))?.id ?? createUser(email, name);
        linkGoogle.run(sub, email, name, id);
        return openSession(id);
      }),
    sessionUser: (token) => sessionUser.get(hashToken(token), Date.now()),
    signOut: (token) => removeSession.run(hashToken(token)),
    removeAccount: (user) =>
      transaction(() => {
        for (const statement of accountTables) statement.run(user);
        removeUser.run(user);
      }),
    counselors: (user) => counselorsOf.all(user),
    counselorByToken: (token) => counselorByToken.get(hashToken(token)),
    addCounselor(user, owner, name) {
      if (counselorsOf.all(user).length >= MAX_COUNSELORS) {
        throw new HttpError(409, `Dá para ter até ${MAX_COUNSELORS} conselheiros. Remova um para convidar outro.`);
      }
      const id = randomUUID();
      const token = randomBytes(24).toString('base64url');
      insertCounselor.run(id, user, owner, name, hashToken(token));
      return { counselor: { id, name }, token };
    },
    removeCounselor: (user, id) => removeCounselor.run(user, id),
    advices: (user) => advicesOf.all(user),
    advicesBy: (counselor) => advicesBy.all(counselor),
    saveAdvice: (counselor, suitorId, stance, comment) =>
      upsertAdvice.run(counselor.id, counselor.userId, suitorId, stance, comment),
    list: (user) => select.all(user).map((row) => JSON.parse(row.data)),
    remove: (user, id) => remove.run(user, id),
    save: (user, suitors) =>
      transaction(() => {
        for (const suitor of suitors) upsert.run(user, suitor.id, JSON.stringify(suitor));
        if (count.get(user).n > MAX_SUITORS) {
          throw new HttpError(409, `O jardim comporta até ${MAX_SUITORS} pretendentes.`);
        }
      }),
    ping: () => db.prepare('SELECT 1').get(),
    close: () => db.close(),
  };
}

async function readJson(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) {
    throw new HttpError(415, 'Envie JSON.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Conteúdo grande demais.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'JSON inválido.');
  }
}

export function createApp({ dbPath, publicUrl, loginUrl, google: googleOptions, sendCode, perMinute = 120, codesPerHour = 20 }) {
  const store = openStore(dbPath);
  const google = googleOptions && createGoogle({ ...googleOptions, redirectUri: `${publicUrl}/auth/google/callback` });
  const allowed = createLimiter(perMinute, 60000);
  const codeAllowed = createLimiter(codesPerHour, HOUR);
  const ownLogin = Boolean(google || sendCode);
  const site = new URL('../site/', import.meta.url);
  const files = Object.fromEntries(
    Object.entries(FILES).map(([path, [file, type]]) => [path, { type, body: readFileSync(new URL(file, site)) }]),
  );
  const securityHeaders = {
    'content-security-policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ${loginUrl}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-robots-tag': 'noindex, nofollow',
  };

  async function sharedUser(request) {
    const cookie = cookies(request).filter((part) => SESSION_COOKIE.test(part)).join('; ');
    if (!cookie) return null;
    let session;
    try {
      const response = await fetch(`${loginUrl}/api/auth/get-session?disableRefresh=true`, {
        headers: { cookie },
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error(`login respondeu ${response.status}`);
      session = await response.json();
    } catch (error) {
      console.error('Falha ao validar a sessão:', error.message);
      throw new HttpError(503, 'O login não respondeu. Tente de novo em instantes.');
    }
    if (typeof session?.user?.id !== 'string' || !session.user.id) return null;
    const { id, email, name } = session.user;
    const user = { id, email: text(email, 254).toLowerCase(), name: text(name, 60) };
    if (user.email) store.rememberUser(user);
    return user;
  }

  async function requireUser(request) {
    const token = ownLogin && readCookie(request, OWN_COOKIE);
    const user = ownLogin ? token && store.sessionUser(token) : await sharedUser(request);
    if (!user) throw new HttpError(401, 'Entre para continuar.');
    return { id: user.id, name: user.name.split(/\s+/)[0] };
  }

  async function sendLoginCode(request, setCookies) {
    const email = text((await readJson(request))?.email, 254).toLowerCase();
    if (!EMAIL.test(email)) throw new HttpError(400, 'Confira o e-mail digitado.');
    if (!codeAllowed(clientAddress(request))) throw new HttpError(429, 'Muitos códigos pedidos. Tente de novo mais tarde.');
    const { id, code } = store.createCode(email);
    try {
      await sendCode(email, code);
    } catch (error) {
      console.error('Falha ao enviar o código:', error.code ?? error.name);
      throw new HttpError(503, 'Não deu para enviar o código. Tente de novo em instantes.');
    }
    setCookies.push(writeCookie(CODE_COOKIE, id, CODE_MINUTES * 60));
    return { ok: true };
  }

  async function enterWithCode(request, setCookies) {
    const code = text((await readJson(request))?.code, 20).replace(/\D/g, '');
    const id = readCookie(request, CODE_COOKIE);
    const email = id && store.checkCode(id, code);
    if (!email) throw new HttpError(400, 'Código errado ou vencido. Confira ou peça outro.');
    // Quem já usava o login central pode ainda não ter o e-mail guardado aqui.
    await sharedUser(request).catch(() => null);
    const token = store.signInByEmail(email);
    setCookies.push(writeCookie(CODE_COOKIE, '', 0), writeCookie(OWN_COOKIE, token, SESSION_DAYS * 86400));
    return { ok: true };
  }

  async function googleLogin(request, url) {
    if (url.pathname === '/auth/google') {
      const { url: location, flow } = google.start();
      return { location, cookies: [writeCookie(FLOW_COOKIE, flow, 600)] };
    }
    const forgetFlow = writeCookie(FLOW_COOKIE, '', 0);
    try {
      const profile = await google.finish({
        code: url.searchParams.get('code'),
        state: url.searchParams.get('state'),
        flow: readCookie(request, FLOW_COOKIE),
      });
      if (profile) {
        // Quem já usava o login central pode ainda não ter o e-mail guardado aqui.
        await sharedUser(request).catch(() => null);
        const token = store.signIn({ ...profile, name: text(profile.name, 60) });
        return { location: '/', cookies: [forgetFlow, writeCookie(OWN_COOKIE, token, SESSION_DAYS * 86400)] };
      }
    } catch (error) {
      console.error('Falha no login com Google:', error.message);
    }
    return { location: '/?entrada=falhou', cookies: [forgetFlow] };
  }

  function requireCounselor(request) {
    const token = request.headers.authorization?.match(/^Bearer ([\w-]{32})$/)?.[1];
    const counselor = token && store.counselorByToken(token);
    if (!counselor) throw new HttpError(401, 'Este convite não vale mais. Peça um link novo a quem convidou você.');
    return counselor;
  }

  async function counselorApi(request, path) {
    const counselor = requireCounselor(request);
    const suitors = store.list(counselor.userId).filter((suitor) => suitor.status !== 'fora');
    if (path === '/api/advice' && request.method === 'GET') {
      const visible = new Set(suitors.map((suitor) => suitor.id));
      return {
        owner: counselor.owner,
        counselor: counselor.name,
        suitors: suitors.map(({ met, ...shared }) => shared),
        advices: store.advicesBy(counselor.id).filter((advice) => visible.has(advice.suitorId)),
      };
    }
    const suitorId = path.match(/^\/api\/advice\/([^/]+)$/)?.[1];
    if (suitorId && request.method === 'PUT') {
      const body = await readJson(request);
      if (!['bem', 'mal'].includes(body?.stance)) throw new HttpError(400, 'Escolha bem-me-quer ou mal-me-quer.');
      if (!suitors.some((suitor) => suitor.id === suitorId)) throw new HttpError(404, 'Esse pretendente saiu do jardim.');
      store.saveAdvice(counselor, suitorId, body.stance, text(body.text, MAX_ADVICE));
      return { ok: true };
    }
    throw new HttpError(404, 'Não encontrado.');
  }

  async function api(request, path, setCookies) {
    const { method } = request;
    if (method === 'GET' && path === '/api/config') return { own: ownLogin, google: Boolean(google), code: Boolean(sendCode), loginUrl };
    if (method !== 'GET' && request.headers.origin !== publicUrl) throw new HttpError(403, 'Origem não permitida.');
    if (/^\/api\/advice(\/|$)/.test(path)) return counselorApi(request, path);
    if (sendCode && path === '/api/code' && method === 'POST') return sendLoginCode(request, setCookies);
    if (sendCode && path === '/api/code/check' && method === 'POST') return enterWithCode(request, setCookies);
    if (ownLogin && path === '/api/logout' && method === 'POST') {
      const token = readCookie(request, OWN_COOKIE);
      if (token) store.signOut(token);
      return { ok: true };
    }
    const { id: user, name: owner } = await requireUser(request);
    if (ownLogin && path === '/api/me' && method === 'PUT') {
      const name = text((await readJson(request))?.name, 60);
      if (!name) throw new HttpError(400, 'Diga como quer ser chamada ou chamado.');
      store.renameUser(user, name);
      return { ok: true };
    }
    if (ownLogin && path === '/api/account' && method === 'DELETE') {
      store.removeAccount(user);
      return { ok: true };
    }

    if (path === '/api/suitors' && method === 'GET') {
      return { name: owner, suitors: store.list(user), counselors: store.counselors(user), advices: store.advices(user) };
    }
    if (path === '/api/counselors' && method === 'POST') {
      const name = text((await readJson(request))?.name, 40);
      if (!name) throw new HttpError(400, 'Dê um nome ao conselheiro.');
      return store.addCounselor(user, owner || 'Alguém', name);
    }
    const counselorId = path.match(/^\/api\/counselors\/([^/]+)$/)?.[1];
    if (counselorId && method === 'DELETE') {
      store.removeCounselor(user, counselorId);
      return { ok: true };
    }
    if (path === '/api/suitors' && method === 'POST') {
      const body = await readJson(request);
      const suitors = Array.isArray(body) ? body.map(clean) : [];
      if (!suitors.length || suitors.includes(null)) throw new HttpError(400, 'Há pretendente sem nome.');
      store.save(user, suitors);
      return { suitors };
    }
    const id = path.match(/^\/api\/suitors\/([^/]+)$/)?.[1];
    if (id && ID.test(id) && method === 'PUT') {
      const body = await readJson(request);
      const suitor = clean(body && typeof body === 'object' ? { ...body, id } : null);
      if (!suitor) throw new HttpError(400, 'Dê um nome ou apelido para salvar.');
      store.save(user, [suitor]);
      return { suitor };
    }
    if (id && ID.test(id) && method === 'DELETE') {
      store.remove(user, id);
      return { ok: true };
    }
    throw new HttpError(404, 'Não encontrado.');
  }

  const server = createServer(async (request, response) => {
    const send = (status, type, body, cache) => {
      response.writeHead(status, { ...securityHeaders, 'content-type': type, 'cache-control': cache });
      response.end(request.method === 'HEAD' ? undefined : body);
    };
    const json = (status, body) => send(status, 'application/json; charset=utf-8', JSON.stringify(body), 'no-store');
    try {
      const path = request.url.split('?')[0];
      if (path === '/health') {
        store.ping();
        return json(200, { status: 'ok' });
      }
      if (path.startsWith('/api/') || path.startsWith('/auth/')) {
        if (!allowed(clientAddress(request))) throw new HttpError(429, 'Muitos pedidos seguidos. Espere um minuto e tente de novo.');
      }
      if (google && request.method === 'GET' && ['/auth/google', '/auth/google/callback'].includes(path)) {
        const { location, cookies: setCookies } = await googleLogin(request, new URL(request.url, publicUrl));
        response.writeHead(302, { ...securityHeaders, location, 'set-cookie': setCookies, 'cache-control': 'no-store' });
        return response.end();
      }
      if (path.startsWith('/api/')) {
        const setCookies = [];
        const body = await api(request, path, setCookies);
        if (setCookies.length) response.setHeader('set-cookie', setCookies);
        return json(200, body);
      }
      const file = files[path];
      if (!file || !['GET', 'HEAD'].includes(request.method)) throw new HttpError(404, 'Não encontrado.');
      send(200, file.type, file.body, path.startsWith('/fonts/') ? 'public, max-age=604800' : 'no-cache');
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      json(error instanceof HttpError ? error.status : 500, {
        error: error instanceof HttpError ? error.message : 'Algo deu errado no jardim. Tente de novo.',
      });
    }
  });
  server.on('close', () => store.close());
  return server;
}
