import { createApp } from './app.js';
import { createMailer } from './mailer.js';

const { DB_PATH = 'data/bem-me-quer.db', PUBLIC_URL, LOGIN_URL, PORT = '3000', GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
const { SMTP_HOST, SMTP_PORT = '587', SMTP_USER, SMTP_PASS, MAIL_FROM, MAIL_REPLY_TO } = process.env;
if (!PUBLIC_URL || !LOGIN_URL) {
  console.error('Defina PUBLIC_URL e LOGIN_URL.');
  process.exit(1);
}

if (Boolean(GOOGLE_CLIENT_ID) !== Boolean(GOOGLE_CLIENT_SECRET)) {
  console.error('Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET juntas, ou nenhuma.');
  process.exit(1);
}

const server = createApp({
  dbPath: DB_PATH,
  publicUrl: new URL(PUBLIC_URL).origin,
  loginUrl: new URL(LOGIN_URL).origin,
  sendCode:
    SMTP_HOST && SMTP_USER && SMTP_PASS
      ? createMailer({ host: SMTP_HOST, port: Number(SMTP_PORT), user: SMTP_USER, pass: SMTP_PASS, from: MAIL_FROM, replyTo: MAIL_REPLY_TO })
      : null,
  google: GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET ? { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET } : null,
});
server.listen(Number(PORT), '0.0.0.0', () => console.log(`Bem-me-quer na porta ${PORT}`));
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
  });
}
