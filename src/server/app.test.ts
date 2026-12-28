import { runOfferExpiry } from './waitlist';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { deflateSync, inflateSync } from 'node:zlib';
import { phpUnserialize } from './php';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { schema, seed, type Db } from './db';
import { MemoryBackupStore } from './backups';
import { MemoryMailer } from './mailer';
import { sendDigests, sendReminders } from './notifications';

let db: Db;
let mailer: MemoryMailer;
let app: ReturnType<typeof createApp>;
let departIds: number[];
let competitionId: number;
const SLUG = 'concours-salle-18-m';
const C = `/api/competitions/${SLUG}`;
const A = () => `/api/admin/competitions/${competitionId}`;

const config = { adminPassword: 'secret', sessionSecret: 'test-secret', publicUrl: 'https://inscriptions.example.org' };

let licenceCounter = 0;
const registration = (overrides: Record<string, unknown> = {}) => ({
  licence: `${String(100000 + licenceCounter++)}A`,
  lastName: 'Dupont',
  firstName: 'Jean',
  sex: 'H',
  club: 'Archers de Test',
  weapon: 'CL',
  ageCategory: 'S1',
  trispot: false,
  email: 'jean@example.org',
  phone: '',
  departIds: [departIds[0]],
  consent: true,
  ...overrides,
});

const json = (method: string, body?: unknown, cookie?: string) => ({
  method,
  headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

const publicBody = (overrides: Record<string, unknown> = {}) => {
  const { email, phone, consent, website, ...archer } = registration(overrides) as Record<string, unknown>;
  return { archers: [archer], email, phone, consent, website };
};

const register = async (overrides: Record<string, unknown> = {}) => {
  const res = await app.request(`${C}/registrations`, json('POST', publicBody(overrides)));
  if (res.status !== 201) return res;
  return new Response(JSON.stringify((await res.json()).registrations[0]), { status: 201 });
};

const adminCookie = async () => {
  const res = await app.request('/api/admin/login', json('POST', { password: 'secret' }));
  expect(res.status).toBe(200);
  return res.headers.get('set-cookie')!.split(';')[0]!;
};

let backups: MemoryBackupStore;

beforeEach(async () => {
  const pg = new PGlite();
  db = drizzle(pg, { schema }) as unknown as Db;
  await migrate(drizzle(pg), { migrationsFolder: 'drizzle' });
  await seed(db);
  await db.update(schema.competitions).set({ registrationOpen: true });
  competitionId = (await db.select().from(schema.competitions))[0]!.id;
  departIds = (await db.select().from(schema.departs)).sort((a, b) => a.position - b.position).map((d) => d.id);
  mailer = new MemoryMailer();
  backups = new MemoryBackupStore();
  app = createApp({ db, mailer, config, backups });
});

describe('inscriptions', () => {
  it('refuse quand les inscriptions sont fermées', async () => {
    await db.update(schema.competitions).set({ registrationOpen: false });
    expect((await register()).status).toBe(403);
  });

  it('inscrit un archer sur plusieurs départs et envoie un email avec le montant', async () => {
    const res = await register({ departIds: [departIds[0], departIds[2]], ageCategory: 'U21' });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.archer.entries.map((e: { status: string }) => e.status)).toEqual(['confirmed', 'confirmed']);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]!.text).toContain('14 €');
    expect(mailer.sent[0]!.text).toContain(`https://inscriptions.example.org/inscription/${body.token}`);
    expect(mailer.sent[0]!.html).toContain(`href="https://inscriptions.example.org/inscription/${body.token}"`);
    expect(mailer.sent[0]!.html).toContain('14 €');
  });

  it('refuse une catégorie qui n’existe pas pour l’arme', async () => {
    expect((await register({ weapon: 'CO', ageCategory: 'U11' })).status).toBe(400);
  });

  it('refuse une licence déjà inscrite', async () => {
    await register({ licence: '999999Z' });
    expect((await register({ licence: '999 999z' })).status).toBe(409);
  });

  it('met en liste d’attente quand le blason ne rentre plus, puis promeut à l’annulation', async () => {
    await db.update(schema.competitions).set({ waitlistConfirmHours: 0 });
    await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
    const tokens: string[] = [];
    for (let i = 0; i < 4; i++) tokens.push((await (await register({ club: `Club ${i}` })).json()).token);
    const fifth = await (await register({ lastName: 'Attente', email: 'attente@example.org' })).json();
    expect(fifth.archer.entries[0].status).toBe('waiting');
    const child = await (await register({ ageCategory: 'U11', email: 'enfant@example.org' })).json();
    expect(child.archer.entries[0].status).toBe('waiting');

    const pub = await (await app.request(C)).json();
    expect(pub.departs[0].remaining['40']).toBe(0);
    expect(pub.departs[0].waiting).toBe(2);

    mailer.sent = [];
    const cancel = await app.request(`/api/registrations/${tokens[0]}/departs/${departIds[0]}`, { method: 'DELETE' });
    expect(cancel.status).toBe(200);
    const after = await (await app.request(`/api/registrations/${fifth.token}`)).json();
    expect(after.entries[0].status).toBe('confirmed');
    const stillWaiting = await (await app.request(`/api/registrations/${child.token}`)).json();
    expect(stillWaiting.entries[0].status).toBe('waiting');
    expect(mailer.sent.map((m) => m.to)).toEqual(['jean@example.org', 'attente@example.org']);
    expect(mailer.sent[0]!.subject).toContain('Inscription annulée');
    expect(mailer.sent[0]!.text).toContain('est bien prise en compte');
  });

  it('propose la place libérée au premier de la liste d’attente, qui la confirme ou la refuse', async () => {
    await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
    const tokens: string[] = [];
    for (let i = 0; i < 4; i++) tokens.push((await (await register({ club: `Club ${i}` })).json()).token);
    const first = await (await register({ lastName: 'Premier', email: 'premier@example.org' })).json();
    const second = await (await register({ lastName: 'Second', email: 'second@example.org' })).json();

    mailer.sent = [];
    await app.request(`/api/registrations/${tokens[0]}/departs/${departIds[0]}`, { method: 'DELETE' });
    const offered = await (await app.request(`/api/registrations/${first.token}`)).json();
    expect(offered.entries[0].status).toBe('offered');
    const expires = new Date(offered.entries[0].offerExpiresAt).getTime();
    expect(Math.abs(expires - (Date.now() + 48 * 3_600_000))).toBeLessThan(60_000);
    const offerMail = mailer.sent.find((m) => m.to === 'premier@example.org')!;
    expect(offerMail.subject).toContain('Place disponible à confirmer');
    expect(offerMail.text).toContain(`/inscription/${first.token}`);

    const pub = await (await app.request(C)).json();
    expect(pub.departs[0].remaining['40']).toBe(0);
    expect(pub.departs[0].confirmed).toBe(3);
    expect(pub.departs[0].waiting).toBe(1);
    expect((await register({ lastName: 'Tard' })).status).toBe(201);
    const plan = await (await app.request(`/api/admin/plan/${departIds[0]}`, { headers: { cookie: await adminCookie() } })).json();
    expect(JSON.stringify(plan)).not.toContain('PREMIER');

    expect((await app.request(`/api/registrations/${second.token}/departs/${departIds[0]}/accept`, { method: 'POST' })).status).toBe(409);
    mailer.sent = [];
    const accepted = await app.request(`/api/registrations/${first.token}/departs/${departIds[0]}/accept`, { method: 'POST' });
    expect(accepted.status).toBe(200);
    expect((await accepted.json()).entries[0]).toMatchObject({ status: 'confirmed', offerExpiresAt: null });
    expect(mailer.sent.map((m) => m.to)).toEqual(['premier@example.org']);
    expect(mailer.sent[0]!.subject).toContain('Inscription');
    expect((await app.request(`/api/registrations/${first.token}/departs/${departIds[0]}/accept`, { method: 'POST' })).status).toBe(200);
    expect(mailer.sent).toHaveLength(1);

    await app.request(`/api/registrations/${tokens[1]}/departs/${departIds[0]}`, { method: 'DELETE' });
    expect((await (await app.request(`/api/registrations/${second.token}`)).json()).entries[0].status).toBe('offered');
    mailer.sent = [];
    await app.request(`/api/registrations/${second.token}/departs/${departIds[0]}`, { method: 'DELETE' });
    const tard = await db.select().from(schema.archers).where(eq(schema.archers.lastName, 'Tard'));
    const [tardEntry] = await db.select().from(schema.entries).where(eq(schema.entries.archerId, tard[0]!.id));
    expect(tardEntry!.status).toBe('offered');
  });

  it('passe la place au suivant quand le délai de confirmation est dépassé', async () => {
    await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
    const tokens: string[] = [];
    for (let i = 0; i < 4; i++) tokens.push((await (await register({ club: `Club ${i}` })).json()).token);
    const first = await (await register({ lastName: 'Premier', email: 'premier@example.org' })).json();
    const second = await (await register({ lastName: 'Second', email: 'second@example.org' })).json();
    await app.request(`/api/registrations/${tokens[0]}/departs/${departIds[0]}`, { method: 'DELETE' });

    mailer.sent = [];
    const send = async (mails: { to: string }[]) => void mailer.sent.push(...(mails as typeof mailer.sent));
    expect(await runOfferExpiry(db, send, 'https://greffark.test', new Date(Date.now() + 47 * 3_600_000))).toBe(0);
    expect(await runOfferExpiry(db, send, 'https://greffark.test', new Date(Date.now() + 49 * 3_600_000))).toBe(1);
    expect((await (await app.request(`/api/registrations/${first.token}`)).json()).entries[0].status).toBe('cancelled');
    expect((await (await app.request(`/api/registrations/${second.token}`)).json()).entries[0].status).toBe('offered');
    expect(mailer.sent.map((m) => [m.to, m.subject.split(' — ')[0]])).toEqual([
      ['premier@example.org', 'Place non confirmée'],
      ['second@example.org', 'Place disponible à confirmer'],
    ]);
    expect((await app.request(`/api/registrations/${first.token}/departs/${departIds[0]}/accept`, { method: 'POST' })).status).toBe(409);
  });

  it('inscrit directement le suivant si le délai dépasse le début du concours', async () => {
    const soon = new Date(Date.now() + 24 * 3_600_000).toISOString().slice(0, 10);
    await db.update(schema.competitions).set({ startDate: soon, reviewDays: null });
    await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
    const tokens: string[] = [];
    for (let i = 0; i < 4; i++) tokens.push((await (await register({ club: `Club ${i}` })).json()).token);
    const first = await (await register({ lastName: 'Premier', email: 'premier@example.org' })).json();
    mailer.sent = [];
    await app.request(`/api/registrations/${tokens[0]}/departs/${departIds[0]}`, { method: 'DELETE' });
    expect((await (await app.request(`/api/registrations/${first.token}`)).json()).entries[0].status).toBe('confirmed');
    expect(mailer.sent.find((m) => m.to === 'premier@example.org')!.subject).toContain('Place libérée');
  });

  describe('validation manuelle près du concours', () => {
    const tomorrow = () => new Date(Date.now() + 24 * 3_600_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
    const statusOf = async (token: string, i = 0) => (await (await app.request(`/api/registrations/${token}`)).json()).entries[i].status;
    const review = (cookie: string, entryId: string, accept: boolean) =>
      app.request(`/api/admin/entries/${entryId}/review`, json('POST', { accept }, cookie));
    const entryIdOf = async (lastName: string) =>
      (await db.select({ id: schema.entries.id }).from(schema.entries).innerJoin(schema.archers, eq(schema.entries.archerId, schema.archers.id)).where(eq(schema.archers.lastName, lastName)))[0]!.id;

    it('garde la place mais met à valider les inscriptions arrivées à partir de la veille', async () => {
      await db.update(schema.competitions).set({ startDate: '2099-06-01' });
      const early = await (await register({ lastName: 'Tot' })).json();
      expect(early.archer.entries[0].status).toBe('confirmed');
      expect((await (await app.request(C)).json()).settings.review).toBe(false);

      await db.update(schema.competitions).set({ startDate: tomorrow(), contactEmail: 'orga@example.org', notifyMode: 'off' });
      expect((await (await app.request(C)).json()).settings.review).toBe(true);
      mailer.sent = [];
      const late = await (await register({ lastName: 'Tard', email: 'tard@example.org' })).json();
      expect(late.archer.entries[0].status).toBe('pending');
      expect(mailer.sent.find((m) => m.to === 'tard@example.org')!.text).toContain("à valider par l'organisateur");
      expect(mailer.sent.find((m) => m.to === 'orga@example.org')!.subject).toContain('à valider');
      expect((await app.request(`/api/registrations/${early.token}/departs/${departIds[1]}`, { method: 'POST' })).status).toBe(200);
      expect(await statusOf(early.token, 1)).toBe('pending');

      const cookie = await adminCookie();
      const list = await (await app.request('/api/admin/competitions', { headers: { Cookie: cookie } })).json();
      expect(list[0].pending).toBe(2);
      const greffe = await (await app.request(`${A()}/greffe`, { headers: { Cookie: cookie } })).json();
      const pendingEntry = greffe.entries.find((e: { status: string }) => e.status === 'pending');
      await app.request(`${A()}/greffe/sync`, json('POST', { ops: [{ entryId: pendingEntry.id, kind: 'present', value: true, at: new Date().toISOString() }] }, cookie));
      expect((await db.select().from(schema.entries).where(eq(schema.entries.id, pendingEntry.id)))[0]!.presentAt).toBeNull();

      mailer.sent = [];
      expect((await review(cookie, await entryIdOf('Tard'), true)).status).toBe(200);
      expect(await statusOf(late.token)).toBe('confirmed');
      expect(mailer.sent.map((m) => [m.to, m.subject.split(' — ')[0]])).toEqual([['tard@example.org', 'Inscription validée']]);
      expect((await review(cookie, await entryIdOf('Tard'), true)).status).toBe(409);
      expect((await app.request(`/api/admin/entries/${await entryIdOf('Tard')}/review`, json('POST', { accept: true }))).status).toBe(401);

      const added = await app.request(`${A()}/registrations`, json('POST', { ...registration({ licence: '888001A', lastName: 'Admin' }), departIds: [departIds[0]], sendEmail: false }, cookie));
      expect((await added.json()).archer.entries[0].status).toBe('confirmed');
    });

    it('au refus, prévient l’archer et passe la place au suivant de la liste d’attente, lui aussi à valider', async () => {
      await db.update(schema.competitions).set({ startDate: tomorrow() });
      await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
      for (let i = 0; i < 3; i++) await register({ club: `Club ${i}` });
      const fourth = await (await register({ lastName: 'Quatre', club: 'Club 3', email: 'quatre@example.org' })).json();
      const next = await (await register({ lastName: 'Suivant', club: 'Club 4', email: 'suivant@example.org' })).json();
      expect(fourth.archer.entries[0].status).toBe('pending');
      expect(next.archer.entries[0].status).toBe('waiting');
      const cookie = await adminCookie();
      mailer.sent = [];
      const res = await review(cookie, await entryIdOf('Quatre'), false);
      expect(await res.json()).toEqual({ status: 'cancelled', promoted: 1 });
      expect(await statusOf(fourth.token)).toBe('cancelled');
      expect(await statusOf(next.token)).toBe('pending');
      expect(mailer.sent.map((m) => [m.to, m.subject.split(' — ')[0]])).toEqual([
        ['quatre@example.org', 'Inscription non validée'],
        ['suivant@example.org', 'Place libérée, à valider'],
      ]);
    });
  });

  it('permet d’ajouter un départ depuis le lien personnel', async () => {
    const { token } = await (await register()).json();
    const res = await app.request(`/api/registrations/${token}/departs/${departIds[1]}`, { method: 'POST' });
    const body = await res.json();
    expect(body.entries.map((e: { departId: number }) => e.departId)).toEqual([departIds[0], departIds[1]]);
  });

  it('renvoie le lien sans révéler si la licence existe', async () => {
    await register({ licence: '123456A', email: 'moi@example.org' });
    const known = await app.request(`${C}/registrations/resend`, json('POST', { licence: '123456A' }));
    const unknown = await app.request(`${C}/registrations/resend`, json('POST', { licence: '000000X' }));
    expect(await known.json()).toEqual(await unknown.json());
    expect(mailer.sent.at(-1)!.to).toBe('moi@example.org');
  });
});

