import { randomBytes } from 'node:crypto';
import { zValidator as baseValidator } from '@hono/zod-validator';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { AGE_CATEGORIES, faceFor, isValidCombination, normalizeLicence, trispotAllowed, type Weapon } from '../shared/categories';
import { ianseoImport } from '../shared/ianseo';
import { allowedCategories, ARCHERS_PER_BUTTE, deadlinePassed } from '../shared/mandat';
import { adminAuth, type AuthConfig } from './auth';
import type { Db } from './db';
import { archers, assets, departs, entries, settings, type Archer, type Settings } from './db/schema';
import { confirmationMail, linkMail, promotionMail } from './emails';
import type { Mail, Mailer } from './mailer';
import { addEntry, archerFace, cancelEntry, departPlan, departSummaries, HttpError, ianseoEntries, promoteWaiting, type EntryWithArcher } from './registrations';

export type AppConfig = AuthConfig;

z.config(z.locales.fr());

const zValidator = <T extends z.ZodType>(target: 'json', schema: T) =>
  baseValidator(target, schema, (result, c) => {
    if (!result.success) {
      const issue = result.error.issues[0];
      const field = issue?.path.join('.');
      return c.json({ error: field ? `${field} : ${issue?.message}` : (issue?.message ?? 'Requête invalide') }, 400);
    }
  });

const registrationSchema = z
  .object({
    licence: z.string().trim().min(4).max(12),
    lastName: z.string().trim().min(1).max(80),
    firstName: z.string().trim().min(1).max(80),
    sex: z.enum(['F', 'H']),
    club: z.string().trim().min(2).max(120),
    weapon: z.enum(['CL', 'CO', 'BB']),
    ageCategory: z.enum(AGE_CATEGORIES.map((c) => c.code) as [string, ...string[]]),
    trispot: z.boolean().default(false),
    email: z.email().max(200),
    phone: z.string().trim().max(30).default(''),
    departIds: z.array(z.number().int()).min(1).max(10),
    consent: z.literal(true),
    website: z.string().max(0).optional(),
  })
  .refine((r) => isValidCombination(r.weapon as Weapon, r.ageCategory), { message: "Cette catégorie n'existe pas pour cette arme" });

const settingsSchema = z.object({
  name: z.string().trim().min(1).max(200),
  location: z.string().trim().max(200),
  dates: z.string().trim().max(200),
  info: z.string().trim().max(4000),
  registrationOpen: z.boolean(),
  priceYouth: z.number().int().min(0).nullable(),
  priceAdult: z.number().int().min(0).nullable(),
  priceBeginner: z.number().int().min(0).nullable(),
  organizer: z.string().trim().max(200),
  coordinates: z.string().trim().max(100),
  referees: z.string().trim().max(300),
  highlight: z.string().trim().max(1000),
  registrationDeadline: z.iso.date().nullable(),
  shootingStart: z.string().trim().max(200),
  payments: z.string().trim().max(200),
  rewards: z.string().trim().max(4000),
  teams: z.string().trim().max(1000),
  excludedCategories: z.string().trim().max(200),
  closing: z.string().trim().max(500),
});

const departSchema = z.object({
  label: z.string().trim().min(1).max(100),
  buttes: z.number().int().min(1).max(100),
  position: z.number().int().min(1).max(20),
  day: z.string().trim().max(50).default(''),
  greffe: z.string().trim().max(50).default(''),
  warmup: z.string().trim().max(50).default(''),
  results: z.string().trim().max(50).default(''),
});

const assetSchema = z.object({
  kind: z.enum(['header-left', 'header-right', 'partner']),
  mime: z.enum(['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp']),
  data: z.base64().max(1_400_000),
});

const adminRegistrationSchema = z
  .object({
    licence: z.string().trim().min(4).max(12),
    lastName: z.string().trim().min(1).max(80),
    firstName: z.string().trim().min(1).max(80),
    sex: z.enum(['F', 'H']),
    club: z.string().trim().min(2).max(120),
    weapon: z.enum(['CL', 'CO', 'BB']),
    ageCategory: z.enum(AGE_CATEGORIES.map((c) => c.code) as [string, ...string[]]),
    trispot: z.boolean().default(false),
    email: z.union([z.email().max(200), z.literal('')]).default(''),
    phone: z.string().trim().max(30).default(''),
    departIds: z.array(z.number().int()).min(1).max(10),
    force: z.boolean().default(false),
    sendEmail: z.boolean().default(false),
  })
  .refine((r) => isValidCombination(r.weapon as Weapon, r.ageCategory), { message: "Cette catégorie n'existe pas pour cette arme" });

