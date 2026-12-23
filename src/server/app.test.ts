import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { deflateSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { schema, seed, type Db } from './db';
import { MemoryMailer } from './mailer';

let db: Db;
let mailer: MemoryMailer;
let app: ReturnType<typeof createApp>;
let departIds: number[];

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

const register = async (overrides: Record<string, unknown> = {}) => app.request('/api/registrations', json('POST', registration(overrides)));

const adminCookie = async () => {
  const res = await app.request('/api/admin/login', json('POST', { password: 'secret' }));
  expect(res.status).toBe(200);
  return res.headers.get('set-cookie')!.split(';')[0]!;
};

beforeEach(async () => {
  const pg = new PGlite();
  db = drizzle(pg, { schema }) as unknown as Db;
  await migrate(drizzle(pg), { migrationsFolder: 'drizzle' });
  await seed(db);
  await db.update(schema.settings).set({ registrationOpen: true });
  departIds = (await db.select().from(schema.departs)).sort((a, b) => a.position - b.position).map((d) => d.id);
  mailer = new MemoryMailer();
  app = createApp({ db, mailer, config });
});

describe('inscriptions', () => {
  it('refuse quand les inscriptions sont fermées', async () => {
    await db.update(schema.settings).set({ registrationOpen: false });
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
  });

  it('refuse une catégorie qui n’existe pas pour l’arme', async () => {
    expect((await register({ weapon: 'CO', ageCategory: 'U11' })).status).toBe(400);
  });

  it('refuse une licence déjà inscrite', async () => {
    await register({ licence: '999999Z' });
    expect((await register({ licence: '999 999z' })).status).toBe(409);
  });

  it('met en liste d’attente quand le blason ne rentre plus, puis promeut à l’annulation', async () => {
    await db.update(schema.departs).set({ buttes: 1 }).where(eq(schema.departs.id, departIds[0]!));
    const tokens: string[] = [];
    for (let i = 0; i < 4; i++) tokens.push((await (await register({ club: `Club ${i}` })).json()).token);
    const fifth = await (await register({ lastName: 'Attente', email: 'attente@example.org' })).json();
    expect(fifth.archer.entries[0].status).toBe('waiting');
    const child = await (await register({ ageCategory: 'U11', email: 'enfant@example.org' })).json();
    expect(child.archer.entries[0].status).toBe('waiting');

    const pub = await (await app.request('/api/public')).json();
    expect(pub.departs[0].remaining['40']).toBe(0);
    expect(pub.departs[0].waiting).toBe(2);

    mailer.sent = [];
    const cancel = await app.request(`/api/registrations/${tokens[0]}/departs/${departIds[0]}`, { method: 'DELETE' });
    expect(cancel.status).toBe(200);
    const after = await (await app.request(`/api/registrations/${fifth.token}`)).json();
    expect(after.entries[0].status).toBe('confirmed');
    const stillWaiting = await (await app.request(`/api/registrations/${child.token}`)).json();
    expect(stillWaiting.entries[0].status).toBe('waiting');
    expect(mailer.sent.map((m) => m.to)).toEqual(['attente@example.org']);
  });

  it('permet d’ajouter un départ depuis le lien personnel', async () => {
    const { token } = await (await register()).json();
    const res = await app.request(`/api/registrations/${token}/departs/${departIds[1]}`, { method: 'POST' });
    const body = await res.json();
    expect(body.entries.map((e: { departId: number }) => e.departId)).toEqual([departIds[0], departIds[1]]);
  });

  it('renvoie le lien sans révéler si la licence existe', async () => {
    await register({ licence: '123456A', email: 'moi@example.org' });
    const known = await app.request('/api/registrations/resend', json('POST', { licence: '123456A' }));
    const unknown = await app.request('/api/registrations/resend', json('POST', { licence: '000000X' }));
    expect(await known.json()).toEqual(await unknown.json());
    expect(mailer.sent.at(-1)!.to).toBe('moi@example.org');
  });
});

describe('mandat', () => {
  it('ferme les inscriptions après la date limite', async () => {
    await db.update(schema.settings).set({ registrationDeadline: '2020-01-01' });
    expect((await register()).status).toBe(403);
    const pub = await (await app.request('/api/public')).json();
    expect(pub.settings.registrationOpen).toBe(false);
  });

  it('refuse une catégorie exclue du concours', async () => {
    await db.update(schema.settings).set({ excludedCategories: 'U11' });
    const res = await register({ ageCategory: 'U11' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("n'est pas ouverte");
  });

  it('publie les horaires, la capacité et les logos', async () => {
    const cookie = await adminCookie();
    await app.request(
      `/api/admin/departs/${departIds[0]}`,
      json('PUT', { label: 'Départ 1', buttes: 15, position: 1, day: 'Samedi', greffe: '13h15', warmup: '13h45', results: '18h30' }, cookie),
    );
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const upload = await app.request('/api/admin/assets', json('POST', { kind: 'header-left', mime: 'image/png', data: png.toString('base64') }, cookie));
    expect(upload.status).toBe(201);
    const { id } = await upload.json();
    const pub = await (await app.request('/api/public')).json();
    expect(pub.departs[0]).toMatchObject({ day: 'Samedi', greffe: '13h15', warmup: '13h45', results: '18h30', capacity: 60 });
    expect(pub.assets).toEqual([{ id, kind: 'header-left', position: expect.any(Number) }]);
    const image = await app.request(`/api/assets/${id}`);
    expect(image.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await image.arrayBuffer()).equals(png)).toBe(true);
    expect((await app.request('/api/admin/assets', json('POST', { kind: 'partner', mime: 'image/png', data: 'x' }))).status).toBe(401);
  });
});

describe('ajout manuel', () => {
  const manual = (overrides: Record<string, unknown> = {}) => ({ ...registration(overrides), consent: undefined, email: '', ...overrides });

  it('inscrit sans email, inscriptions fermées et catégorie fermée, sans envoyer d’email', async () => {
    await db.update(schema.settings).set({ registrationOpen: false, excludedCategories: 'U11' });
    const cookie = await adminCookie();
    const res = await app.request('/api/admin/registrations', json('POST', manual({ ageCategory: 'U11' }), cookie));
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
    const waiting = await (await app.request('/api/admin/registrations', json('POST', manual({ licence: '500000A' }), cookie))).json();
    expect(waiting.archer.entries[0].status).toBe('waiting');
    const forced = await (await app.request('/api/admin/registrations', json('POST', manual({ licence: '500000A', force: true }), cookie))).json();
    expect(forced.existing).toBe(true);
    expect(forced.archer.entries[0].status).toBe('confirmed');
    const plan = await (await app.request(`/api/admin/plan/${departIds[0]}`, { headers: { Cookie: cookie } })).json();
    expect(plan.overflow).toBe(true);
  });

  it('ajoute un départ à une licence déjà inscrite et peut envoyer la confirmation', async () => {
    await register({ licence: '600000B', email: 'deja@example.org' });
    mailer.sent = [];
    const cookie = await adminCookie();
    const res = await app.request('/api/admin/registrations', json('POST', manual({ licence: '600000B', departIds: [departIds[2]], sendEmail: true }), cookie));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.archer.entries.map((e: { departId: number }) => e.departId)).toEqual([departIds[0], departIds[2]]);
    expect(mailer.sent.map((m) => m.to)).toEqual(['deja@example.org']);
  });

  it('est réservé à l’administration', async () => {
    expect((await app.request('/api/admin/registrations', json('POST', manual()))).status).toBe(401);
  });
});

describe('administration', () => {
  it('protège les routes par mot de passe', async () => {
    expect((await app.request('/api/admin/overview')).status).toBe(401);
    expect((await app.request('/api/admin/login', json('POST', { password: 'faux' }))).status).toBe(401);
    const cookie = await adminCookie();
    expect((await app.request('/api/admin/overview', { headers: { Cookie: cookie } })).status).toBe(200);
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
    const text = await (await app.request('/api/admin/export/ianseo', { headers: { Cookie: cookie } })).text();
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
    app.request('/api/licence-lookup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `198.51.100.9, ${ip}` }, body: JSON.stringify(body) });

  it("réserve l'import à l'administration et annonce la recherche une fois la base importée", async () => {
    expect((await app.request('/api/admin/licensees', { method: 'POST', body: ffta })).status).toBe(401);
    expect((await (await app.request('/api/public')).json()).settings.licenceLookup).toBe(false);
    const cookie = await adminCookie();
    const res = await upload(cookie);
    expect(res.status).toBe(200);
    expect((await res.json()).count).toBe(2);
    expect((await (await app.request('/api/admin/licensees', json('GET', undefined, cookie))).json()).count).toBe(2);
    expect((await (await app.request('/api/public')).json()).settings.licenceLookup).toBe(true);
  });

  it('complète le formulaire seulement avec la licence et le nom exacts, sans la date de naissance', async () => {
    await upload(await adminCookie());
    await db.update(schema.settings).set({ registrationDeadline: '2026-11-15' });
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
    const before = await (await app.request('/api/admin/overview', json('GET', undefined, cookie))).json();
    expect(before.entries.every((e: { archer: { licenceCheck: unknown } }) => e.archer.licenceCheck === null)).toBe(true);
    await upload(cookie);
    await db.update(schema.settings).set({ registrationDeadline: '2026-11-15' });
    const after = await (await app.request('/api/admin/overview', json('GET', undefined, cookie))).json();
    const checks = Object.fromEntries(after.entries.map((e: { archer: { licence: string; licenceCheck: unknown } }) => [e.archer.licence, e.archer.licenceCheck]));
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
    expect((await (await app.request('/api/public')).json()).settings.licenceLookup).toBe(false);
    await upload(cookie);
    expect((await app.request('/api/admin/registrations', json('DELETE', { confirm: 'SUPPRIMER' }, cookie))).status).toBe(200);
    expect(await db.select().from(schema.licensees)).toHaveLength(0);
    expect((await db.select().from(schema.settings))[0]!.licenseesImportedAt).toBeNull();
  });

  it('refuse un fichier qui n’est pas la base FFTA', async () => {
    const res = await app.request('/api/admin/licensees', { method: 'POST', headers: { Cookie: await adminCookie() }, body: '<html></html>' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Fichier illisible/);
  });
});