describe('mandat', () => {
  it('ferme les inscriptions après la date limite', async () => {
    await db.update(schema.competitions).set({ registrationDeadline: '2020-01-01' });
    expect((await register()).status).toBe(403);
    const pub = await (await app.request(C)).json();
    expect(pub.settings.registrationOpen).toBe(false);
  });

  it('refuse une catégorie exclue du concours', async () => {
    await db.update(schema.competitions).set({ excludedCategories: 'U11' });
    const res = await register({ ageCategory: 'U11' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("n'est pas ouverte");
  });

  it('publie les horaires, la capacité et les logos', async () => {
    const cookie = await adminCookie();
    await app.request(
      `/api/admin/departs/${departIds[0]}`,
      json(
        'PUT',
        { label: 'Départ 1', buttes: 15, position: 1, day: '2026-11-28', greffe: '13:15', warmup: '13:45', results: '18:30', finish: '18:00', rhythm: 'AB/CD' },
        cookie,
      ),
    );
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const upload = await app.request(`${A()}/assets`, json('POST', { kind: 'header-left', mime: 'image/png', data: png.toString('base64') }, cookie));
    expect(upload.status).toBe(201);
    const { id } = await upload.json();
    const pub = await (await app.request(C)).json();
    expect(pub.departs[0]).toMatchObject({
      day: '2026-11-28',
      greffe: '13:15',
      warmup: '13:45',
      results: '18:30',
      finish: '18:00',
      rhythm: 'AB/CD',
      capacity: 60,
    });
    expect(pub.assets).toEqual([{ id, kind: 'header-left', position: expect.any(Number) }]);
    const image = await app.request(`/api/assets/${id}`);
    expect(image.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await image.arrayBuffer()).equals(png)).toBe(true);
    expect((await app.request(`${A()}/assets`, json('POST', { kind: 'partner', mime: 'image/png', data: 'x' }))).status).toBe(401);
  });
});

describe('ajout manuel', () => {
  const manual = (overrides: Record<string, unknown> = {}) => ({ ...registration(overrides), consent: undefined, email: '', ...overrides });

  it('inscrit sans email, inscriptions fermées et catégorie fermée, sans envoyer d’email', async () => {
    await db.update(schema.competitions).set({ registrationOpen: false, excludedCategories: 'U11' });
    const cookie = await adminCookie();
    const res = await app.request(`${A()}/registrations`, json('POST', manual({ ageCategory: 'U11' }), cookie));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.existing).toBe(false);
    expect(body.archer.entries[0].status).toBe('confirmed');
    expect(mailer.sent).toHaveLength(0);
  });

  it('met en attente un départ complet, ou force l’inscription', async () => {
    await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
    for (let i = 0; i < 4; i++) await register({ club: `Club ${i}`, email: `a${i}@example.org` });
    const cookie = await adminCookie();
    const waiting = await (await app.request(`${A()}/registrations`, json('POST', manual({ licence: '500000A' }), cookie))).json();
    expect(waiting.archer.entries[0].status).toBe('waiting');
    const forced = await (await app.request(`${A()}/registrations`, json('POST', manual({ licence: '500000A', force: true }), cookie))).json();
    expect(forced.existing).toBe(true);
    expect(forced.archer.entries[0].status).toBe('confirmed');
    const plan = await (await app.request(`/api/admin/plan/${departIds[0]}`, { headers: { Cookie: cookie } })).json();
    expect(plan.overflow).toBe(true);
  });

  it('ajoute un départ à une licence déjà inscrite et peut envoyer la confirmation', async () => {
    await register({ licence: '600000B', email: 'deja@example.org' });
    mailer.sent = [];
    const cookie = await adminCookie();
    const res = await app.request(`${A()}/registrations`, json('POST', manual({ licence: '600000B', departIds: [departIds[2]], sendEmail: true }), cookie));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.archer.entries.map((e: { departId: number }) => e.departId)).toEqual([departIds[0], departIds[2]]);
    expect(mailer.sent.map((m) => m.to)).toEqual(['deja@example.org']);
  });

  it('est réservé à l’administration', async () => {
    expect((await app.request(`${A()}/registrations`, json('POST', manual()))).status).toBe(401);
  });
});