const isOpen = (s: Settings) => s.registrationOpen && !deadlinePassed(s.registrationDeadline);

export function createApp({ db, mailer, config }: { db: Db; mailer: Mailer; config: AppConfig }) {
  const app = new Hono();

  const send = async (mails: Mail[]) => {
    for (const mail of mails.filter((m) => m.to)) {
      try {
        await mailer.send(mail);
      } catch (err) {
        console.error(`Envoi de l'email à ${mail.to} impossible`, err);
      }
    }
  };

  const getSettings = async (): Promise<Settings> => {
    const [row] = await db.select().from(settings).where(eq(settings.id, 1));
    if (!row) throw new Error('Paramètres absents : la base n’a pas été initialisée');
    return row;
  };

  const archerEntries = async (archerId: string) =>
    db
      .select({ entry: entries, depart: departs })
      .from(entries)
      .innerJoin(departs, eq(entries.departId, departs.id))
      .where(eq(entries.archerId, archerId))
      .orderBy(asc(departs.position));

  const promotionMails = async (promoted: EntryWithArcher[]) => {
    const s = await getSettings();
    const list = await db.select().from(departs);
    return promoted.map(({ entry, archer }) => promotionMail(s, archer, list.find((d) => d.id === entry.departId)!, config.publicUrl));
  };

  const publicArcher = async (archer: Archer) => ({
    licence: archer.licence,
    lastName: archer.lastName,
    firstName: archer.firstName,
    sex: archer.sex,
    club: archer.club,
    weapon: archer.weapon,
    ageCategory: archer.ageCategory,
    trispot: archer.trispot,
    face: archerFace(archer),
    email: archer.email,
    entries: (await archerEntries(archer.id)).map(({ entry, depart }) => ({ departId: depart.id, label: depart.label, status: entry.status })),
  });

  const findByToken = async (token: string) => {
    const [archer] = await db.select().from(archers).where(eq(archers.token, token));
    if (!archer) throw new HttpError(404, 'Inscription introuvable');
    return archer;
  };

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: 'Erreur interne' }, 500);
  });

  app.get('/api/public', async (c) => {
    const s = await getSettings();
    return c.json({
      settings: {
        name: s.name,
        location: s.location,
        dates: s.dates,
        info: s.info,
        registrationOpen: isOpen(s),
        prices: { youth: s.priceYouth, adult: s.priceAdult, beginner: s.priceBeginner },
        organizer: s.organizer,
        coordinates: s.coordinates,
        referees: s.referees,
        highlight: s.highlight,
        registrationDeadline: s.registrationDeadline,
        shootingStart: s.shootingStart,
        payments: s.payments,
        rewards: s.rewards,
        teams: s.teams,
        excludedCategories: s.excludedCategories,
        closing: s.closing,
      },
      departs: (await departSummaries(db)).map(({ id, label, remaining, waiting, buttes, day, greffe, warmup, results }) => ({
        id,
        label,
        remaining,
        waiting,
        capacity: buttes * ARCHERS_PER_BUTTE,
        day,
        greffe,
        warmup,
        results,
      })),
      assets: await db
        .select({ id: assets.id, kind: assets.kind, position: assets.position })
        .from(assets)
        .orderBy(asc(assets.kind), asc(assets.position), asc(assets.id)),
    });
  });

  app.get('/api/assets/:id', async (c) => {
    const [asset] = await db.select().from(assets).where(eq(assets.id, Number(c.req.param('id'))));
    if (!asset) throw new HttpError(404, 'Image introuvable');
    c.header('Content-Type', asset.mime);
    c.header('Cache-Control', 'public, max-age=3600');
    return c.body(Buffer.from(asset.data, 'base64'));
  });

  app.post('/api/registrations', zValidator('json', registrationSchema), async (c) => {
    const body = c.req.valid('json');
    if (body.website) return c.json({ error: 'Requête refusée' }, 400);
    const s = await getSettings();
    if (!isOpen(s)) throw new HttpError(403, 'Les inscriptions sont fermées');
    if (!allowedCategories(s.excludedCategories).some((cat) => cat.code === body.ageCategory)) {
      throw new HttpError(400, "Cette catégorie n'est pas ouverte pour ce concours");
    }
    const licence = normalizeLicence(body.licence);
    const [already] = await db.select().from(archers).where(eq(archers.licence, licence));
    if (already) {
      throw new HttpError(409, 'Cette licence est déjà inscrite. Utilisez le lien reçu par email pour modifier votre inscription, ou demandez à le recevoir à nouveau.');
    }
    const trispot = body.trispot && trispotAllowed(body.weapon as Weapon, body.ageCategory);
    faceFor(body.weapon as Weapon, body.ageCategory, trispot);
    const archer = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(archers)
        .values({
          token: randomBytes(24).toString('base64url'),
          licence,
          lastName: body.lastName,
          firstName: body.firstName,
          sex: body.sex,
          club: body.club,
          weapon: body.weapon,
          ageCategory: body.ageCategory,
          trispot,
          email: body.email.toLowerCase(),
          phone: body.phone,
        })
        .returning();
      for (const departId of [...new Set(body.departIds)]) await addEntry(tx, created!, departId);
      return created!;
    });
    await send([confirmationMail(s, archer, await archerEntries(archer.id), config.publicUrl)]);
    return c.json({ token: archer.token, archer: await publicArcher(archer) }, 201);
  });

  app.post('/api/registrations/resend', zValidator('json', z.object({ licence: z.string().trim().min(4).max(12) })), async (c) => {
    const [archer] = await db.select().from(archers).where(eq(archers.licence, normalizeLicence(c.req.valid('json').licence)));
    if (archer) await send([linkMail(await getSettings(), archer, config.publicUrl)]);
    return c.json({ ok: true });
  });

  app.get('/api/registrations/:token', async (c) => {
    return c.json(await publicArcher(await findByToken(c.req.param('token'))));
  });

  app.post('/api/registrations/:token/departs/:departId', async (c) => {
    const archer = await findByToken(c.req.param('token'));
    const s = await getSettings();
    if (!isOpen(s)) throw new HttpError(403, 'Les inscriptions sont fermées');
    await db.transaction((tx) => addEntry(tx, archer, Number(c.req.param('departId'))));
    await send([confirmationMail(s, archer, await archerEntries(archer.id), config.publicUrl)]);
    return c.json(await publicArcher(archer));
  });

  app.delete('/api/registrations/:token/departs/:departId', async (c) => {
    const archer = await findByToken(c.req.param('token'));
    const [entry] = await db
      .select()
      .from(entries)
      .where(and(eq(entries.archerId, archer.id), eq(entries.departId, Number(c.req.param('departId')))));
    if (!entry) throw new HttpError(404, 'Inscription introuvable pour ce départ');
    const promoted = await db.transaction((tx) => cancelEntry(tx, entry));
    await send(await promotionMails(promoted));
    return c.json(await publicArcher(archer));
  });

  const auth = adminAuth(config);
  app.use('/api/admin/*', auth.requireAdmin);
  app.route('/', auth.routes);

  app.get('/api/admin/overview', async (c) => {
    const rows = await db
      .select({ entry: entries, archer: archers })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .where(ne(entries.status, 'cancelled'))
      .orderBy(asc(entries.createdAt));
    return c.json({
      settings: await getSettings(),
      departs: await departSummaries(db),
      entries: rows.map(({ entry, archer }) => ({
        id: entry.id,
        departId: entry.departId,
        status: entry.status,
        createdAt: entry.createdAt,
        archer: {
          id: archer.id,
          licence: archer.licence,
          lastName: archer.lastName,
          firstName: archer.firstName,
          sex: archer.sex,
          club: archer.club,
          weapon: archer.weapon,
          ageCategory: archer.ageCategory,
          face: archerFace(archer),
          email: archer.email,
          phone: archer.phone,
        },
      })),
    });
  });

  app.put('/api/admin/settings', zValidator('json', settingsSchema), async (c) => {
    await db.update(settings).set(c.req.valid('json')).where(eq(settings.id, 1));
    return c.json(await getSettings());
  });

  app.post('/api/admin/registrations', zValidator('json', adminRegistrationSchema), async (c) => {
    const body = c.req.valid('json');
    const licence = normalizeLicence(body.licence);
    const [existing] = await db.select().from(archers).where(eq(archers.licence, licence));
    const archer = await db.transaction(async (tx) => {
      let target = existing;
      if (!target) {
        const [created] = await tx
          .insert(archers)
          .values({
            token: randomBytes(24).toString('base64url'),
            licence,
            lastName: body.lastName,
            firstName: body.firstName,
            sex: body.sex,
            club: body.club,
            weapon: body.weapon,
            ageCategory: body.ageCategory,
            trispot: body.trispot && trispotAllowed(body.weapon as Weapon, body.ageCategory),
            email: body.email.toLowerCase(),
            phone: body.phone,
          })
          .returning();
        target = created!;
      }
      for (const departId of [...new Set(body.departIds)]) await addEntry(tx, target, departId, { force: body.force });
      return target;
    });
    if (body.sendEmail) await send([confirmationMail(await getSettings(), archer, await archerEntries(archer.id), config.publicUrl)]);
    return c.json({ existing: Boolean(existing), archer: await publicArcher(archer) }, existing ? 200 : 201);
  });

  app.post('/api/admin/assets', zValidator('json', assetSchema), async (c) => {
    const body = c.req.valid('json');
    const [created] = await db.insert(assets).values({ ...body, position: Date.now() % 1_000_000_000 }).returning({ id: assets.id });
    return c.json(created, 201);
  });

  app.delete('/api/admin/assets/:id', async (c) => {
    await db.delete(assets).where(eq(assets.id, Number(c.req.param('id'))));
    return c.json({ ok: true });
  });

  app.post('/api/admin/departs', zValidator('json', departSchema), async (c) => {
    const [created] = await db.insert(departs).values(c.req.valid('json')).returning();
    return c.json(created, 201);
  });

  app.put('/api/admin/departs/:id', zValidator('json', departSchema), async (c) => {
    const id = Number(c.req.param('id'));
    const promoted = await db.transaction(async (tx) => {
      await tx.update(departs).set(c.req.valid('json')).where(eq(departs.id, id));
      return promoteWaiting(tx, id);
    });
    await send(await promotionMails(promoted));
    return c.json({ promoted: promoted.length });
  });

  app.delete('/api/admin/departs/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const [used] = await db
      .select()
      .from(entries)
      .where(and(eq(entries.departId, id), inArray(entries.status, ['confirmed', 'waiting'])));
    if (used) throw new HttpError(409, 'Ce départ a des inscrits : annulez-les avant de le supprimer');
    await db.delete(departs).where(eq(departs.id, id));
    return c.json({ ok: true });
  });

  app.delete('/api/admin/entries/:id', async (c) => {
    const [entry] = await db.select().from(entries).where(eq(entries.id, c.req.param('id')));
    if (!entry) throw new HttpError(404, 'Inscription introuvable');
    const promoted = await db.transaction((tx) => cancelEntry(tx, entry));
    await send(await promotionMails(promoted));
    return c.json({ promoted: promoted.length });
  });

  app.get('/api/admin/plan/:departId', async (c) => {
    return c.json(await departPlan(db, Number(c.req.param('departId'))));
  });

  app.get('/api/admin/export/ianseo', async (c) => {
    c.header('Content-Type', 'text/plain; charset=utf-8');
    c.header('Content-Disposition', 'attachment; filename="ianseo-inscriptions.txt"');
    const sessions = (await db.select().from(departs).orderBy(asc(departs.position))).map((d) => ({ session: d.position, label: d.label, targets: d.buttes }));
    return c.body(ianseoImport(await ianseoEntries(db), sessions));
  });

  app.get('/api/admin/export/csv', async (c) => {
    const rows = await db
      .select({ entry: entries, archer: archers, depart: departs })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .innerJoin(departs, eq(entries.departId, departs.id))
      .where(ne(entries.status, 'cancelled'))
      .orderBy(asc(departs.position), asc(archers.lastName));
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const header = ['Départ', 'Statut', 'Licence', 'Nom', 'Prénom', 'Sexe', 'Club', 'Arme', 'Catégorie', 'Blason', 'Email', 'Téléphone', 'Inscrit le'];
    const lines = rows.map(({ entry, archer, depart }) =>
      [
        depart.label,
        entry.status === 'confirmed' ? 'Inscrit' : "Liste d'attente",
        archer.licence,
        archer.lastName,
        archer.firstName,
        archer.sex,
        archer.club,
        archer.weapon,
        archer.ageCategory,
        archerFace(archer),
        archer.email,
        archer.phone,
        entry.createdAt.toISOString(),
      ]
        .map(cell)
        .join(';'),
    );
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', 'attachment; filename="inscriptions.csv"');
    return c.body('﻿' + [header.map(cell).join(';'), ...lines].join('\r\n') + '\r\n');
  });

  app.delete('/api/admin/registrations', zValidator('json', z.object({ confirm: z.literal('SUPPRIMER') })), async (c) => {
    await db.delete(archers);
    return c.json({ ok: true });
  });

  return app;
}
