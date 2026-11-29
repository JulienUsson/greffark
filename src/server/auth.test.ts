import { OAuth2Server } from 'oauth2-mock-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminAuth } from './auth';
import { Hono } from 'hono';
import { HttpError } from './registrations';

let server: OAuth2Server;
let issuer: string;
let email = 'presidente@monclub.fr';

const makeApp = () => {
  const auth = adminAuth({
    sessionSecret: 'test-secret',
    publicUrl: 'https://inscriptions.example.org',
    oidc: { issuer, clientId: 'greffark', clientSecret: 'secret', allowedEmails: ['Presidente@monclub.fr', ' tresorier@monclub.fr'] },
  });
  const app = new Hono();
  app.onError((err, c) => (err instanceof HttpError ? c.json({ error: err.message }, err.status) : c.json({ error: String(err) }, 500)));
  app.use('/api/admin/*', auth.requireAdmin);
  app.route('/', auth.routes);
  app.get('/api/admin/overview', (c) => c.json({ ok: true }));
  return app;
};

const cookieFrom = (res: Response, name: string) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0]!)
    .find((c) => c.startsWith(`${name}=`) && c !== `${name}=`);

const signIn = async (app: Hono) => {
  const start = await app.request('/api/admin/oidc/login');
  expect(start.status).toBe(302);
  const authorize = new URL(start.headers.get('location')!);
  expect(authorize.searchParams.get('redirect_uri')).toBe('https://inscriptions.example.org/api/admin/oidc/callback');
  expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
  const provider = await fetch(authorize, { redirect: 'manual' });
  const callback = new URL(provider.headers.get('location')!);
  return app.request(`${callback.pathname}${callback.search}`, { headers: { Cookie: cookieFrom(start, 'greffark_oidc')! } });
};

beforeAll(async () => {
  server = new OAuth2Server();
  await server.issuer.keys.generate('RS256');
  await server.start(0, '127.0.0.1');
  issuer = server.issuer.url!;
  server.service.on('beforeTokenSigning', (token) => {
    token.payload.email = email;
  });
});

afterAll(async () => {
  await server.stop();
});

describe('connexion Entra ID', () => {
  it('annonce le mode OIDC et désactive le mot de passe', async () => {
    const app = makeApp();
    expect(await (await app.request('/api/admin/session')).json()).toEqual({ mode: 'oidc', user: null });
    expect((await app.request('/api/admin/login', { method: 'POST', body: '{"password":"x"}' })).status).toBe(404);
    expect((await app.request('/api/admin/overview')).status).toBe(401);
  });

  it('connecte un email autorisé, sans tenir compte de la casse', async () => {
    email = 'presidente@monclub.fr';
    const app = makeApp();
    const res = await signIn(app);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/admin');
    const session = cookieFrom(res, 'greffark_admin')!;
    expect((await app.request('/api/admin/overview', { headers: { Cookie: session } })).status).toBe(200);
    expect(await (await app.request('/api/admin/session', { headers: { Cookie: session } })).json()).toEqual({
      mode: 'oidc',
      user: 'presidente@monclub.fr',
    });
  });

  it('refuse un compte qui n’est pas dans la liste', async () => {
    email = 'inconnu@monclub.fr';
    const app = makeApp();
    const res = await signIn(app);
    expect(res.headers.get('location')).toBe('/admin?erreur=acces&compte=inconnu%40monclub.fr');
    expect(cookieFrom(res, 'greffark_admin')).toBeUndefined();
  });

  it('refuse un retour sans le cookie de la connexion en cours', async () => {
    const app = makeApp();
    const res = await app.request('/api/admin/oidc/callback?code=abc&state=xyz');
    expect(res.headers.get('location')).toBe('/admin?erreur=session');
  });
});
