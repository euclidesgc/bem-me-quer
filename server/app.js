import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { clean } from '../site/model.js';

const MAX_BODY = 1024 * 1024;
const MAX_SUITORS = 200;
const MAX_COUNSELORS = 30;
const MAX_ADVICE = 280;
const SESSION_COOKIE = /^(__Secure-)?better-auth\.session_token=/;
const ID = /^[\w-]{1,40}$/;

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/view.js': ['view.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/conselho': ['conselho.html', 'text/html; charset=utf-8'],
  '/conselho.js': ['conselho.js', 'text/javascript; charset=utf-8'],
  '/model.js': ['model.js', 'text/javascript; charset=utf-8'],
  '/fonts/bagel.woff2': ['fonts/bagel.woff2', 'font/woff2'],
  '/fonts/figtree.woff2': ['fonts/figtree.woff2', 'font/woff2'],
};

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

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
    SELECT a.suitor_id AS suitorId, a.counselor_id AS counselorId, c.name, a.stance, a.text
    FROM advices a JOIN counselors c ON c.id = a.counselor_id
    WHERE a.user_id = ? ORDER BY a.updated_at
  `);
  const advicesBy = db.prepare('SELECT suitor_id AS suitorId, stance, text FROM advices WHERE counselor_id = ?');
  const upsertAdvice = db.prepare(`
    INSERT INTO advices (counselor_id, user_id, suitor_id, stance, text) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (counselor_id, suitor_id) DO UPDATE
    SET stance = excluded.stance, text = excluded.text, updated_at = CURRENT_TIMESTAMP
  `);
  return {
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
    save(user, suitors) {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const suitor of suitors) upsert.run(user, suitor.id, JSON.stringify(suitor));
        if (count.get(user).n > MAX_SUITORS) {
          throw new HttpError(409, `O jardim comporta até ${MAX_SUITORS} pretendentes.`);
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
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

export function createApp({ dbPath, publicUrl, loginUrl }) {
  const store = openStore(dbPath);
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

  async function requireUser(request) {
    const cookie = (request.headers.cookie ?? '').split(/;\s*/).filter((part) => SESSION_COOKIE.test(part)).join('; ');
    if (!cookie) throw new HttpError(401, 'Entre para continuar.');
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
    if (typeof session?.user?.id !== 'string' || !session.user.id) throw new HttpError(401, 'Entre para continuar.');
    return { id: session.user.id, name: text(session.user.name, 60).split(/\s+/)[0] || 'Alguém' };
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

  async function api(request, path) {
    const { method } = request;
    if (method === 'GET' && path === '/api/config') return { loginUrl };
    if (method !== 'GET' && request.headers.origin !== publicUrl) throw new HttpError(403, 'Origem não permitida.');
    if (/^\/api\/advice(\/|$)/.test(path)) return counselorApi(request, path);
    const { id: user, name: owner } = await requireUser(request);

    if (path === '/api/suitors' && method === 'GET') {
      return { suitors: store.list(user), counselors: store.counselors(user), advices: store.advices(user) };
    }
    if (path === '/api/counselors' && method === 'POST') {
      const name = text((await readJson(request))?.name, 40);
      if (!name) throw new HttpError(400, 'Dê um nome ao conselheiro.');
      return store.addCounselor(user, owner, name);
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
      if (path.startsWith('/api/')) return json(200, await api(request, path));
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
