import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { clean } from '../site/model.js';

const MAX_BODY = 1024 * 1024;
const MAX_SUITORS = 200;
const SESSION_COOKIE = /^(__Secure-)?better-auth\.session_token=/;
const ID = /^[\w-]{1,40}$/;

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/model.js': ['model.js', 'text/javascript; charset=utf-8'],
  '/fonts/bagel.woff2': ['fonts/bagel.woff2', 'font/woff2'],
  '/fonts/figtree.woff2': ['fonts/figtree.woff2', 'font/woff2'],
};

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
  `);
  const select = db.prepare('SELECT data FROM suitors WHERE user_id = ? ORDER BY rowid');
  const count = db.prepare('SELECT count(*) AS n FROM suitors WHERE user_id = ?');
  const remove = db.prepare('DELETE FROM suitors WHERE user_id = ? AND id = ?');
  const upsert = db.prepare(`
    INSERT INTO suitors (user_id, id, data) VALUES (?, ?, ?)
    ON CONFLICT (user_id, id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP
  `);
  return {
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
    return session.user.id;
  }

  async function api(request, path) {
    const { method } = request;
    if (method === 'GET' && path === '/api/config') return { loginUrl };
    if (method !== 'GET' && request.headers.origin !== publicUrl) throw new HttpError(403, 'Origem não permitida.');
    const user = await requireUser(request);

    if (path === '/api/suitors' && method === 'GET') return { suitors: store.list(user) };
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
