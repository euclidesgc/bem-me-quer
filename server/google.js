import { createHash, randomBytes } from 'node:crypto';

const GOOGLE = {
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
};
const random = () => randomBytes(32).toString('base64url');

export function createGoogle({ clientId, clientSecret, redirectUri, endpoints = GOOGLE }) {
  return {
    start() {
      const state = random();
      const nonce = random();
      const verifier = random();
      const url = new URL(endpoints.authorizeUrl);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        nonce,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        prompt: 'select_account',
      }).toString();
      return { url: url.toString(), flow: [state, nonce, verifier].join('.') };
    },

    async finish({ code, state, flow }) {
      const [expectedState, nonce, verifier] = (flow ?? '').split('.');
      if (!code || !verifier || state !== expectedState) return null;
      const response = await fetch(endpoints.tokenUrl, {
        method: 'POST',
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          code_verifier: verifier,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`Google respondeu ${response.status}`);
      const { id_token: idToken } = await response.json();
      // O token veio direto do Google por TLS, então a assinatura é dispensável (OpenID Connect Core, 3.1.3.7).
      const claims = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'));
      const valid =
        endpoints.issuers.includes(claims.iss) &&
        claims.aud === clientId &&
        claims.exp * 1000 > Date.now() &&
        claims.nonce === nonce &&
        typeof claims.sub === 'string' &&
        typeof claims.email === 'string' &&
        claims.email_verified === true;
      return valid ? { sub: claims.sub, email: claims.email.toLowerCase(), name: claims.name ?? '' } : null;
    },
  };
}