describe('commentaires', () => {
  it('garde un commentaire visible seulement dans l’administration', async () => {
    const cookie = await adminCookie();
    const added = await app.request(
      `${A()}/registrations`,
      json('POST', { ...registration({ licence: '222333D' }), consent: undefined, note: 'Paiement reçu' }, cookie),
    );
    expect(added.status).toBe(201);
    const overview = async () => (await (await app.request(`${A()}/overview`, { headers: { Cookie: cookie } })).json()).entries[0].archer;
    const archer = await overview();
    expect(archer.note).toBe('Paiement reçu');

    const again = await app.request(
      `${A()}/registrations`,
      json('POST', { ...registration({ licence: '222333D' }), consent: undefined, departIds: [departIds[1]], note: 'Arrive à 14 h' }, cookie),
    );
    expect(again.status).toBe(200);
    expect((await overview()).note).toBe('Paiement reçu\nArrive à 14 h');

    const put = (body: unknown, c = cookie) => app.request(`/api/admin/archers/${archer.id}/note`, json('PUT', body, c));
    expect((await app.request(`/api/admin/archers/${archer.id}/note`, json('PUT', { note: 'x' }))).status).toBe(401);
    const saved = await put({ note: '  Besoin d’une chaise  ' });
    expect(saved.status).toBe(200);
    expect((await overview()).note).toBe('Besoin d’une chaise');
    expect((await app.request('/api/admin/archers/pas-un-uuid/note', json('PUT', { note: 'x' }, cookie))).status).toBe(404);

    const csv = await (await app.request(`${A()}/export/csv`, { headers: { Cookie: cookie } })).text();
    expect(csv).toContain('"Commentaire des organisateurs"');
    expect(csv).toContain('"Besoin d’une chaise"');

    const [row] = await db.select().from(schema.archers).where(eq(schema.archers.id, archer.id));
    const mine = await (await app.request(`/api/registrations/${row!.token}`)).json();
    expect(JSON.stringify(mine)).not.toContain('chaise');
    const list = await (await app.request(`${C}/inscrits`)).text();
    expect(list).not.toContain('chaise');
  });

  it('ignore un commentaire envoyé par le formulaire public', async () => {
    const res = await register({ licence: '444555E', note: 'Je suis admin' });
    expect(res.status).toBe(201);
    const [row] = await db.select().from(schema.archers).where(eq(schema.archers.licence, '444555E'));
    expect(row!.note).toBe('');
  });
});

describe('administration', () => {
  it('protège les routes par mot de passe', async () => {
    expect((await app.request(`${A()}/overview`)).status).toBe(401);
    expect((await app.request('/api/admin/login', json('POST', { password: 'faux' }))).status).toBe(401);
    const cookie = await adminCookie();
    expect((await app.request(`${A()}/overview`, { headers: { Cookie: cookie } })).status).toBe(200);
  });

  it('annule une inscription seulement avec le bon numéro de licence, et prévient l’archer', async () => {
    await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
    const first = await (await register({ licence: '765432B', email: 'annule@example.org', departIds: [departIds[0], departIds[1]] })).json();
    for (let i = 0; i < 3; i++) await register({ club: `Club ${i}` });
    await register({ lastName: 'Attente', email: 'attente@example.org' });
    const cookie = await adminCookie();
    const { entries } = await (await app.request(`${A()}/overview`, { headers: { Cookie: cookie } })).json();
    const entry = entries.find((e: { archer: { licence: string }; departId: number }) => e.archer.licence === '765432B' && e.departId === departIds[0]);
    const cancel = (body: unknown) =>
      app.request(`/api/admin/entries/${entry.id}/cancel`, { ...json('POST', body), headers: { 'content-type': 'application/json', Cookie: cookie } });
    mailer.sent = [];
    const wrong = await cancel({ licence: '765433B', notify: true });
    expect(wrong.status).toBe(400);
    expect((await wrong.json()).error).toContain('ne correspond pas');
    expect(mailer.sent).toHaveLength(0);
    const ok = await cancel({ licence: ' 765432b ', notify: true });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ promoted: 1, notified: true });
    expect(mailer.sent.map((m) => m.to)).toEqual(['annule@example.org', 'attente@example.org']);
    expect(mailer.sent[0]!.text).toContain("L'organisateur a annulé votre inscription");
    expect(mailer.sent[0]!.html).toContain('Inscription annulée');
    const me = await (await app.request(`/api/registrations/${first.token}`)).json();
    expect(me.entries.map((e: { status: string }) => e.status)).toEqual(['cancelled', 'confirmed']);
    expect((await cancel({ licence: '765432B', notify: true })).status).toBe(409);
  });

  it('annule sans prévenir l’archer quand on décoche l’email', async () => {
    const reg = await (await register({ licence: '111222C' })).json();
    const cookie = await adminCookie();
    const { entries } = await (await app.request(`${A()}/overview`, { headers: { Cookie: cookie } })).json();
    const entry = entries.find((e: { archer: { licence: string } }) => e.archer.licence === '111222C');
    mailer.sent = [];
    const res = await app.request(`/api/admin/entries/${entry.id}/cancel`, {
      ...json('POST', { licence: '111222C', notify: false }),
      headers: { 'content-type': 'application/json', Cookie: cookie },
    });
    expect(res.status).toBe(200);
    expect(mailer.sent).toHaveLength(0);
    expect((await (await app.request(`/api/registrations/${reg.token}`)).json()).entries[0].status).toBe('cancelled');
  });

  it('promeut la liste d’attente quand on ajoute des buttes', async () => {
    await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
    for (let i = 0; i < 5; i++) await register({ email: `a${i}@example.org` });
    const cookie = await adminCookie();
    const res = await app.request(`/api/admin/departs/${departIds[0]}`, json('PUT', { label: 'Samedi matin', buttes: 2, position: 1 }, cookie));
    expect(await res.json()).toEqual({ promoted: 1 });
  });

  it('exporte vers Ianseo avec les cibles et le trispot', async () => {
    await register({ licence: '111111A', trispot: true, club: 'Club A' });
    await register({ licence: '222222B', weapon: 'CO', club: 'Club B' });
    await register({ licence: '333333C', ageCategory: 'U13', club: 'Club C', departIds: [departIds[1]] });
    const cookie = await adminCookie();
    const text = await (await app.request(`${A()}/export/ianseo`, { headers: { Cookie: cookie } })).text();
    expect(text.split('\n')).toEqual([
      '##SESSION##\t1\tDépart 1\t15',
      '##SESSION##\t2\tDépart 2\t15',
      '##SESSION##\t3\tDépart 3\t15',
      '111111A\t1\tCL\tS1H\t15A\t1\t1\t1\t1\t1\tDupont\tJean\t0',
      '222222B\t1\tCO\tS1H\t15C\t1\t1\t1\t1\t1\tDupont\tJean\t0',
      '333333C\t2\tCL\tU13H\t15A\t1\t1\t1\t1\t1\tDupont\tJean\t0',
      '##TARGET##\t111111A\tCL\tS1H\t1',
      '',
    ]);
  });

  it('exporte le concours complet au format .ianseo', async () => {
    await db
      .update(schema.competitions)
      .set({ name: 'Concours test', startDate: '2027-01-16', endDate: '2027-01-17', venue: 'Gymnase', address: '1 rue X 63370 Lempdes', organizer: 'Club organisateur' });
    await db.update(schema.departs).set({ day: '2027-01-16', warmup: '13:30', finish: '17:30' }).where(eq(schema.departs.id, departIds[0]!));
    await db.insert(schema.licensees).values({ licence: '111111A', lastName: 'MARTIN', firstName: 'Léa', sex: 'F', club: 'Club A', clubCode: '1063001' });
    await register({ licence: '111111A', lastName: 'MARTIN', firstName: 'léa', sex: 'F', trispot: true, club: 'Club A' });
    await register({ licence: '222222B', weapon: 'CO', club: 'Club B' });
    await register({ licence: '333333C', ageCategory: 'U13', club: 'Club B', departIds: [departIds[1]] });
    await register({ licence: '444444D', ageCategory: 'DEB', club: 'Club B' });
    const cookie = await adminCookie();
    const res = await app.request(`${A()}/export/ianseo-concours`, { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain(`GRF${String(competitionId).padStart(3, '0')}-`);
    const gara = phpUnserialize(inflateSync(Buffer.from(await res.arrayBuffer()))) as Record<string, any>;
    expect(gara.Tournament).toMatchObject({
      ToCode: `GRF${String(competitionId).padStart(3, '0')}`,
      ToName: 'Concours test',
      ToWhere: 'Lempdes',
      ToVenue: 'Gymnase',
      ToWhenFrom: '2027-01-16',
      ToWhenTo: '2027-01-17',
      ToNumSession: '3',
      ToLocRule: 'FR',
      ToTypeName: 'Type_Indoor 18',
    });
    expect(gara.Session.map((s: any) => [s.SesOrder, s.SesName, s.SesTar4Session, s.SesDtStart])).toEqual([
      ['1', 'Départ 1', '15', '2027-01-16 13:30:00'],
      ['2', 'Départ 2', '15', '0000-00-00 00:00:00'],
      ['3', 'Départ 3', '15', '0000-00-00 00:00:00'],
    ]);
    expect(gara.AvailableTarget).toHaveLength(3 * 15 * 4);
    expect(gara.DistanceInformation).toHaveLength(6);
    const countries = Object.values(gara.Countries) as any[];
    expect(countries.map((c) => [c.CoCode, c.CoName])).toEqual([
      ['1063001', 'Club A'],
      ['CLUBB', 'Club B'],
    ]);
    const faces = new Map((gara.TargetFaces as any[]).map((f) => [f.TfId, f.TfName]));
    const rows = (Object.values(gara.Entries) as any[]).map((e) => {
      const qu = gara.Qualifications.find((q: any) => q.QuId === e.EnId);
      const ind = gara.Individuals.find((i: any) => i.IndId === e.EnId);
      const country = countries.find((c) => c.CoId === e.EnCountry);
      return [e.EnCode, e.EnFirstName, e.EnName, e.EnSex, e.EnDivision, e.EnClass, faces.get(e.EnTargetFace), qu.QuSession, qu.QuTargetNo, ind?.IndEvent, country.CoCode];
    });
    expect(rows).toEqual([
      ['111111A', 'Martin', 'Léa', '1', 'CL', 'S1F', 'Trispot Classique 6-10 40cm', '1', '1015A', 'S1FCL', '1063001'],
      ['222222B', 'Dupont', 'Jean', '0', 'CO', 'S1H', 'Trispot Poulie 6-10 40cm', '1', '1015C', 'S1HCO', 'CLUBB'],
      ['444444D', 'Dupont', 'Jean', '0', 'CL', 'DEB', 'Blason Débutant/Découverte', '1', expect.stringMatching(/^1\d{3}[A-D]$/), 'DEB', 'CLUBB'],
      ['333333C', 'Dupont', 'Jean', '0', 'CL', 'U13H', 'Blason Unique 60cm', '2', '2015A', 'U13HCL', 'CLUBB'],
    ]);
    expect((await app.request(`${A()}/export/ianseo-concours`)).status).toBe(401);
  });

  it('donne le plan des cibles d’un départ, cibles vides à gauche', async () => {
    await register({ ageCategory: 'U11', club: 'Club A' });
    await register({ ageCategory: 'S2', club: 'Club B' });
    await register({ weapon: 'CO', club: 'Club C' });
    const cookie = await adminCookie();
    const plan = await (await app.request(`/api/admin/plan/${departIds[0]}`, { headers: { Cookie: cookie } })).json();
    expect(plan.buttes.map((b: { butte: number; kind: string }) => `${b.butte}:${b.kind}`)).toEqual(['14:80', '15:mixte']);
    expect(plan.overflow).toBe(false);
    expect(plan.rotations.ab + plan.rotations.cd).toBe(3);
    expect(Math.abs(plan.rotations.ab - plan.rotations.cd)).toBeLessThanOrEqual(1);
  });
});

