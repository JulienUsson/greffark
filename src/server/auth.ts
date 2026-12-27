import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import * as client from 'openid-client';
import { HttpError } from './registrations';

export type OidcSettings = {
  issuer: string;
  clientId: string;
  clientSecret: string;
  allowedEmails: string[];
};

export type AuthConfig = {
  sessionSecret: string;
  publicUrl: string;
  adminPassword?: string;
  oidc?: OidcSettings;
};

const ADMIN_COOKIE = 'greffark_admin';
const OIDC_COOKIE = 'greffark_oidc';
const PASSWORD_USER = 'mot de passe';
const SESSION_SECONDS = 60 * 60 * 12;
const PUBLIC_PATHS = ['/api/admin/session', '/api/admin/login', '/api/admin/logout', '/api/admin/oidc/login', '/api/admin/oidc/callback'];

function sameSecret(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export function adminAuth(config: AuthConfig): { routes: Hono; requireAdmin: MiddlewareHandler } {
  const routes = new Hono();
  const base = config.publicUrl.replace(/\/$/, '');
  const redirectUri = `${base}/api/admin/oidc/callback`;
  const secure = base.startsWith('https://');
  const allowed = new Set((config.oidc?.allowedEmails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean));
  let discovered: Promise<client.Configuration> | undefined;

  const oidcConfig = () => {
    const oidc = config.oidc!;
    discovered ??= client
      .discovery(new URL(oidc.issuer), oidc.clientId, undefined, client.ClientSecretPost(oidc.clientSecret), {
        execute: oidc.issuer.startsWith('http://') ? [client.allowInsecureRequests] : [],
      })
      .catch((err) => {
        discovered = undefined;
        throw err;
      });
    return discovered;
  };

  const startSession = (c: Context, user: string) =>
    setSignedCookie(c, ADMIN_COOKIE, JSON.stringify({ user, iat: Math.floor(Date.now() / 1000) }), config.sessionSecret, {
      httpOnly: true,
      sameSite: 'Lax',
      secure,
      path: '/',
      maxAge: SESSION_SECONDS,
    });

  const currentUser = async (c: Context): Promise<string | undefined> => {
    const raw = await getSignedCookie(c, config.sessionSecret, ADMIN_COOKIE);
    if (!raw) return undefined;
    let session: { user?: unknown; iat?: unknown };
    try {
      session = JSON.parse(raw);
    } catch {
      return undefined;
    }
    const { user, iat } = session;
    if (typeof user !== 'string' || typeof iat !== 'number' || Date.now() / 1000 - iat > SESSION_SECONDS) return undefined;
    if (config.oidc) return allowed.has(user) ? user : undefined;
    return user === PASSWORD_USER ? user : undefined;
  };

  routes.get('/api/admin/session', async (c) => c.json({ mode: config.oidc ? 'oidc' : 'password', user: (await currentUser(c)) ?? null }));

  routes.post('/api/admin/login', async (c) => {
    if (config.oidc || !config.adminPassword) throw new HttpError(404, 'Connexion par mot de passe désactivée');
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.password !== 'string' || !sameSecret(body.password, config.adminPassword)) {
      await new Promise((r) => setTimeout(r, 500));
      throw new HttpError(401, 'Mot de passe incorrect');
    }
    await startSession(c, PASSWORD_USER);
    return c.json({ ok: true });
  });

  routes.post('/api/admin/logout', (c) => {
    deleteCookie(c, ADMIN_COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  routes.get('/api/admin/oidc/login', async (c) => {
    if (!config.oidc) throw new HttpError(404, 'Connexion Microsoft non configurée');
    const configuration = await oidcConfig();
    const verifier = client.randomPKCECodeVerifier();
    const state = client.randomState();
    const nonce = client.randomNonce();
    await setSignedCookie(c, OIDC_COOKIE, JSON.stringify({ verifier, state, nonce }), config.sessionSecret, {
      httpOnly: true,
      sameSite: 'Lax',
      secure,
      path: '/api/admin/oidc',
      maxAge: 600,
    });
    const url = client.buildAuthorizationUrl(configuration, {
      redirect_uri: redirectUri,
      scope: 'openid email profile',
      code_challenge: await client.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      state,
      nonce,
      prompt: 'select_account',
    });
    return c.redirect(url.href);
  });

  routes.get('/api/admin/oidc/callback', async (c) => {
    if (!config.oidc) throw new HttpError(404, 'Connexion Microsoft non configurée');
    const raw = await getSignedCookie(c, config.sessionSecret, OIDC_COOKIE);
    deleteCookie(c, OIDC_COOKIE, { path: '/api/admin/oidc' });
    if (!raw) return c.redirect('/admin?erreur=session');
    const { verifier, state, nonce } = JSON.parse(raw) as { verifier: string; state: string; nonce: string };
    const query = new URL(c.req.url).search;
    try {
      const tokens = await client.authorizationCodeGrant(await oidcConfig(), new URL(`${redirectUri}${query}`), {
        pkceCodeVerifier: verifier,
        expectedState: state,
        expectedNonce: nonce,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      const email = String(claims?.email ?? claims?.preferred_username ?? '').toLowerCase();
      if (!allowed.has(email)) return c.redirect(`/admin?erreur=acces&compte=${encodeURIComponent(email)}`);
      await startSession(c, email);
      return c.redirect('/admin');
    } catch (err) {
      console.error('Échec de la connexion OIDC', err);
      return c.redirect('/admin?erreur=oidc');
    }
  });

  const requireAdmin: MiddlewareHandler = async (c, next) => {
    if (!PUBLIC_PATHS.includes(c.req.path) && !(await currentUser(c))) throw new HttpError(401, 'Connexion requise');
    await next();
  };

  return { routes, requireAdmin };
}