describe('base des licenciés FFTA', () => {
  const ffta = deflateSync(
    Buffer.from(
      JSON.stringify([
        { Id: '777001A', FamilyName: 'LEFÈVRE', GivenName: 'Léa', Gender: 'W', BirthDate: '2010-04-12', CountryName: "Ar'Club Land", Status: 0 },
        { Id: '777002B', FamilyName: 'DURAND', GivenName: 'Paul', Gender: 'M', BirthDate: '1980-02-03', CountryName: 'Club Voisin', Status: 9 },
      ]),
    ),
  );
  const upload = async (cookie: string) =>
    app.request('/api/admin/licensees', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: cookie }, body: ffta });
  const lookup = (body: unknown, ip = '203.0.113.1') =>
    app.request('/api/licence-lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `198.51.100.9, ${ip}` },
      body: JSON.stringify({ competition: SLUG, ...(body as object) }),
    });

  it("réserve l'import à l'administration et annonce la recherche une fois la base importée", async () => {
    expect((await app.request('/api/admin/licensees', { method: 'POST', body: ffta })).status).toBe(401);
    expect((await (await app.request(C)).json()).settings.licenceLookup).toBe(false);
    const cookie = await adminCookie();
    const res = await upload(cookie);
    expect(res.status).toBe(200);
    expect((await res.json()).count).toBe(2);
    expect((await (await app.request('/api/admin/licensees', json('GET', undefined, cookie))).json()).count).toBe(2);
    expect((await (await app.request(C)).json()).settings.licenceLookup).toBe(true);
  });

  it('complète le formulaire seulement avec la licence et le nom exacts, sans la date de naissance', async () => {
    await upload(await adminCookie());
    await db.update(schema.competitions).set({ registrationDeadline: '2026-11-15' });
    const res = await lookup({ licence: '777 001a', lastName: 'lefevre' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ lastName: 'LEFÈVRE', firstName: 'Léa', sex: 'F', club: "Ar'Club Land", ageCategory: 'U18', canParticipate: true });
    expect((await lookup({ licence: '777001A', lastName: 'Martin' })).status).toBe(404);
    expect((await lookup({ licence: '999999Z', lastName: 'Lefèvre' })).status).toBe(404);
    expect((await (await lookup({ licence: '777002B', lastName: 'Durand' })).json()).canParticipate).toBe(false);
  });

  it('limite le nombre de recherches par adresse', async () => {
    await upload(await adminCookie());
    for (let i = 0; i < 20; i++) expect((await lookup({ licence: '777001A', lastName: 'Inconnu' })).status).toBe(404);
    expect((await lookup({ licence: '777001A', lastName: 'Lefevre' })).status).toBe(429);
    expect((await lookup({ licence: '777001A', lastName: 'Lefevre' }, '203.0.113.2')).status).toBe(200);
  });

  it('signale dans la liste des inscrits les licences à contrôler', async () => {
    const cookie = await adminCookie();
    await register({ licence: '777001A', lastName: 'Lefèvre', ageCategory: 'U21', sex: 'F' });
    await register({ licence: '777002B', lastName: 'Durand' });
    await register({ licence: '888888X', lastName: 'Inconnu' });
    await register({ licence: '777003C', lastName: 'Autre' });
    const before = await (await app.request(`${A()}/overview`, json('GET', undefined, cookie))).json();
    expect(before.entries.every((e: { archer: { licenceCheck: unknown } }) => e.archer.licenceCheck === null)).toBe(true);
    await upload(cookie);
    await db.update(schema.competitions).set({ registrationDeadline: '2026-11-15' });
    const after = await (await app.request(`${A()}/overview`, json('GET', undefined, cookie))).json();
    const checks = Object.fromEntries(
      after.entries.map((e: { archer: { licence: string; licenceCheck: unknown } }) => [e.archer.licence, e.archer.licenceCheck]),
    );
    expect(checks).toEqual({
      '777001A': { state: 'verified', category: 'U18' },
      '777002B': { state: 'status', category: 'S2' },
      '888888X': { state: 'unknown' },
      '777003C': { state: 'unknown' },
    });
  });

  it('supprime la base à la demande et avec les inscriptions', async () => {
    const cookie = await adminCookie();
    await upload(cookie);
    expect((await app.request('/api/admin/licensees', json('DELETE', undefined, cookie))).status).toBe(200);
    expect(await db.select().from(schema.licensees)).toHaveLength(0);
    expect((await (await app.request(C)).json()).settings.licenceLookup).toBe(false);
    await upload(cookie);
    expect((await app.request(`${A()}/archive`, json('POST', { confirm: 'ARCHIVER' }, cookie))).status).toBe(200);
    expect(await db.select().from(schema.licensees)).toHaveLength(0);
    expect((await db.select().from(schema.settings))[0]!.licenseesImportedAt).toBeNull();
  });

  it('recherche les licenciés par nom, prénom, club, sexe, catégorie et statut, pour les admins seulement', async () => {
    const cookie = await adminCookie();
    const base = deflateSync(
      Buffer.from(
        JSON.stringify([
          { Id: '0011111A', FamilyName: 'LEFÈVRE', GivenName: 'Léa', Gender: 'W', BirthDate: '2012-04-12', CountryName: "Ar'Club Land", Status: 0 },
          { Id: '0022222B', FamilyName: 'LE FEVRE', GivenName: 'Hugo', Gender: 'M', BirthDate: '1980-02-03', CountryName: 'Archers de Riom', Status: 9 },
          { Id: '0033333C', FamilyName: 'DELEFEVRE', GivenName: 'Zoé', Gender: 'W', BirthDate: '1955-06-01', CountryName: 'Compagnie de Vichy', Status: 1 },
          { Id: '0044444D', FamilyName: 'MARTIN', GivenName: 'Léon', Gender: 'M', BirthDate: '2005-01-01', CountryName: "Ar'Club Land", Status: 0 },
        ]),
      ),
    );
    await app.request('/api/admin/licensees', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: cookie }, body: base });
    const search = async (params: Record<string, string>) => {
      const res = await app.request(`/api/admin/licensees/search?${new URLSearchParams(params)}`, { headers: { Cookie: cookie } });
      expect(res.status).toBe(200);
      return (await res.json()) as { total: number; results: { licence: string; ageCategory: string; canParticipate: boolean }[] };
    };
    expect((await app.request('/api/admin/licensees/search?q=lefevre')).status).toBe(401);
    const byName = await search({ q: 'lefevre' });
    expect(byName.total).toBe(3);
    expect(byName.results.map((r) => r.licence)).toEqual(['0022222B', '0011111A', '0033333C']);
    expect((await search({ q: 'lefevre', firstName: 'lea' })).results.map((r) => r.licence)).toEqual(['0011111A']);
    expect((await search({ club: 'arclub land' })).results.map((r) => r.licence)).toEqual(['0011111A', '0044444D']);
    expect((await search({ q: 'lefevre', sex: 'H' })).results.map((r) => r.licence)).toEqual(['0022222B']);
    expect((await search({ q: '00333' })).results.map((r) => r.licence)).toEqual(['0033333C']);
    const s3 = await search({ category: 'S3', competition: String(competitionId) });
    expect(s3.results.map((r) => [r.licence, r.ageCategory])).toEqual([['0033333C', 'S3']]);
    expect((await search({ status: 'invalid' })).results.map((r) => [r.licence, r.canParticipate])).toEqual([['0022222B', false]]);
    const page = await search({ limit: '2', offset: '2' });
    expect(page.total).toBe(4);
    expect(page.results).toHaveLength(2);
    expect((await app.request('/api/admin/licensees/search?category=XYZ', { headers: { Cookie: cookie } })).status).toBe(400);
  });

  it('refuse un fichier qui n’est pas la base FFTA', async () => {
    const res = await app.request('/api/admin/licensees', { method: 'POST', headers: { Cookie: await adminCookie() }, body: '<html></html>' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Fichier illisible/);
  });
});

describe('sauvegardes', () => {
  it('sauvegarde puis restaure toute la base, compteurs compris', async () => {
    const cookie = await adminCookie();
    expect((await register({ licence: '111111A', lastName: 'Avant' })).status).toBe(201);
    const created = await app.request('/api/admin/backups', { method: 'POST', headers: { Cookie: cookie } });
    expect(created.status).toBe(201);
    const { name } = await created.json();
    expect(name).toMatch(/^greffark-.*-manuel\.json\.gz$/);
    expect((await register({ licence: '222222B', lastName: 'Apres' })).status).toBe(201);
    await db.update(schema.competitions).set({ name: 'Renommé' });
    const restore = (body: unknown) =>
      app.request(`/api/admin/backups/${name}/restore`, { ...json('POST', body), headers: { 'content-type': 'application/json', Cookie: cookie } });
    expect((await restore({})).status).toBe(400);
    const res = await restore({ confirm: 'RESTAURER' });
    expect(res.status).toBe(200);
    expect((await res.json()).restored.archers).toBe(1);
    expect((await db.select().from(schema.archers)).map((a) => a.lastName)).toEqual(['Avant']);
    expect((await db.select().from(schema.competitions))[0]!.name).not.toBe('Renommé');
    expect((await register({ licence: '333333C', lastName: 'Ensuite' })).status).toBe(201);
    const { backups: list } = await (await app.request('/api/admin/backups', { headers: { Cookie: cookie } })).json();
    expect(list.map((b: { kind: string }) => b.kind).sort()).toEqual(['avant-restauration', 'manuel']);
  });

  it('exporte un fichier et le réimporte', async () => {
    const cookie = await adminCookie();
    expect((await register({ licence: '111111A', lastName: 'Fichier' })).status).toBe(201);
    const file = await app.request('/api/admin/backups/export', { headers: { Cookie: cookie } });
    expect(file.headers.get('content-disposition')).toContain('.json.gz');
    const data = await file.arrayBuffer();
    await db.delete(schema.archers);
    const send = (query: string, body: BodyInit) => app.request(`/api/admin/backups/import${query}`, { method: 'POST', body, headers: { Cookie: cookie } });
    expect((await send('', data)).status).toBe(400);
    expect((await send('?confirm=RESTAURER', 'pas une sauvegarde')).status).toBe(400);
    expect((await send('?confirm=RESTAURER', data)).status).toBe(200);
    expect((await db.select().from(schema.archers)).map((a) => a.lastName)).toEqual(['Fichier']);
  });

  it('est réservé aux administrateurs et refuse les noms inconnus', async () => {
    expect((await app.request('/api/admin/backups')).status).toBe(401);
    const cookie = await adminCookie();
    expect((await app.request('/api/admin/backups/..%2Fautre', { headers: { Cookie: cookie } })).status).toBe(404);
  });
});

describe('liste publique des inscrits', () => {
  it('publie nom, club, catégorie et arme par départ, sans coordonnées', async () => {
    await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
    for (const [i, lastName] of ['Zola', 'Abel', 'Martin', 'Durand', 'Petit'].entries()) {
      expect((await register({ licence: `90000${i}A`, lastName, club: 'Club A', departIds: [departIds[0]] })).status).toBe(201);
    }
    const res = await app.request(`${C}/inscrits`);
    expect(res.status).toBe(200);
    const { departs } = await res.json();
    expect(departs[0].confirmed.map((a: { lastName: string }) => a.lastName)).toEqual(['Abel', 'Durand', 'Martin', 'Zola']);
    expect(departs[0].waiting.map((a: { lastName: string }) => a.lastName)).toEqual(['Petit']);
    expect(Object.keys(departs[0].confirmed[0]).sort()).toEqual(['ageCategory', 'club', 'face', 'firstName', 'lastName', 'sex', 'weapon']);
    expect(departs[0].capacity).toBe(4);
  });

  it('ne publie rien quand le club le désactive', async () => {
    await db.update(schema.competitions).set({ publicList: false });
    expect((await app.request(`${C}/inscrits`)).status).toBe(404);
    expect((await (await app.request(C)).json()).settings.publicList).toBe(false);
  });
});

describe('plusieurs concours', () => {
  const create = async (cookie: string, body: Record<string, unknown>) => app.request('/api/admin/competitions', json('POST', body, cookie));

  it('crée un concours en reprenant les paramètres, départs et logos d’un autre', async () => {
    const cookie = await adminCookie();
    await db
      .update(schema.competitions)
      .set({ venue: 'COSEC', address: '63370 Lempdes', startDate: '2026-11-28', endDate: '2026-11-29', registrationDeadline: '2026-11-20' });
    await db.update(schema.departs).set({ buttes: 12, day: '2026-11-28', greffe: '08:30' }).where(eq(schema.departs.id, departIds[0]!));
    await app.request(`${A()}/assets`, json('POST', { kind: 'partner', mime: 'image/png', data: Buffer.from('logo').toString('base64') }, cookie));
    const res = await create(cookie, { name: 'Concours salle 18 m', copyFrom: competitionId });
    expect(res.status).toBe(201);
    const { id, slug } = await res.json();
    expect(slug).toBe('concours-salle-18-m-2');
    const copy = await (await app.request(`/api/admin/competitions/${id}/overview`, { headers: { Cookie: cookie } })).json();
    expect(copy.settings).toMatchObject({
      venue: 'COSEC',
      address: '63370 Lempdes',
      startDate: null,
      endDate: null,
      registrationDeadline: null,
      registrationOpen: false,
    });
    expect(copy.departs[0]).toMatchObject({ buttes: 12, day: '', greffe: '08:30' });
    expect(copy.assets).toHaveLength(1);
    const fresh = await (await create(cookie, { name: 'Salle Été' })).json();
    expect(fresh.slug).toBe('salle-ete');
    const list = await (await app.request('/api/admin/competitions', { headers: { Cookie: cookie } })).json();
    expect(list.map((c: { slug: string }) => c.slug)).toEqual(['salle-ete', 'concours-salle-18-m-2', SLUG]);
  });

  it('sépare les inscriptions de chaque concours', async () => {
    const cookie = await adminCookie();
    const other = await (await create(cookie, { name: 'Autre concours', copyFrom: competitionId })).json();
    await db.update(schema.competitions).set({ registrationOpen: true });
    const otherDeparts = (await db.select().from(schema.departs).where(eq(schema.departs.competitionId, other.id))).map((d) => d.id);
    expect((await register({ licence: '700000A' })).status).toBe(201);
    const again = await app.request(
      `/api/competitions/${other.slug}/registrations`,
      json('POST', publicBody({ licence: '700000A', departIds: [otherDeparts[0]] })),
    );
    expect(again.status).toBe(201);
    expect((await register({ licence: '700001A', departIds: [otherDeparts[0]] })).status).toBe(404);
    const counts = await (await app.request('/api/admin/competitions', { headers: { Cookie: cookie } })).json();
    expect(counts.map((c: { confirmed: number }) => c.confirmed)).toEqual([1, 1]);
  });

  it('change l’adresse du concours, sans doublon', async () => {
    const cookie = await adminCookie();
    const other = await (await create(cookie, { name: 'Autre' })).json();
    const settings = (await (await app.request(`${A()}/overview`, { headers: { Cookie: cookie } })).json()).settings;
    const update = (slug: string) => app.request(A(), json('PUT', { ...settings, slug }, cookie));
    expect((await update(other.slug)).status).toBe(409);
    expect((await update('Pas Bon')).status).toBe(400);
    expect((await update('salle-2027')).status).toBe(200);
    expect((await app.request('/api/competitions/salle-2027')).status).toBe(200);
    expect((await app.request(C)).status).toBe(404);
  });

  it('publie les dates, le lieu et le contact du concours', async () => {
    const cookie = await adminCookie();
    const settings = (await (await app.request(`${A()}/overview`, { headers: { Cookie: cookie } })).json()).settings;
    const update = (patch: Record<string, unknown>) => app.request(A(), json('PUT', { ...settings, ...patch }, cookie));
    const place = { venue: 'COSEC', address: 'rue Antoine de Saint-Exupéry 63370 Lempdes', coordinates: '45.770637, 3.188556' };
    expect((await update({ startDate: '2026-11-29', endDate: '2026-11-28' })).status).toBe(400);
    expect((await update({ contactEmail: 'pas-un-email' })).status).toBe(400);
    const ok = await update({
      ...place,
      startDate: '2026-11-28',
      endDate: '2026-11-29',
      mentions: 'selectif,crj',
      contactName: 'Julie',
      contactEmail: 'contact@club.fr',
    });
    expect(ok.status).toBe(200);
    const pub = await (await app.request(C)).json();
    expect(pub.settings).toMatchObject({
      ...place,
      startDate: '2026-11-28',
      endDate: '2026-11-29',
      mentions: 'selectif,crj',
      contactName: 'Julie',
      contactEmail: 'contact@club.fr',
    });
    const list = await (await app.request('/api/public')).json();
    expect(list.competitions[0]).toMatchObject({ startDate: '2026-11-28', venue: 'COSEC' });
  });

  it('archive un concours : statistiques gardées, données personnelles supprimées', async () => {
    const cookie = await adminCookie();
    await register({ licence: '800000A', club: 'Archers de Test', weapon: 'CO', ageCategory: 'S2', departIds: [departIds[0], departIds[1]] });
    await register({ licence: '800001A', club: 'ARCHERS DE TEST ', sex: 'F', ageCategory: 'U18' });
    await register({ licence: '800002A', club: 'Club Voisin', weapon: 'BB', ageCategory: 'S1', departIds: [departIds[2]] });
    expect((await app.request(`${A()}/archive`, json('POST', { confirm: 'oui' }, cookie))).status).toBe(400);
    const res = await app.request(`${A()}/archive`, json('POST', { confirm: 'ARCHIVER' }, cookie));
    expect(res.status).toBe(200);
    expect(await db.select().from(schema.archers)).toHaveLength(0);
    const pub = await (await app.request('/api/public')).json();
    expect(pub.competitions).toHaveLength(0);
    expect(pub.history).toHaveLength(1);
    expect(pub.history[0].stats).toMatchObject({
      archers: 3,
      entries: 4,
      byWeapon: { CO: 1, CL: 1, BB: 1 },
      byCategory: { S2: 1, U18: 1, S1: 1 },
      bySex: { H: 2, F: 1 },
      clubs: [
        { club: 'Archers de Test', archers: 2 },
        { club: 'Club Voisin', archers: 1 },
      ],
    });
    expect(pub.history[0].stats.departs.map((d: { confirmed: number; capacity: number }) => [d.confirmed, d.capacity])).toEqual([
      [2, 60],
      [1, 60],
      [1, 60],
    ]);
    expect(JSON.stringify(pub)).not.toContain('800000A');
    expect((await register()).status).toBe(403);
    expect((await app.request(`${A()}/registrations`, json('POST', { ...registration(), force: false }, cookie))).status).toBe(409);
    expect((await app.request(`${A()}/archive`, json('POST', { confirm: 'ARCHIVER' }, cookie))).status).toBe(409);
  });

  it('garde la base FFTA tant qu’un autre concours est en cours', async () => {
    const cookie = await adminCookie();
    await app.request('/api/admin/licensees', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', Cookie: cookie },
      body: Buffer.from(JSON.stringify([{ Id: '900000A', FamilyName: 'TEST', Gender: 'M', Status: 0 }])),
    });
    const other = await (await create(cookie, { name: 'Autre' })).json();
    await app.request(`${A()}/archive`, json('POST', { confirm: 'ARCHIVER' }, cookie));
    expect(await db.select().from(schema.licensees)).toHaveLength(1);
    await app.request(`/api/admin/competitions/${other.id}/archive`, json('POST', { confirm: 'ARCHIVER' }, cookie));
    expect(await db.select().from(schema.licensees)).toHaveLength(0);
  });

  it('supprime un concours et tout ce qu’il contient', async () => {
    const cookie = await adminCookie();
    await register();
    expect((await app.request(A(), json('DELETE', { confirm: 'non' }, cookie))).status).toBe(400);
    expect((await app.request(A(), json('DELETE', { confirm: 'SUPPRIMER' }, cookie))).status).toBe(200);
    expect(await db.select().from(schema.archers)).toHaveLength(0);
    expect(await db.select().from(schema.departs)).toHaveLength(0);
  });
});

describe('inscriptions multiples', () => {
  const archer = (overrides: Record<string, unknown>) => {
    const { email: _e, phone: _p, consent: _c, ...rest } = registration(overrides) as Record<string, unknown>;
    return rest;
  };
  const many = (archers: Record<string, unknown>[], extra: Record<string, unknown> = {}) =>
    app.request(`${C}/registrations`, json('POST', { archers, email: 'Famille@Example.org', phone: '0600000000', consent: true, ...extra }));

  it('inscrit plusieurs archers avec un seul contact et un seul email récapitulatif', async () => {
    const res = await many([
      archer({ licence: '910000A', firstName: 'Léa', ageCategory: 'U15', sex: 'F', departIds: [departIds[0]] }),
      archer({ licence: '910001A', firstName: 'Tom', ageCategory: 'S1', departIds: [departIds[0], departIds[1]] }),
    ]);
    expect(res.status).toBe(201);
    const { registrations } = await res.json();
    expect(registrations).toHaveLength(2);
    expect(registrations[1].archer.entries).toHaveLength(2);
    expect(mailer.sent).toHaveLength(1);
    const mail = mailer.sent[0]!;
    expect(mail.to).toBe('famille@example.org');
    expect(mail.subject).toBe('Inscriptions — Concours salle 18 m');
    expect(mail.text).toContain(`/inscription/${registrations[0].token}`);
    expect(mail.text).toContain(`/inscription/${registrations[1].token}`);
    expect(mail.text).toContain('À régler au greffe à votre arrivée : 27 €.');
    const people = await db.select().from(schema.archers);
    expect(people.map((p) => [p.email, p.phone])).toEqual([
      ['famille@example.org', '0600000000'],
      ['famille@example.org', '0600000000'],
    ]);
  });

  it('refuse tout le groupe si une licence est en double ou déjà inscrite', async () => {
    expect((await many([archer({ licence: '920000A' }), archer({ licence: '920000a' })])).status).toBe(400);
    await register({ licence: '920001A' });
    const res = await many([archer({ licence: '920002A' }), archer({ licence: '920001A' })]);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('920001A');
    expect(await db.select().from(schema.archers)).toHaveLength(1);
  });

  it('nomme l’archer en erreur dans un groupe', async () => {
    await db.update(schema.competitions).set({ excludedCategories: 'U11' });
    const res = await many([archer({ licence: '930000A' }), archer({ licence: '930001A', firstName: 'Zoé', lastName: 'Petit', ageCategory: 'U11' })]);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Zoé Petit : cette catégorie n'est pas ouverte pour ce concours");
  });
});

describe('saisie en série dans l’administration', () => {
  const row = (overrides: Record<string, unknown>) => ({ ...registration(overrides), email: '' });

  it('inscrit chaque ligne séparément et rend compte de chacune', async () => {
    const cookie = await adminCookie();
    await register({ licence: '940000A' });
    const res = await app.request(
      `${A()}/registrations/batch`,
      json(
        'POST',
        {
          rows: [
            row({ licence: '940001A' }),
            row({ licence: '940000A', departIds: [departIds[1]] }),
            row({ licence: '940002A', weapon: 'CO', ageCategory: 'U11' }),
            row({ licence: '940003A', departIds: [999999] }),
          ],
        },
        cookie,
      ),
    );
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results.map((r: { status: string }) => r.status)).toEqual(['created', 'updated', 'error', 'error']);
    expect(results[2].message).toMatch(/catégorie/);
    expect(results[3].message).not.toContain('departIds');
    expect(results[3].message).toBe('Départ inconnu');
    expect((await db.select().from(schema.archers)).map((a) => a.licence).sort()).toEqual(['940000A', '940001A']);
    expect(mailer.sent).toHaveLength(1);
    expect((await app.request(`${A()}/registrations/batch`, json('POST', { rows: [row({})] }))).status).toBe(401);
  });

  it('complète les lignes depuis la base FFTA à partir de la seule licence', async () => {
    const cookie = await adminCookie();
    await app.request('/api/admin/licensees', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', Cookie: cookie },
      body: Buffer.from(
        JSON.stringify([{ Id: '950000A', FamilyName: 'MARTIN', GivenName: 'Léa', Gender: 'W', BirthDate: '2010-04-12', CountryName: 'Club A', Status: 0 }]),
      ),
    });
    await db.update(schema.competitions).set({ registrationDeadline: '2026-11-15' });
    const res = await app.request('/api/admin/licence-lookup', json('POST', { licences: ['950 000a', '999999Z'], competition: competitionId }, cookie));
    expect(await res.json()).toEqual({
      '950000A': { lastName: 'MARTIN', firstName: 'Léa', sex: 'F', club: 'Club A', ageCategory: 'U18', canParticipate: true },
    });
    expect((await app.request('/api/admin/licence-lookup', json('POST', { licences: ['950000A'] }))).status).toBe(401);
  });
});

describe('remplissage public des départs', () => {
  it('donne le nombre d’inscrits par départ sans aucun nom', async () => {
    await register({ licence: '960000A', departIds: [departIds[0]] });
    const list = await (await app.request('/api/public')).json();
    expect(list.competitions[0].departs[0]).toEqual({ label: 'Départ 1', confirmed: 1, capacity: 60 });
    expect(JSON.stringify(list)).not.toContain('960000A');
    const page = await (await app.request(C)).json();
    expect(page.departs.map((d: { confirmed: number }) => d.confirmed)).toEqual([1, 0, 0]);
  });
});

describe('plan des cibles public', () => {
  it('ne publie le plan que si l’organisateur l’a choisi, sans identifiants internes', async () => {
    const reg = await (await register({ lastName: 'Cible', firstName: 'Anne' })).json();
    expect((await app.request(`${C}/plan`)).status).toBe(404);
    expect((await (await app.request(`/api/registrations/${reg.token}`)).json()).entries[0].target).toBeNull();
    expect((await (await app.request(C)).json()).settings.publicPlan).toBe(false);
    await db.update(schema.competitions).set({ publicPlan: true });
    expect((await (await app.request(C)).json()).settings.publicPlan).toBe(true);
    const plan = await (await app.request(`${C}/plan`)).json();
    const position = plan.departs[0].plan[0].positions[0];
    expect(position.name).toBe('CIBLE Anne');
    expect(position.entryId).toBeUndefined();
    const mine = await (await app.request(`/api/registrations/${reg.token}`)).json();
    expect(mine.entries[0].target).toBe(`${plan.departs[0].plan[0].butte}${position.letter}`);
    await db.update(schema.competitions).set({ archivedAt: new Date() });
    expect((await app.request(`${C}/plan`)).status).toBe(404);
  });
});

describe('notifications aux organisateurs', () => {
  it('prévient à chaque inscription, ajout de départ et désistement', async () => {
    await db.update(schema.competitions).set({ notifyMode: 'each', notifyEmails: 'orga@example.org, bureau@example.org' });
    const reg = await (await register({ lastName: 'Nouveau' })).json();
    expect(mailer.sent.map((m) => m.to)).toEqual(['jean@example.org', 'orga@example.org, bureau@example.org']);
    expect(mailer.sent[1]!.subject).toContain('Nouvelle inscription — NOUVEAU Jean');
    expect(mailer.sent[1]!.text).toContain('Départ 1 : 1/60 inscrits');
    mailer.sent = [];
    await app.request(`/api/registrations/${reg.token}/departs/${departIds[1]}`, { method: 'POST' });
    expect(mailer.sent.map((m) => m.subject)).toEqual([expect.stringContaining('Inscription'), expect.stringContaining('Départ ajouté — NOUVEAU Jean')]);
    mailer.sent = [];
    await app.request(`/api/registrations/${reg.token}/departs/${departIds[0]}`, { method: 'DELETE' });
    expect(mailer.sent.at(-1)!.subject).toContain('Désistement — NOUVEAU Jean');
    expect(mailer.sent.at(-1)!.to).toBe('orga@example.org, bureau@example.org');
  });

  it('utilise l’email de contact par défaut et ne prévient pas quand c’est désactivé', async () => {
    await db.update(schema.competitions).set({ contactEmail: 'contact@example.org' });
    await register();
    expect(mailer.sent).toHaveLength(1);
    await db.update(schema.competitions).set({ notifyMode: 'each' });
    mailer.sent = [];
    await register();
    expect(mailer.sent.map((m) => m.to)).toEqual(['jean@example.org', 'contact@example.org']);
  });

  it('refuse une adresse invalide dans les réglages', async () => {
    const cookie = await adminCookie();
    const { settings } = await (await app.request(`${A()}/overview`, { headers: { Cookie: cookie } })).json();
    const res = await app.request(A(), json('PUT', { ...settings, notifyMode: 'each', notifyEmails: 'orga@example.org, pas-une-adresse' }, cookie));
    expect(res.status).toBe(400);
    const ok = await app.request(
      A(),
      json('PUT', { ...settings, notifyMode: 'daily', notifyEmails: 'orga@example.org; bureau@example.org', reminderDays: 2 }, cookie),
    );
    expect(ok.status).toBe(200);
    expect((await ok.json()).reminderDays).toBe(2);
  });

  it('envoie un récapitulatif quotidien des inscriptions et désistements', async () => {
    await db.update(schema.competitions).set({ notifyMode: 'daily', notifyEmails: 'orga@example.org', digestSentAt: new Date(Date.now() - 3_600_000) });
    const a = await (await register({ lastName: 'Alpha' })).json();
    await register({ lastName: 'Beta' });
    await app.request(`/api/registrations/${a.token}/departs/${departIds[0]}`, { method: 'DELETE' });
    const sent: { to: string; subject: string; text: string }[] = [];
    const send = async (mails: { to: string; subject: string; text: string }[]) => void sent.push(...mails);
    const morning = new Date(Date.now() + 86_400_000);
    morning.setUTCHours(8, 0, 0, 0);
    expect(await sendDigests(db, send, config.publicUrl, morning)).toBe(1);
    expect(sent[0]!.to).toBe('orga@example.org');
    expect(sent[0]!.subject).toContain('1 inscription, 1 désistement');
    expect(sent[0]!.text).toContain('BETA Jean');
    expect(sent[0]!.text).toContain('ALPHA Jean');
    expect(await sendDigests(db, send, config.publicUrl, new Date(morning.getTime() + 3_600_000))).toBe(0);
    const next = new Date(morning.getTime() + 86_400_000);
    expect(await sendDigests(db, send, config.publicUrl, next)).toBe(0);
    expect(sent).toHaveLength(1);
  });
});

describe('rappel avant le concours', () => {
  it('envoie un rappel unique avec horaires, cible et lien de désistement', async () => {
    await db.update(schema.competitions).set({ startDate: '2027-01-10', endDate: '2027-01-11', publicPlan: true, address: '1 rue du Tir, 63370 Lempdes' });
    await db.update(schema.departs).set({ day: '2027-01-10', greffe: '08:30' }).where(eq(schema.departs.id, departIds[0]!));
    await db.update(schema.departs).set({ day: '2027-01-11' }).where(eq(schema.departs.id, departIds[1]!));
    const reg = await (await register({ lastName: 'Rappel', departIds: [departIds[0], departIds[1]] })).json();
    await register({ lastName: 'Sansmail', email: '' }).catch(() => undefined);
    await db.update(schema.archers).set({ createdAt: new Date('2026-12-01T10:00:00Z') });
    const sent: { to: string; subject: string; text: string; html?: string }[] = [];
    const send = async (mails: typeof sent) => void sent.push(...mails);
    expect(await sendReminders(db, send, config.publicUrl, new Date('2027-01-06T10:00:00Z'))).toBe(0);
    expect(await sendReminders(db, send, config.publicUrl, new Date('2027-01-07T10:00:00Z'))).toBe(1);
    const mail = sent[0]!;
    expect(mail.to).toBe('jean@example.org');
    expect(mail.subject).toBe('Rappel — Concours salle 18 m — Dimanche 10 janvier');
    expect(mail.text).toContain('Départ 1 : inscrit (Dimanche 10 janvier · greffe 8h30 · cible');
    expect(mail.text).toContain('Départ 2 : inscrit (Lundi 11 janvier');
    expect(mail.text).toContain(`/inscription/${reg.token}`);
    expect(mail.html).toContain('itinéraire');
    expect(await sendReminders(db, send, config.publicUrl, new Date('2027-01-08T10:00:00Z'))).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it('réessaie plus tard quand l’envoi échoue', async () => {
    await db.update(schema.competitions).set({ startDate: '2027-01-10' });
    await register();
    await db.update(schema.archers).set({ createdAt: new Date('2026-12-01T10:00:00Z') });
    const failing = async () => {
      throw new Error('SMTP 421');
    };
    expect(await sendReminders(db, failing, config.publicUrl, new Date('2027-01-07T10:00:00Z'))).toBe(0);
    expect((await db.select().from(schema.archers))[0]!.reminderSentAt).toBeNull();
    const sent: unknown[] = [];
    expect(await sendReminders(db, async (m) => void sent.push(...m), config.publicUrl, new Date('2027-01-07T10:15:00Z'))).toBe(1);

    await db.update(schema.competitions).set({ notifyMode: 'daily', notifyEmails: 'orga@example.org', digestSentAt: new Date('2027-01-06T07:30:00Z') });
    await db.update(schema.entries).set({ createdAt: new Date('2027-01-06T12:00:00Z') });
    expect(await sendDigests(db, failing, config.publicUrl, new Date('2027-01-07T08:00:00Z'))).toBe(0);
    expect((await db.select().from(schema.competitions))[0]!.digestSentAt).toEqual(new Date('2027-01-06T07:30:00Z'));
    expect(await sendDigests(db, async (m) => void sent.push(...m), config.publicUrl, new Date('2027-01-07T08:15:00Z'))).toBe(1);
  });

  it('ne relance pas quand le rappel est désactivé ou le concours archivé', async () => {
    await db.update(schema.competitions).set({ startDate: '2027-01-10', reminderDays: 0 });
    await register();
    await db.update(schema.archers).set({ createdAt: new Date('2026-12-01T10:00:00Z') });
    const send = async () => undefined;
    expect(await sendReminders(db, send, config.publicUrl, new Date('2027-01-08T10:00:00Z'))).toBe(0);
    await db.update(schema.competitions).set({ reminderDays: 3, archivedAt: new Date() });
    expect(await sendReminders(db, send, config.publicUrl, new Date('2027-01-08T10:00:00Z'))).toBe(0);
  });
});

describe('sécurité', () => {
  it('refuse les requêtes d’administration venant d’un autre site', async () => {
    const cookie = await adminCookie();
    const evil = await app.request('/api/admin/backups/import?confirm=RESTAURER', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'text/plain', Origin: 'https://evil.usson.dev', 'Sec-Fetch-Site': 'same-site' },
      body: 'x',
    });
    expect(evil.status).toBe(403);
    const sameSite = await app.request(`${A()}/assets`, {
      ...json('POST', { kind: 'partner', mime: 'image/png', data: 'aGVsbG8=' }, cookie),
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'Sec-Fetch-Site': 'same-site' },
    });
    expect(sameSite.status).toBe(403);
    const ours = await app.request(`${A()}/assets`, {
      ...json('POST', { kind: 'partner', mime: 'image/png', data: 'aGVsbG8=' }, cookie),
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'https://inscriptions.example.org', 'Sec-Fetch-Site': 'same-origin' },
    });
    expect(ours.status).toBe(201);
  });

  it('sert les images SVG dans un bac à sable et ajoute les en-têtes de sécurité', async () => {
    const cookie = await adminCookie();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    const { id } = await (
      await app.request(`${A()}/assets`, json('POST', { kind: 'partner', mime: 'image/svg+xml', data: Buffer.from(svg).toString('base64') }, cookie))
    ).json();
    const res = await app.request(`/api/assets/${id}`);
    expect(res.headers.get('content-security-policy')).toContain('sandbox');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const page = await app.request(C);
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(page.headers.get('strict-transport-security')).toContain('max-age');
    expect((await app.request('/api/assets/abc')).status).toBe(404);
    expect((await app.request(`${A().replace(/\d+$/, '1e3')}/overview`, { headers: { Cookie: cookie } })).status).toBe(404);
    expect((await app.request('/api/admin/entries/pas-un-uuid/cancel', json('POST', { licence: 'x', notify: false }, cookie))).status).toBe(404);
  });

  it('limite les inscriptions et les renvois de lien par connexion', async () => {
    const from = (ip: string, body: unknown) => ({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify(body),
    });
    for (let i = 0; i < 20; i++) expect((await app.request(`${C}/registrations`, from('203.0.113.7', publicBody()))).status).toBe(201);
    expect((await app.request(`${C}/registrations`, from('203.0.113.7', publicBody()))).status).toBe(429);
    expect((await app.request(`${C}/registrations`, from('203.0.113.8', publicBody()))).status).toBe(201);
    const licence = (await db.select().from(schema.archers))[0]!.licence;
    mailer.sent = [];
    for (let i = 0; i < 5; i++) expect((await app.request(`${C}/registrations/resend`, from(`198.51.100.${i}`, { licence }))).status).toBe(200);
    expect(mailer.sent).toHaveLength(3);
    for (let i = 0; i < 4; i++) await app.request(`${C}/registrations/resend`, from('198.51.100.50', { licence: '000000X' }));
    expect((await app.request(`${C}/registrations/resend`, from('198.51.100.50', { licence: '000000X' }))).status).toBe(200);
    expect((await app.request(`${C}/registrations/resend`, from('198.51.100.50', { licence: '000000X' }))).status).toBe(429);
  });

  it('refuse une licence FFTA connue associée à un autre nom', async () => {
    await db
      .insert(schema.licensees)
      .values({ licence: '765432B', lastName: 'MARTIN', firstName: 'Léa', sex: 'F', birthYear: 2008, club: 'Arc Club', status: 0 });
    const res = await register({ licence: '765432B', lastName: 'Dupont' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('ne correspond pas');
    expect((await register({ licence: '765 432b', lastName: 'Martin', firstName: 'Léa', sex: 'F' })).status).toBe(201);
  });

  it('neutralise les formules dans l’export CSV', async () => {
    await register({ lastName: '=HYPERLINK("https://evil")', phone: '+33612345678' });
    const csv = await (await app.request(`${A()}/export/csv`, { headers: { Cookie: await adminCookie() } })).text();
    expect(csv).toContain(`"'=HYPERLINK(""https://evil"")`);
    expect(csv).not.toMatch(/(^|;)"=/m);
  });
});

describe('commentaire de l’archer', () => {
  it('est enregistré avec l’inscription, modifiable par l’archer et visible des organisateurs', async () => {
    const res = await app.request(`${C}/registrations`, json('POST', { ...publicBody({ lastName: 'Martin' }), comment: '  Arrivée vers 9 h  ' }));
    expect(res.status).toBe(201);
    const { token } = (await res.json()).registrations[0];
    expect(mailer.sent[0]!.text).toContain('Votre commentaire : Arrivée vers 9 h');
    expect(mailer.sent[0]!.html).toContain('Commentaire : Arrivée vers 9 h');
    const mine = await (await app.request(`/api/registrations/${token}`)).json();
    expect(mine).toMatchObject({ comment: 'Arrivée vers 9 h', editable: true });
    expect((await app.request(`/api/registrations/${token}/comment`, json('PUT', { comment: 'Covoiturage avec Riom' }))).status).toBe(200);
    const cookie = await adminCookie();
    const overview = await (await app.request(`${A()}/overview`, { headers: { Cookie: cookie } })).json();
    expect(overview.entries[0].archer.comment).toBe('Covoiturage avec Riom');
    const csv = await (await app.request(`${A()}/export/csv`, { headers: { Cookie: cookie } })).text();
    expect(csv).toContain(`"Commentaire de l'archer"`);
    expect(csv).toContain('"Covoiturage avec Riom"');
    const list = await (await app.request(`${C}/inscrits`)).text();
    expect(list).not.toContain('Covoiturage');
    await db.update(schema.competitions).set({ registrationOpen: false });
    expect((await app.request(`/api/registrations/${token}/comment`, json('PUT', { comment: 'x' }))).status).toBe(403);
  });

  it('est repris dans la notification aux organisateurs', async () => {
    await db.update(schema.competitions).set({ notifyMode: 'each', notifyEmails: 'orga@example.org' });
    await app.request(`${C}/registrations`, json('POST', { ...publicBody(), comment: 'Besoin d’une cible basse' }));
    expect(mailer.sent[1]!.text).toContain('Commentaire : Besoin d’une cible basse');
  });
});

describe('placement manuel', () => {
  const plan = async (cookie: string) => (await app.request(`/api/admin/plan/${departIds[0]}`, { headers: { Cookie: cookie } })).json();
  const move = (cookie: string, entryId: string, butte: number, letter: string) =>
    app.request(`/api/admin/plan/${departIds[0]}/move`, json('POST', { entryId, butte, letter }, cookie));

  it('fige le plan au premier déplacement, échange deux archers et refuse les blasons incompatibles', async () => {
    await register({ lastName: 'Alpha', club: 'Riom' });
    await register({ lastName: 'Beta', club: 'Vichy' });
    await register({ lastName: 'Gamma', club: 'Thiers', weapon: 'CO', ageCategory: 'S1', trispot: true });
    const cookie = await adminCookie();
    const before = await plan(cookie);
    expect(before.manual).toBe(false);
    const where = (p: typeof before, name: string) => {
      for (const b of p.buttes) for (const pos of b.positions) if (pos.name.startsWith(name)) return { butte: b.butte, letter: pos.letter, entryId: pos.entryId };
      return undefined;
    };
    const alpha = where(before, 'ALPHA')!;
    const gamma = where(before, 'GAMMA')!;
    expect((await move(cookie, alpha.entryId, 1, 'A')).status).toBe(200);
    const after = await plan(cookie);
    expect(after.manual).toBe(true);
    expect(where(after, 'ALPHA')).toMatchObject({ butte: 1, letter: 'A' });
    expect(where(after, 'GAMMA')).toMatchObject({ butte: gamma.butte, letter: gamma.letter });
    const refused = await move(cookie, gamma.entryId, 1, 'C');
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toContain('moitié gauche');
    const beta = where(after, 'BETA')!;
    expect((await move(cookie, beta.entryId, 1, 'A')).status).toBe(200);
    const swapped = await plan(cookie);
    expect(where(swapped, 'BETA')).toMatchObject({ butte: 1, letter: 'A' });
    expect(where(swapped, 'ALPHA')).toMatchObject({ butte: beta.butte, letter: beta.letter });
    expect((await move(cookie, beta.entryId, 99, 'A')).status).toBe(400);
  });

  it('ajoute les nouveaux inscrits sans déplacer les autres, et revient au placement automatique', async () => {
    await register({ lastName: 'Alpha', club: 'Riom' });
    const cookie = await adminCookie();
    const first = await plan(cookie);
    const alpha = first.buttes[0].positions[0];
    await move(cookie, alpha.entryId, 7, 'D');
    await register({ lastName: 'Delta', club: 'Vichy' });
    const pinned = (await db.select().from(schema.entries)).filter((e) => e.butte !== null);
    expect(pinned).toHaveLength(2);
    const now = await plan(cookie);
    const seven = now.buttes.find((b: { butte: number }) => b.butte === 7);
    expect(seven.positions.map((p: { name: string }) => p.name).sort()).toEqual(['ALPHA Jean', 'DELTA Jean']);
    const ianseo = await (await app.request(`${A()}/export/ianseo`, { headers: { Cookie: cookie } })).text();
    expect(ianseo).toContain('7D');
    const reset = await app.request(`/api/admin/plan/${departIds[0]}/manual`, json('DELETE', undefined, cookie));
    expect((await reset.json()).manual).toBe(false);
    expect((await db.select().from(schema.entries)).every((e) => e.butte === null)).toBe(true);
  });

  it('est réservé aux administrateurs', async () => {
    const reg = await (await register()).json();
    const entry = (await db.select().from(schema.entries))[0]!;
    expect((await app.request(`/api/admin/plan/${departIds[0]}/move`, json('POST', { entryId: entry.id, butte: 1, letter: 'A' }))).status).toBe(401);
    expect(reg.token).toBeTruthy();
  });
});

describe('greffe', () => {
  const sync = (cookie: string, ops: unknown[]) => app.request(`${A()}/greffe/sync`, json('POST', { ops }, cookie));

  it('donne pour chaque archer ce que la FFTA connaît de sa licence, une fois la base importée', async () => {
    await register({ licence: '555001A', lastName: 'Connu' });
    await register({ licence: '555002B', lastName: 'Inconnu' });
    const cookie = await adminCookie();
    const before = await (await app.request(`${A()}/greffe`, { headers: { Cookie: cookie } })).json();
    expect(before.archers.every((a: { ffta: unknown }) => a.ffta === null)).toBe(true);
    const base = deflateSync(
      Buffer.from(JSON.stringify([{ Id: '555001A', FamilyName: 'CONNU', GivenName: 'Anne', Gender: 'W', BirthDate: '1990-05-06', CountryName: 'Club FFTA', Status: 0 }])),
    );
    await app.request('/api/admin/licensees', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: cookie }, body: base });
    const data = await (await app.request(`${A()}/greffe`, { headers: { Cookie: cookie } })).json();
    const by = (name: string) => data.archers.find((a: { lastName: string }) => a.lastName === name).ffta;
    expect(by('Connu')).toMatchObject({ state: 'verified', lastName: 'CONNU', firstName: 'Anne', club: 'Club FFTA', birthYear: 1990 });
    expect(by('Inconnu')).toEqual({ state: 'unknown' });
  });

  it('pointe, encaisse au tarif de la catégorie et garde la dernière action', async () => {
    const adult = await (await register({ lastName: 'Adulte', departIds: [departIds[0], departIds[1]] })).json();
    await register({ lastName: 'Jeune', ageCategory: 'U15', weapon: 'CL' });
    const cookie = await adminCookie();
    const data = await (await app.request(`${A()}/greffe`, { headers: { Cookie: cookie } })).json();
    expect(data.entries).toHaveLength(3);
    const adultArcher = data.archers.find((a: { lastName: string }) => a.lastName === 'Adulte');
    expect(adultArcher.price).toBe(1000);
    expect(JSON.stringify(data)).not.toContain(adult.token);
    const [first, second] = data.entries.filter((e: { archerId: string }) => e.archerId === adultArcher.id);
    const young = data.entries.find((e: { archerId: string }) => e.archerId !== adultArcher.id);
    const t = (s: number) => new Date(Date.now() - 60_000 + s * 1000).toISOString();
    const res = await sync(cookie, [
      { entryId: first.id, kind: 'present', value: true, at: t(1) },
      { entryId: first.id, kind: 'paid', value: { method: 'especes' }, at: t(1) },
      { entryId: second.id, kind: 'paid', value: { method: 'especes' }, at: t(1) },
      { entryId: young.id, kind: 'paid', value: { method: 'offert' }, at: t(2) },
      { entryId: young.id, kind: 'present', value: true, at: t(3) },
      { entryId: young.id, kind: 'present', value: false, at: t(0) },
    ]);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.entries.find((e: { id: string }) => e.id === young.id).presentAt).not.toBeNull();
    expect(body.data.finance).toMatchObject({ entries: 3, present: 2, absent: 1, expected: 2700, collected: 2000, remaining: 0 });
    expect(body.data.finance.byMethod).toEqual({ especes: { count: 2, amount: 2000 }, offert: { count: 1, amount: 0 } });
    expect((await (await sync(cookie, [{ entryId: first.id, kind: 'paid', value: null, at: t(0) }])).json()).ignored).toBe(1);
    expect((await (await sync(cookie, [{ entryId: first.id, kind: 'paid', value: null, at: t(5) }])).json()).data.finance.collected).toBe(1000);
    const overview = await (await app.request(`${A()}/overview`, { headers: { Cookie: cookie } })).json();
    expect(overview.finance.collected).toBe(1000);
    const csv = await (await app.request(`${A()}/export/tresorier`, { headers: { Cookie: cookie } })).text();
    expect(csv).toContain('"Adulte";"Jean"');
    expect(csv).toContain('"Total encaissé";"10,00"');
    expect(csv).toContain('"dont Espèces";"10,00";"1 paiement(s)"');
  });

  it('refuse un moyen de paiement inconnu, une date invalide et les requêtes non connectées', async () => {
    await register();
    const cookie = await adminCookie();
    const entry = (await db.select().from(schema.entries))[0]!;
    expect((await sync(cookie, [{ entryId: entry.id, kind: 'paid', value: { method: 'bitcoin' }, at: new Date().toISOString() }])).status).toBe(400);
    expect((await sync(cookie, [{ entryId: entry.id, kind: 'present', value: true, at: 'hier' }])).status).toBe(400);
    expect((await app.request(`${A()}/greffe`)).status).toBe(401);
    expect((await app.request(`${A()}/greffe/sync`, json('POST', { ops: [] }))).status).toBe(401);
  });

  it('ne sert plus de QR code et n’en met plus dans les emails', async () => {
    const reg = await (await register()).json();
    expect((await app.request(`/api/registrations/${reg.token}/qr.png`)).status).toBe(404);
    expect(mailer.sent[0]!.html).not.toContain('qr.png');
    expect(JSON.stringify(await (await app.request(`${A()}/greffe`, { headers: { Cookie: await adminCookie() } })).json())).not.toContain(reg.token);
  });

  it('garde le bilan financier à l’archivage sans le publier dans l’historique', async () => {
    await register();
    const cookie = await adminCookie();
    const entry = (await db.select().from(schema.entries))[0]!;
    await sync(cookie, [{ entryId: entry.id, kind: 'paid', value: { method: 'cb' }, at: new Date().toISOString() }]);
    const archived = await (await app.request(`${A()}/archive`, json('POST', { confirm: 'ARCHIVER' }, cookie))).json();
    expect(archived.stats.finance).toMatchObject({ collected: 1000, byMethod: { cb: { count: 1, amount: 1000 } } });
    expect(JSON.stringify(await (await app.request('/api/public')).json())).not.toContain('collected');
  });
});
