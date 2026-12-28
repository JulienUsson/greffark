import { randomBytes } from 'node:crypto';
import { zValidator as baseValidator } from '@hono/zod-validator';
import { and, asc, count, desc, eq, inArray, isNull, like, ne } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { AGE_CATEGORIES, faceFor, isValidCombination, normalizeLicence, trispotAllowed, type Weapon } from '../shared/categories';
import { ianseoImport } from '../shared/ianseo';
import { ianseoCompetition } from './ianseoCompetition';
import { AGE_CODES, canParticipate, ageCategoryFor, checkLicence, sameName, seasonYear } from '../shared/licence';
import { allowedCategories, ARCHERS_PER_BUTTE, cityOf, deadlinePassed, needsReview, parisToday, splitList, toTimeInput } from '../shared/mandat';
import { PAYMENT_CODES, paymentLabel } from '../shared/greffe';
import { computeStats, slugify } from '../shared/stats';
import { adminAuth, type AuthConfig } from './auth';
import { backupName, createBackup, describeBackup, dumpDatabase, listBackups, restoreDatabase, type BackupStore } from './backups';
import type { Db } from './db';
import { DEFAULT_DEPARTS } from './db';
import { archers, assets, competitions, departs, entries, licensees, settings, type Archer, type Competition } from './db/schema';
import { cancellationMail, confirmationMail, groupConfirmationMail, linkMail, organizerMail, reviewedMail, type OrganizerEvent } from './emails';
import { applyGreffeOps, competitionFinance, greffeData } from './greffe';
import { competitionFill } from './notifications';
import { promotionMails as buildPromotionMails } from './waitlist';
import { parseFftaFile } from './licensees';
import type { Mail, Mailer } from './mailer';
import {
  addEntry,
  archerFace,
  acceptOffer,
  confirmEntry,
  cancelEntry,
  competitionTargets,
  departPlan,
  moveInPlan,
  resetPlan,
  departSummaries,
  HttpError,
  ianseoEntries,
  promoteWaiting,
  type EntryWithArcher,
} from './registrations';
import { healthCheck } from './health';
import { searchLicensees } from './licenseeSearch';

export type AppConfig = AuthConfig;

z.config(z.locales.fr());

const zValidator = <T extends z.ZodType, K extends 'json' | 'query'>(target: K, schema: T) =>
  baseValidator(target, schema, (result, c) => {
    if (!result.success) {
      const issue = result.error.issues[0];
      const field = issue?.path.join('.');
      return c.json({ error: field ? `${field} : ${issue?.message}` : (issue?.message ?? 'Requête invalide') }, 400);
    }
  });

const archerSchema = z
  .object({
    licence: z.string().trim().min(4).max(12),
    lastName: z.string().trim().min(1).max(80),
    firstName: z.string().trim().min(1).max(80),
    sex: z.enum(['F', 'H']),
    club: z.string().trim().min(2).max(120),
    weapon: z.enum(['CL', 'CO', 'BB']),
    ageCategory: z.enum(AGE_CATEGORIES.map((c) => c.code) as [string, ...string[]]),
    trispot: z.boolean().default(false),
    departIds: z.array(z.number().int()).min(1, 'choisissez au moins un départ').max(10),
  })
  .refine((r) => isValidCombination(r.weapon as Weapon, r.ageCategory), { message: "Cette catégorie n'existe pas pour cette arme" });

const registrationSchema = z
  .object({
    archers: z.array(archerSchema).min(1).max(12),
    email: z.email().max(200),
    phone: z.string().trim().max(30).default(''),
    comment: z.string().trim().max(500).default(''),
    consent: z.literal(true),
    website: z.string().max(0).optional(),
  })
  .refine((r) => new Set(r.archers.map((a) => normalizeLicence(a.licence))).size === r.archers.length, { message: 'La même licence apparaît deux fois' });

const settingsSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    startDate: z.iso.date().nullable(),
    endDate: z.iso.date().nullable(),
    venue: z.string().trim().max(200),
    address: z.string().trim().max(300),
    mentions: z.string().trim().max(200),
    contactName: z.string().trim().max(200),
    contactPhone: z.string().trim().max(50),
    contactEmail: z.union([z.literal(''), z.email()]),
    info: z.string().trim().max(4000),
    registrationOpen: z.boolean(),
    publicList: z.boolean().default(true),
    publicPlan: z.boolean().default(false),
    reminderDays: z.number().int().min(0).max(14).default(3),
    waitlistConfirmHours: z.number().int().min(0).max(168).default(48),
    reviewDays: z.number().int().min(0).max(30).nullable().default(1),
    notifyMode: z.enum(['off', 'each', 'daily']).default('off'),
    notifyEmails: z
      .string()
      .trim()
      .max(500)
      .default('')
      .refine((v) => splitList(v.replace(/;/g, ',')).every((e) => z.email().safeParse(e).success), 'une des adresses est invalide'),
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
    slug: z
      .string()
      .trim()
      .max(60)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'lettres minuscules, chiffres et tirets uniquement'),
  })
  .refine((s) => !s.startDate || !s.endDate || s.endDate >= s.startDate, { path: ['endDate'], message: 'le dernier jour est avant le premier' });

const departSchema = z.object({
  label: z.string().trim().min(1).max(100),
  buttes: z.number().int().min(1).max(100),
  position: z.number().int().min(1).max(20),
  day: z.string().trim().max(50).default(''),
  greffe: z.string().trim().max(50).default(''),
  warmup: z.string().trim().max(50).default(''),
  results: z.string().trim().max(50).default(''),
  finish: z.string().trim().max(50).default(''),
  rhythm: z.string().trim().max(20).default(''),
});

const assetSchema = z.object({
  kind: z.enum(['header-left', 'header-right', 'partner']),
  mime: z.enum(['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp']),
  data: z.base64().max(1_400_000),
});

const FIELD_LABELS: Record<string, string> = {
  licence: 'licence',
  lastName: 'nom',
  firstName: 'prénom',
  sex: 'sexe',
  club: 'club',
  weapon: 'arme',
  ageCategory: 'catégorie',
  email: 'email',
  phone: 'téléphone',
};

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
    note: z.string().trim().max(1000).default(''),
    departIds: z.array(z.number().int()).min(1, 'aucun départ coché').max(10),
    force: z.boolean().default(false),
    sendEmail: z.boolean().default(false),
  })
  .refine((r) => isValidCombination(r.weapon as Weapon, r.ageCategory), { message: "Cette catégorie n'existe pas pour cette arme" });

const isOpen = (c: Competition) => !c.archivedAt && c.registrationOpen && !deadlinePassed(c.registrationDeadline);
const season = (c: Competition | undefined) => seasonYear(c?.registrationDeadline ?? parisToday());
const MAX_FFTA_FILE = 64 * 1024 * 1024;
const MAX_BACKUP_FILE = 128 * 1024 * 1024;
const MAX_JSON_BODY = 2 * 1024 * 1024;
const MINUTE = 60 * 1000;

function rateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, times] of hits) if (times.every((t) => now - t >= windowMs)) hits.delete(k);
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    hits.set(key, [...recent, now]);
    return true;
  };
}

const clientKey = (c: Context) => c.req.header('x-forwarded-for')?.split(',').pop()?.trim() || 'local';

const idParam = (c: Context, name: string) => {
  const raw = c.req.param(name) ?? '';
  const id = Number(raw);
  if (!/^\d{1,9}$/.test(raw) || !Number.isSafeInteger(id)) throw new HttpError(404, 'Introuvable');
  return id;
};

const ADMIN_UPLOADS: Record<string, number> = { '/api/admin/licensees': MAX_FFTA_FILE, '/api/admin/backups/import': MAX_BACKUP_FILE };

const csvCell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;

export function createApp({ db, mailer, config, backups }: { db: Db; mailer: Mailer; config: AppConfig; backups?: BackupStore }) {
  const app = new Hono();
  const allowLookup = rateLimiter(20, 10 * MINUTE);
  const allowRegistration = rateLimiter(20, 60 * MINUTE);
  const allowResend = rateLimiter(5, 10 * MINUTE);
  const allowResendTo = rateLimiter(3, 60 * MINUTE);
  const publicOrigin = new URL(config.publicUrl).origin;

  app.use('/api/assets/*', async (c, next) => {
    await next();
    c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  });


  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", 'https://data.geopf.fr'],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        objectSrc: ["'none'"],
      },
      strictTransportSecurity: publicOrigin.startsWith('https://') ? 'max-age=31536000' : false,
      crossOriginEmbedderPolicy: false,
      referrerPolicy: 'strict-origin-when-cross-origin',
    }),
  );

  app.use('/api/*', async (c, next) => {
    const max = ADMIN_UPLOADS[c.req.path] ?? MAX_JSON_BODY;
    return bodyLimit({ maxSize: max, onError: () => c.json({ error: 'Fichier ou requête trop volumineux' }, 413) })(c, next);
  });

  app.use('/api/admin/*', async (c, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      const origin = c.req.header('origin');
      const site = c.req.header('sec-fetch-site');
      if ((origin && origin !== publicOrigin) || (site && site !== 'same-origin' && site !== 'none'))
        throw new HttpError(403, 'Requête refusée : elle ne vient pas de Greffark');
    }
    await next();
  });

  const send = async (mails: Mail[]) => {
    for (const mail of mails.filter((m) => m.to)) {
      try {
        await mailer.send(mail);
      } catch (err) {
        console.error(`Envoi de l'email « ${mail.subject} » impossible`, err);
      }
    }
  };

  const licenseesImportedAt = async () => {
    const [row] = await db.select().from(settings).where(eq(settings.id, 1));
    return row?.licenseesImportedAt ?? null;
  };

  const clearLicensees = async (tx: Parameters<Parameters<Db['transaction']>[0]>[0]) => {
    await tx.delete(licensees);
    await tx.update(settings).set({ licenseesImportedAt: null }).where(eq(settings.id, 1));
  };

  const competitionById = async (id: number) => {
    const [row] = await db.select().from(competitions).where(eq(competitions.id, id));
    if (!row) throw new HttpError(404, 'Concours introuvable');
    return row;
  };

  const competitionBySlug = async (slug: string) => {
    const [row] = await db.select().from(competitions).where(eq(competitions.slug, slug));
    if (!row) throw new HttpError(404, 'Concours introuvable');
    return row;
  };

  const editable = async (id: number) => {
    const competition = await competitionById(id);
    if (competition.archivedAt) throw new HttpError(409, 'Ce concours est archivé');
    return competition;
  };

  const uniqueSlug = async (base: string, except?: number) => {
    const taken = new Set(
      (
        await db
          .select({ id: competitions.id, slug: competitions.slug })
          .from(competitions)
          .where(like(competitions.slug, `${base}%`))
      )
        .filter((c) => c.id !== except)
        .map((c) => c.slug),
    );
    let slug = base;
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
    return slug;
  };

  const archerEntries = async (archerId: string) =>
    db
      .select({ entry: entries, depart: departs })
      .from(entries)
      .innerJoin(departs, eq(entries.departId, departs.id))
      .where(eq(entries.archerId, archerId))
      .orderBy(asc(departs.position));

  const cancellation = async (archer: Archer, departId: number, by: 'organisateur' | 'archer') => {
    const list = await archerEntries(archer.id);
    const depart = list.find((l) => l.depart.id === departId)!.depart;
    return cancellationMail(await competitionById(archer.competitionId), archer, depart, list, config.publicUrl, by);
  };

  const promotionMails = (promoted: EntryWithArcher[]) => buildPromotionMails(db, promoted, config.publicUrl);

  const publicArcher = async (archer: Archer) => {
    const competition = await competitionById(archer.competitionId);
    const targets = competition.publicPlan && !competition.archivedAt ? await competitionTargets(db, competition.id) : undefined;
    return {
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
      comment: archer.comment,
      editable: isOpen(competition),
      competition: { slug: competition.slug, name: competition.name },
      entries: (await archerEntries(archer.id)).map(({ entry, depart }) => ({
        departId: depart.id,
        label: depart.label,
        status: entry.status,
        offerExpiresAt: entry.status === 'offered' ? entry.offerExpiresAt : null,
        target: entry.status === 'confirmed' ? (targets?.get(entry.id) ?? null) : null,
      })),
    };
  };

  const notifyOrganizers = async (competition: Competition, event: OrganizerEvent) => {
    const review =
      event.kind === 'inscription'
        ? event.items.some(({ list }) => list.some(({ entry }) => entry.status === 'pending'))
        : event.kind === 'ajout'
          ? event.status === 'pending'
          : event.promoted.some((p) => p.pending);
    if (competition.notifyMode !== 'each' && !review) return;
    const mail = organizerMail(competition, event, await competitionFill(db, competition.id), config.publicUrl);
    if (mail.to) await send([mail]);
  };

  const findByToken = async (token: string) => {
    const [archer] = await db.select().from(archers).where(eq(archers.token, token));
    if (!archer) throw new HttpError(404, 'Inscription introuvable');
    return archer;
  };

  const summary = (c: Competition) => ({
    slug: c.slug,
    name: c.name,
    startDate: c.startDate,
    endDate: c.endDate,
    venue: c.venue,
    address: c.address,
    registrationOpen: isOpen(c),
    registrationDeadline: c.registrationDeadline,
  });

  const createArcher = async (
    tx: Parameters<Parameters<Db['transaction']>[0]>[0],
    competition: Competition,
    body: z.infer<typeof adminRegistrationSchema> | (z.infer<typeof archerSchema> & { email: string; phone: string; comment: string }),
  ) => {
    const [created] = await tx
      .insert(archers)
      .values({
        competitionId: competition.id,
        token: randomBytes(24).toString('base64url'),
        licence: normalizeLicence(body.licence),
        lastName: body.lastName,
        firstName: body.firstName,
        sex: body.sex,
        club: body.club,
        weapon: body.weapon,
        ageCategory: body.ageCategory,
        trispot: body.trispot && trispotAllowed(body.weapon as Weapon, body.ageCategory),
        email: body.email.toLowerCase(),
        phone: body.phone,
        note: 'note' in body ? body.note : '',
        comment: 'comment' in body ? body.comment : '',
      })
      .returning();
    return created!;
  };

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: 'Erreur interne' }, 500);
  });

  app.get('/api/public', async (c) => {
    const list = await db.select().from(competitions).orderBy(desc(competitions.createdAt));
    return c.json({
      competitions: await Promise.all(
        list
          .filter((x) => !x.archivedAt)
          .sort((a, b) => (a.startDate ?? '9999').localeCompare(b.startDate ?? '9999'))
          .map(async (x) => ({
            ...summary(x),
            departs: (await departSummaries(db, x.id)).map((d) => ({ label: d.label, confirmed: d.confirmed, capacity: d.buttes * ARCHERS_PER_BUTTE })),
          })),
      ),
      history: list
        .filter((x) => x.archivedAt)
        .sort((a, b) => b.archivedAt!.getTime() - a.archivedAt!.getTime())
        .map((x) => ({ ...summary(x), archivedAt: x.archivedAt, stats: x.stats && (({ finance: _f, ...rest }) => rest)(x.stats) })),
    });
  });

  app.get('/api/competitions/:slug/inscrits', async (c) => {
    const s = await competitionBySlug(c.req.param('slug'));
    if (!s.publicList || s.archivedAt) throw new HttpError(404, 'La liste des inscrits de ce concours n’est pas publiée');
    const list = await db.select().from(departs).where(eq(departs.competitionId, s.id)).orderBy(asc(departs.position));
    const rows = await db
      .select({ entry: entries, archer: archers })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .where(and(eq(archers.competitionId, s.id), inArray(entries.status, ['confirmed', 'offered', 'waiting'])))
      .orderBy(asc(entries.createdAt));
    const person = ({ archer: a }: (typeof rows)[number]) => ({
      lastName: a.lastName,
      firstName: a.firstName,
      club: a.club,
      sex: a.sex,
      ageCategory: a.ageCategory,
      weapon: a.weapon,
      face: faceFor(a.weapon as Weapon, a.ageCategory, a.trispot),
    });
    const byName = (a: { lastName: string; firstName: string }, b: { lastName: string; firstName: string }) =>
      a.lastName.localeCompare(b.lastName, 'fr', { sensitivity: 'base' }) || a.firstName.localeCompare(b.firstName, 'fr', { sensitivity: 'base' });
    return c.json({
      departs: list.map((d) => ({
        id: d.id,
        label: d.label,
        day: d.day,
        capacity: d.buttes * ARCHERS_PER_BUTTE,
        confirmed: rows
          .filter((r) => r.entry.departId === d.id && r.entry.status === 'confirmed')
          .map(person)
          .sort(byName),
        waiting: rows.filter((r) => r.entry.departId === d.id && (r.entry.status === 'waiting' || r.entry.status === 'offered')).map(person),
      })),
    });
  });

  app.get('/api/competitions/:slug', async (c) => {
    const s = await competitionBySlug(c.req.param('slug'));
    return c.json({
      slug: s.slug,
      archivedAt: s.archivedAt,
      stats: s.archivedAt ? s.stats : null,
      settings: {
        name: s.name,
        startDate: s.startDate,
        endDate: s.endDate,
        venue: s.venue,
        address: s.address,
        mentions: s.mentions,
        contactName: s.contactName,
        contactPhone: s.contactPhone,
        contactEmail: s.contactEmail,
        info: s.info,
        registrationOpen: isOpen(s),
        waitlistConfirmHours: s.waitlistConfirmHours,
        review: needsReview(s),
        publicList: s.publicList && !s.archivedAt,
        publicPlan: s.publicPlan && !s.archivedAt,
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
        licenceLookup: !s.archivedAt && (await licenseesImportedAt()) !== null,
      },
      departs: (await departSummaries(db, s.id)).map(({ id, label, remaining, confirmed, waiting, buttes, day, greffe, warmup, results, finish, rhythm }) => ({
        id,
        label,
        remaining,
        confirmed,
        waiting,
        capacity: buttes * ARCHERS_PER_BUTTE,
        day,
        greffe,
        warmup,
        results,
        finish,
        rhythm,
      })),
      assets: await db
        .select({ id: assets.id, kind: assets.kind, position: assets.position })
        .from(assets)
        .where(eq(assets.competitionId, s.id))
        .orderBy(asc(assets.kind), asc(assets.position), asc(assets.id)),
    });
  });

  app.get('/api/assets/:id', async (c) => {
    const [asset] = await db
      .select()
      .from(assets)
      .where(eq(assets.id, idParam(c, 'id')));
    if (!asset) throw new HttpError(404, 'Image introuvable');
    c.header('Content-Type', asset.mime);
    c.header('Cache-Control', 'public, max-age=3600');
    return c.body(Buffer.from(asset.data, 'base64'));
  });

  app.post('/api/competitions/:slug/registrations', zValidator('json', registrationSchema), async (c) => {
    const body = c.req.valid('json');
    if (body.website) return c.json({ error: 'Requête refusée' }, 400);
    if (!allowRegistration(clientKey(c)))
      throw new HttpError(429, "Trop d'inscriptions depuis cette connexion, réessayez dans une heure ou contactez l'organisateur");
    const competition = await competitionBySlug(c.req.param('slug'));
    if (!isOpen(competition)) throw new HttpError(403, 'Les inscriptions sont fermées');
    const allowed = allowedCategories(competition.excludedCategories);
    const who = (a: { firstName: string; lastName: string }) => (body.archers.length > 1 ? `${a.firstName} ${a.lastName} : ` : '');
    for (const a of body.archers) {
      if (!allowed.some((cat) => cat.code === a.ageCategory)) throw new HttpError(400, `${who(a)}cette catégorie n'est pas ouverte pour ce concours`);
      faceFor(a.weapon as Weapon, a.ageCategory, a.trispot && trispotAllowed(a.weapon as Weapon, a.ageCategory));
    }
    const licences = body.archers.map((a) => normalizeLicence(a.licence));
    const known = await db.select().from(licensees).where(inArray(licensees.licence, licences));
    for (const a of body.archers) {
      const licensee = known.find((l) => l.licence === normalizeLicence(a.licence));
      if (licensee && !sameName(a.lastName, licensee.lastName))
        throw new HttpError(
          400,
          `${who(a)}la licence ${licensee.licence} ne correspond pas à ce nom dans la base FFTA. Vérifiez le numéro, ou contactez l'organisateur.`,
        );
    }
    const already = await db
      .select({ licence: archers.licence })
      .from(archers)
      .where(and(eq(archers.competitionId, competition.id), inArray(archers.licence, licences)));
    if (already.length > 0) {
      throw new HttpError(
        409,
        `${already.length > 1 ? 'Ces licences sont déjà inscrites' : 'Cette licence est déjà inscrite'} (${already.map((a) => a.licence).join(', ')}). Utilisez le lien reçu par email pour modifier une inscription, ou demandez à le recevoir à nouveau.`,
      );
    }
    const created = await db.transaction(async (tx) => {
      const list: Archer[] = [];
      for (const a of body.archers) {
        const archer = await createArcher(tx, competition, { ...a, email: body.email, phone: body.phone, comment: body.comment });
        for (const departId of [...new Set(a.departIds)]) await addEntry(tx, archer, departId, { review: needsReview(competition) });
        list.push(archer);
      }
      return list;
    });
    const items = await Promise.all(created.map(async (archer) => ({ archer, list: await archerEntries(archer.id) })));
    await send([
      items.length === 1
        ? confirmationMail(competition, items[0]!.archer, items[0]!.list, config.publicUrl)
        : groupConfirmationMail(competition, items, config.publicUrl),
    ]);
    await notifyOrganizers(competition, { kind: 'inscription', items });
    return c.json({ registrations: await Promise.all(created.map(async (archer) => ({ token: archer.token, archer: await publicArcher(archer) }))) }, 201);
  });

  app.get('/api/competitions/:slug/plan', async (c) => {
    const s = await competitionBySlug(c.req.param('slug'));
    if (!s.publicPlan || s.archivedAt) throw new HttpError(404, 'Le plan des cibles de ce concours n’est pas publié');
    const list = await db.select().from(departs).where(eq(departs.competitionId, s.id)).orderBy(asc(departs.position));
    return c.json({
      name: s.name,
      departs: await Promise.all(
        list.map(async (d) => {
          const plan = await departPlan(db, d.id);
          return {
            id: d.id,
            label: d.label,
            buttes: d.buttes,
            plan: plan.buttes.map((b) => ({
              butte: b.butte,
              kind: b.kind,
              positions: b.positions.map((p) => ({ letter: p.letter, name: p.name, club: p.club, face: p.face, weapon: p.weapon, category: p.category })),
            })),
          };
        }),
      ),
    });
  });

  app.post('/api/competitions/:slug/registrations/resend', zValidator('json', z.object({ licence: z.string().trim().min(4).max(12) })), async (c) => {
    if (!allowResend(clientKey(c))) throw new HttpError(429, 'Trop de demandes, réessayez dans quelques minutes');
    const competition = await competitionBySlug(c.req.param('slug'));
    const [archer] = await db
      .select()
      .from(archers)
      .where(and(eq(archers.competitionId, competition.id), eq(archers.licence, normalizeLicence(c.req.valid('json').licence))));
    if (archer && allowResendTo(archer.id)) await send([linkMail(competition, archer, config.publicUrl)]);
    return c.json({ ok: true });
  });

  app.post(
    '/api/licence-lookup',
    zValidator(
      'json',
      z.object({ licence: z.string().trim().min(4).max(12), lastName: z.string().trim().min(1).max(80), competition: z.string().max(60).optional() }),
    ),
    async (c) => {
      if (!allowLookup(clientKey(c))) throw new HttpError(429, 'Trop de recherches, réessayez dans quelques minutes ou remplissez le formulaire à la main');
      const body = c.req.valid('json');
      const [licensee] = await db
        .select()
        .from(licensees)
        .where(eq(licensees.licence, normalizeLicence(body.licence)));
      if (!licensee || !sameName(body.lastName, licensee.lastName)) throw new HttpError(404, 'Licence introuvable ou nom différent');
      const competition = body.competition ? (await db.select().from(competitions).where(eq(competitions.slug, body.competition)))[0] : undefined;
      return c.json({
        lastName: licensee.lastName,
        firstName: licensee.firstName,
        sex: licensee.sex,
        club: licensee.club,
        ageCategory: licensee.birthYear === null ? null : ageCategoryFor(licensee.birthYear, season(competition)),
        canParticipate: canParticipate(licensee.status),
      });
    },
  );

  app.get('/api/registrations/:token', async (c) => {
    return c.json(await publicArcher(await findByToken(c.req.param('token'))));
  });


  app.put('/api/registrations/:token/comment', zValidator('json', z.object({ comment: z.string().trim().max(500) })), async (c) => {
    const archer = await findByToken(c.req.param('token'));
    if (!isOpen(await competitionById(archer.competitionId))) throw new HttpError(403, 'Les inscriptions sont fermées : contactez l\'organisateur');
    const { comment } = c.req.valid('json');
    await db.update(archers).set({ comment }).where(eq(archers.id, archer.id));
    return c.json({ comment });
  });

  app.post('/api/registrations/:token/departs/:departId', async (c) => {
    const archer = await findByToken(c.req.param('token'));
    const competition = await competitionById(archer.competitionId);
    if (!isOpen(competition)) throw new HttpError(403, 'Les inscriptions sont fermées');
    const before = await archerEntries(archer.id);
    const entry = await db.transaction((tx) => addEntry(tx, archer, idParam(c, 'departId'), { review: needsReview(competition) }));
    const list = await archerEntries(archer.id);
    await send([confirmationMail(competition, archer, list, config.publicUrl)]);
    const previous = before.find((x) => x.entry.id === entry.id);
    if (!previous || previous.entry.status === 'cancelled') {
      await notifyOrganizers(competition, { kind: 'ajout', archer, depart: list.find((x) => x.entry.id === entry.id)!.depart, status: entry.status });
    }
    return c.json(await publicArcher(archer));
  });

  app.delete('/api/registrations/:token/departs/:departId', async (c) => {
    const archer = await findByToken(c.req.param('token'));
    const [entry] = await db
      .select()
      .from(entries)
      .where(and(eq(entries.archerId, archer.id), eq(entries.departId, idParam(c, 'departId'))));
    if (!entry) throw new HttpError(404, 'Inscription introuvable pour ce départ');
    const wasActive = entry.status !== 'cancelled';
    const promoted = await db.transaction((tx) => cancelEntry(tx, entry));
    await send([...(wasActive ? [await cancellation(archer, entry.departId, 'archer')] : []), ...(await promotionMails(promoted))]);
    if (wasActive) {
      const competition = await competitionById(archer.competitionId);
      const [depart] = await db.select().from(departs).where(eq(departs.id, entry.departId));
      const promotedWith = await Promise.all(
        promoted.map(async (p) => ({
          archer: p.archer,
          depart: (await db.select().from(departs).where(eq(departs.id, p.entry.departId)))[0]!,
          offered: p.entry.status === 'offered',
          pending: p.entry.status === 'pending',
        })),
      );
      await notifyOrganizers(competition, { kind: 'desistement', archer, depart: depart!, promoted: promotedWith });
    }
    return c.json(await publicArcher(archer));
  });

  const health = healthCheck(db, backups);
  app.get('/api/health', async (c) => {
    const result = await health();
    c.header('Cache-Control', 'no-store');
    return c.json(result, result.status === 'down' ? 503 : 200);
  });

  app.post('/api/registrations/:token/departs/:departId/accept', async (c) => {
    const archer = await findByToken(c.req.param('token'));
    const [entry] = await db
      .select()
      .from(entries)
      .where(and(eq(entries.archerId, archer.id), eq(entries.departId, idParam(c, 'departId'))));
    if (!entry) throw new HttpError(404, 'Inscription introuvable pour ce départ');
    const wasOffered = entry.status === 'offered';
    await db.transaction((tx) => acceptOffer(tx, entry));
    if (wasOffered) {
      const competition = await competitionById(archer.competitionId);
      const list = await archerEntries(archer.id);
      await send([confirmationMail(competition, archer, list, config.publicUrl)]);
    }
    return c.json(await publicArcher(archer));
  });

  const auth = adminAuth(config);
  app.use('/api/admin/*', auth.requireAdmin);
  app.route('/', auth.routes);

  app.get('/api/admin/competitions', async (c) => {
    const list = await db.select().from(competitions).orderBy(desc(competitions.createdAt));
    const counts = await db
      .select({ competitionId: archers.competitionId, status: entries.status, n: count() })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .groupBy(archers.competitionId, entries.status);
    const n = (id: number, status: string) => counts.find((r) => r.competitionId === id && r.status === status)?.n ?? 0;
    return c.json(
      list.map((x) => ({
        id: x.id,
        ...summary(x),
        archivedAt: x.archivedAt,
        confirmed: x.archivedAt ? (x.stats?.entries ?? 0) : n(x.id, 'confirmed'),
        waiting: x.archivedAt ? 0 : n(x.id, 'waiting'),
        pending: x.archivedAt ? 0 : n(x.id, 'pending'),
      })),
    );
  });

  app.post(
    '/api/admin/competitions',
    zValidator('json', z.object({ name: z.string().trim().min(1).max(200), copyFrom: z.number().int().optional() })),
    async (c) => {
      const { name, copyFrom } = c.req.valid('json');
      const source = copyFrom === undefined ? undefined : await competitionById(copyFrom);
      const slug = await uniqueSlug(slugify(name));
      const created = await db.transaction(async (tx) => {
        const fields = source ? (({ id: _id, slug: _slug, createdAt: _c, archivedAt: _a, stats: _s, ...rest }) => rest)(source) : {};
        const [competition] = await tx
          .insert(competitions)
          .values({ ...fields, name, slug, startDate: null, endDate: null, registrationDeadline: null, registrationOpen: false })
          .returning();
        const id = competition!.id;
        if (source) {
          const sourceDeparts = await tx.select().from(departs).where(eq(departs.competitionId, source.id));
          if (sourceDeparts.length > 0) {
            await tx.insert(departs).values(sourceDeparts.map(({ id: _id, ...d }) => ({ ...d, competitionId: id, day: '', manualPlan: false })));
          }
          const sourceAssets = await tx.select().from(assets).where(eq(assets.competitionId, source.id));
          if (sourceAssets.length > 0) await tx.insert(assets).values(sourceAssets.map(({ id: _id, ...a }) => ({ ...a, competitionId: id })));
        } else {
          await tx.insert(departs).values(DEFAULT_DEPARTS.map((label, i) => ({ competitionId: id, label, position: i + 1 })));
        }
        return competition!;
      });
      return c.json({ id: created.id, slug: created.slug }, 201);
    },
  );

  app.get('/api/admin/competitions/:id/overview', async (c) => {
    const competition = await competitionById(idParam(c, 'id'));
    const rows = await db
      .select({ entry: entries, archer: archers })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .where(and(eq(archers.competitionId, competition.id), ne(entries.status, 'cancelled')))
      .orderBy(asc(entries.createdAt));
    const licences = [...new Set(rows.map((r) => r.archer.licence))];
    const known =
      (await licenseesImportedAt()) && licences.length > 0
        ? new Map((await db.select().from(licensees).where(inArray(licensees.licence, licences))).map((l) => [l.licence, l]))
        : (await licenseesImportedAt())
          ? new Map()
          : undefined;
    return c.json({
      settings: competition,
      departs: await departSummaries(db, competition.id),
      assets: await db
        .select({ id: assets.id, kind: assets.kind, position: assets.position })
        .from(assets)
        .where(eq(assets.competitionId, competition.id))
        .orderBy(asc(assets.kind), asc(assets.position), asc(assets.id)),
      finance: await competitionFinance(db, competition),
      entries: rows.map(({ entry, archer }) => ({
        id: entry.id,
        departId: entry.departId,
        status: entry.status,
        createdAt: entry.createdAt,
        presentAt: entry.presentAt,
        paidAmount: entry.paidAmount,
        paymentMethod: entry.paymentMethod,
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
          note: archer.note,
          comment: archer.comment,
          licenceCheck: known ? checkLicence(archer, known.get(archer.licence), season(competition)) : null,
        },
      })),
    });
  });

  app.put('/api/admin/competitions/:id', zValidator('json', settingsSchema), async (c) => {
    const competition = await editable(idParam(c, 'id'));
    const body = c.req.valid('json');
    if ((await uniqueSlug(body.slug, competition.id)) !== body.slug) throw new HttpError(409, 'Cette adresse est déjà utilisée par un autre concours');
    await db.update(competitions).set(body).where(eq(competitions.id, competition.id));
    return c.json(await competitionById(competition.id));
  });

  app.post('/api/admin/competitions/:id/archive', zValidator('json', z.object({ confirm: z.literal('ARCHIVER') })), async (c) => {
    const competition = await editable(idParam(c, 'id'));
    const list = await db.select().from(departs).where(eq(departs.competitionId, competition.id)).orderBy(asc(departs.position));
    const people = await db.select().from(archers).where(eq(archers.competitionId, competition.id));
    const all =
      people.length > 0
        ? await db
            .select()
            .from(entries)
            .where(
              inArray(
                entries.archerId,
                people.map((a) => a.id),
              ),
            )
        : [];
    const { departs: _perDepart, ...money } = await competitionFinance(db, competition);
    const stats = {
      ...computeStats({
        departs: list.map((d) => ({ id: d.id, label: d.label, capacity: d.buttes * ARCHERS_PER_BUTTE })),
        archers: people,
        entries: all,
      }),
      finance: money,
    };
    await db.transaction(async (tx) => {
      await tx.delete(archers).where(eq(archers.competitionId, competition.id));
      await tx.update(competitions).set({ archivedAt: new Date(), registrationOpen: false, stats }).where(eq(competitions.id, competition.id));
      const [active] = await tx.select({ id: competitions.id }).from(competitions).where(isNull(competitions.archivedAt)).limit(1);
      if (!active) await clearLicensees(tx);
    });
    return c.json({ stats });
  });

  app.delete('/api/admin/competitions/:id', zValidator('json', z.object({ confirm: z.literal('SUPPRIMER') })), async (c) => {
    const competition = await competitionById(idParam(c, 'id'));
    await db.delete(competitions).where(eq(competitions.id, competition.id));
    return c.json({ ok: true });
  });

  app.get('/api/admin/licensees', async (c) => {
    const [row] = await db.select({ n: count() }).from(licensees);
    return c.json({ count: row?.n ?? 0, importedAt: await licenseesImportedAt() });
  });

  app.get(
    '/api/admin/licensees/search',
    zValidator(
      'query',
      z.object({
        q: z.string().trim().max(80).optional(),
        firstName: z.string().trim().max(80).optional(),
        club: z.string().trim().max(120).optional(),
        sex: z.enum(['F', 'H']).optional(),
        category: z.enum(AGE_CODES as [string, ...string[]]).optional(),
        status: z.enum(['valid', 'invalid']).optional(),
        competition: z.string().regex(/^\d{1,9}$/).optional(),
        limit: z.string().regex(/^\d{1,3}$/).optional(),
        offset: z.string().regex(/^\d{1,6}$/).optional(),
      }),
    ),
    async (c) => {
      const { competition: id, limit, offset, ...query } = c.req.valid('query');
      const competition = id === undefined ? undefined : await competitionById(Number(id));
      c.header('Cache-Control', 'no-store');
      return c.json(
        await searchLicensees(db, { ...query, limit: Math.min(Math.max(Number(limit ?? 50), 1), 100), offset: Number(offset ?? 0) }, season(competition)),
      );
    },
  );

  app.post('/api/admin/licensees', async (c) => {
    const rows = parseFftaFile(Buffer.from(await c.req.arrayBuffer()));
    const importedAt = new Date();
    await db.transaction(async (tx) => {
      await tx.delete(licensees);
      for (let i = 0; i < rows.length; i += 1000) await tx.insert(licensees).values(rows.slice(i, i + 1000));
      await tx.update(settings).set({ licenseesImportedAt: importedAt }).where(eq(settings.id, 1));
    });
    return c.json({ count: rows.length, importedAt });
  });

  app.delete('/api/admin/licensees', async (c) => {
    await db.transaction(clearLicensees);
    return c.json({ ok: true });
  });

  const backupStore = () => {
    if (!backups) throw new HttpError(503, 'Les sauvegardes automatiques ne sont pas configurées sur ce serveur');
    return backups;
  };

  const download = (name: string, data: Buffer) =>
    new Response(new Uint8Array(data), { headers: { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="${name}"` } });

  const restoreFrom = async (data: Buffer) => {
    if (backups) await createBackup(db, backups, 'avant-restauration');
    return restoreDatabase(db, data).catch((error: Error) => {
      throw new HttpError(400, error.message);
    });
  };

  app.get('/api/admin/backups', async (c) => c.json({ enabled: Boolean(backups), backups: backups ? await listBackups(backups) : [] }));

  app.post('/api/admin/backups', async (c) => c.json(await createBackup(db, backupStore(), 'manuel'), 201));

  app.get('/api/admin/backups/export', async () => download(backupName(new Date(), 'manuel'), await dumpDatabase(db)));

  app.post('/api/admin/backups/import', async (c) => {
    if (c.req.query('confirm') !== 'RESTAURER') throw new HttpError(400, 'Confirmation manquante');
    return c.json({ restored: await restoreFrom(Buffer.from(await c.req.arrayBuffer())) });
  });

  const storedBackup = (name: string) => {
    if (!describeBackup({ name, size: 0 })) throw new HttpError(404, 'Sauvegarde introuvable');
    return backupStore().get(name);
  };

  app.get('/api/admin/backups/:name', async (c) => download(c.req.param('name'), await storedBackup(c.req.param('name'))));

  app.post('/api/admin/backups/:name/restore', zValidator('json', z.object({ confirm: z.literal('RESTAURER') })), async (c) =>
    c.json({ restored: await restoreFrom(await storedBackup(c.req.param('name'))) }),
  );

  const adminRegister = async (competition: Competition, body: z.infer<typeof adminRegistrationSchema>) => {
    const [existing] = await db
      .select()
      .from(archers)
      .where(and(eq(archers.competitionId, competition.id), eq(archers.licence, normalizeLicence(body.licence))));
    const archer = await db.transaction(async (tx) => {
      const target = existing ?? (await createArcher(tx, competition, body));
      if (existing && body.note)
        await tx
          .update(archers)
          .set({ note: existing.note ? `${existing.note}\n${body.note}` : body.note })
          .where(eq(archers.id, existing.id));
      for (const departId of [...new Set(body.departIds)]) await addEntry(tx, target, departId, { force: body.force });
      return target;
    });
    if (body.sendEmail) await send([confirmationMail(competition, archer, await archerEntries(archer.id), config.publicUrl)]);
    return { existing: Boolean(existing), archer: await publicArcher(archer) };
  };

  app.put('/api/admin/archers/:id/note', zValidator('json', z.object({ note: z.string().trim().max(1000) })), async (c) => {
    const id = c.req.param('id');
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, 'Archer introuvable');
    const [archer] = await db.select().from(archers).where(eq(archers.id, id));
    if (!archer) throw new HttpError(404, 'Archer introuvable');
    await editable(archer.competitionId);
    const { note } = c.req.valid('json');
    await db.update(archers).set({ note }).where(eq(archers.id, archer.id));
    return c.json({ note });
  });

  app.post('/api/admin/competitions/:id/registrations', zValidator('json', adminRegistrationSchema), async (c) => {
    const result = await adminRegister(await editable(idParam(c, 'id')), c.req.valid('json'));
    return c.json(result, result.existing ? 200 : 201);
  });

  app.post(
    '/api/admin/competitions/:id/registrations/batch',
    zValidator('json', z.object({ rows: z.array(z.record(z.string(), z.unknown())).min(1).max(500) })),
    async (c) => {
      const competition = await editable(idParam(c, 'id'));
      const results = [];
      for (const row of c.req.valid('json').rows) {
        const parsed = adminRegistrationSchema.safeParse(row);
        if (!parsed.success) {
          results.push({
            status: 'error' as const,
            message: parsed.error.issues
              .map((issue) => {
                const field = FIELD_LABELS[String(issue.path[0])];
                return field ? `${field} : ${issue.message}` : issue.message;
              })
              .join(' · '),
          });
          continue;
        }
        try {
          const { existing, archer } = await adminRegister(competition, parsed.data);
          results.push({ status: existing ? ('updated' as const) : ('created' as const), entries: archer.entries });
        } catch (err) {
          if (!(err instanceof HttpError)) throw err;
          results.push({ status: 'error' as const, message: err.message });
        }
      }
      return c.json({ results });
    },
  );

  app.post(
    '/api/admin/licence-lookup',
    zValidator('json', z.object({ licences: z.array(z.string().trim().min(1).max(12)).min(1).max(500), competition: z.number().int().optional() })),
    async (c) => {
      const body = c.req.valid('json');
      const competition = body.competition === undefined ? undefined : await competitionById(body.competition);
      const found = await db
        .select()
        .from(licensees)
        .where(inArray(licensees.licence, [...new Set(body.licences.map(normalizeLicence))]));
      return c.json(
        Object.fromEntries(
          found.map((l) => [
            l.licence,
            {
              lastName: l.lastName,
              firstName: l.firstName,
              sex: l.sex,
              club: l.club,
              ageCategory: l.birthYear === null ? null : ageCategoryFor(l.birthYear, season(competition)),
              canParticipate: canParticipate(l.status),
            },
          ]),
        ),
      );
    },
  );

  app.post('/api/admin/competitions/:id/assets', zValidator('json', assetSchema), async (c) => {
    const competition = await editable(idParam(c, 'id'));
    const [created] = await db
      .insert(assets)
      .values({ ...c.req.valid('json'), competitionId: competition.id, position: Date.now() % 1_000_000_000 })
      .returning({ id: assets.id });
    return c.json(created, 201);
  });

  app.delete('/api/admin/assets/:id', async (c) => {
    await db.delete(assets).where(eq(assets.id, idParam(c, 'id')));
    return c.json({ ok: true });
  });

  app.post('/api/admin/competitions/:id/departs', zValidator('json', departSchema), async (c) => {
    const competition = await editable(idParam(c, 'id'));
    const [created] = await db
      .insert(departs)
      .values({ ...c.req.valid('json'), competitionId: competition.id })
      .returning();
    return c.json(created, 201);
  });

  app.put('/api/admin/departs/:id', zValidator('json', departSchema), async (c) => {
    const id = idParam(c, 'id');
    const promoted = await db.transaction(async (tx) => {
      await tx.update(departs).set(c.req.valid('json')).where(eq(departs.id, id));
      return promoteWaiting(tx, id);
    });
    await send(await promotionMails(promoted));
    return c.json({ promoted: promoted.length });
  });

  app.delete('/api/admin/departs/:id', async (c) => {
    const id = idParam(c, 'id');
    const [used] = await db
      .select()
      .from(entries)
      .where(and(eq(entries.departId, id), inArray(entries.status, ['confirmed', 'pending', 'offered', 'waiting'])));
    if (used) throw new HttpError(409, 'Ce départ a des inscrits : annulez-les avant de le supprimer');
    await db.delete(departs).where(eq(departs.id, id));
    return c.json({ ok: true });
  });

  app.post('/api/admin/entries/:id/cancel', zValidator('json', z.object({ licence: z.string(), notify: z.boolean() })), async (c) => {
    const body = c.req.valid('json');
    const [row] = await db
      .select({ entry: entries, archer: archers })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .where(eq(entries.id, z.uuid().safeParse(c.req.param('id')).success ? c.req.param('id') : '00000000-0000-0000-0000-000000000000'));
    if (!row) throw new HttpError(404, 'Inscription introuvable');
    if (normalizeLicence(body.licence) !== normalizeLicence(row.archer.licence))
      throw new HttpError(400, 'Le numéro de licence ne correspond pas à cet archer');
    if (row.entry.status === 'cancelled') throw new HttpError(409, 'Cette inscription est déjà annulée');
    const promoted = await db.transaction((tx) => cancelEntry(tx, row.entry));
    await send([...(body.notify ? [await cancellation(row.archer, row.entry.departId, 'organisateur')] : []), ...(await promotionMails(promoted))]);
    return c.json({ promoted: promoted.length, notified: body.notify && Boolean(row.archer.email) });
  });

  app.post('/api/admin/entries/:id/review', zValidator('json', z.object({ accept: z.boolean() })), async (c) => {
    const { accept } = c.req.valid('json');
    const [row] = await db
      .select({ entry: entries, archer: archers, depart: departs })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .innerJoin(departs, eq(entries.departId, departs.id))
      .where(eq(entries.id, z.uuid().safeParse(c.req.param('id')).success ? c.req.param('id') : '00000000-0000-0000-0000-000000000000'));
    if (!row) throw new HttpError(404, 'Inscription introuvable');
    const competition = await editable(row.archer.competitionId);
    if (row.entry.status !== 'pending') throw new HttpError(409, "Cette inscription n'est plus à valider");
    const promoted = await db.transaction(async (tx) => (accept ? (await confirmEntry(tx, row.entry), []) : cancelEntry(tx, row.entry)));
    await send([reviewedMail(competition, row.archer, row.depart, accept, config.publicUrl), ...(await promotionMails(promoted))]);
    return c.json({ status: accept ? 'confirmed' : 'cancelled', promoted: promoted.length });
  });

  const editableDepart = async (departId: number) => {
    const [depart] = await db.select().from(departs).where(eq(departs.id, departId));
    if (!depart) throw new HttpError(404, 'Départ inconnu');
    await editable(depart.competitionId);
    return depart;
  };

  app.post(
    '/api/admin/plan/:departId/move',
    zValidator('json', z.object({ entryId: z.uuid(), butte: z.number().int().min(1).max(100), letter: z.enum(['A', 'B', 'C', 'D']) })),
    async (c) => {
      const depart = await editableDepart(idParam(c, 'departId'));
      const { entryId, butte, letter } = c.req.valid('json');
      await db.transaction((tx) => moveInPlan(tx, depart.id, entryId, butte, letter));
      return c.json(await departPlan(db, depart.id));
    },
  );

  app.delete('/api/admin/plan/:departId/manual', async (c) => {
    const depart = await editableDepart(idParam(c, 'departId'));
    await db.transaction((tx) => resetPlan(tx, depart.id));
    return c.json(await departPlan(db, depart.id));
  });

  app.get('/api/admin/plan/:departId', async (c) => {
    return c.json(await departPlan(db, idParam(c, 'departId')));
  });

  app.get('/api/admin/competitions/:id/export/ianseo', async (c) => {
    const competition = await competitionById(idParam(c, 'id'));
    c.header('Content-Type', 'text/plain; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="ianseo-${competition.slug}.txt"`);
    const sessions = (await db.select().from(departs).where(eq(departs.competitionId, competition.id)).orderBy(asc(departs.position))).map((d) => ({
      session: d.position,
      label: d.label,
      targets: d.buttes,
    }));
    return c.body(ianseoImport(await ianseoEntries(db, competition.id), sessions));
  });

  app.get('/api/admin/competitions/:id/export/ianseo-concours', async (c) => {
    const competition = await competitionById(idParam(c, 'id'));
    const list = await db.select().from(departs).where(eq(departs.competitionId, competition.id)).orderBy(asc(departs.position));
    const exported = await ianseoEntries(db, competition.id);
    const licences = [...new Set(exported.map((e) => e.licence))];
    const clubs = new Map(
      licences.length
        ? (
            await db
              .select({ licence: archers.licence, club: archers.club })
              .from(archers)
              .where(and(eq(archers.competitionId, competition.id), inArray(archers.licence, licences)))
          ).map((a) => [a.licence, a.club])
        : [],
    );
    const clubCodes = new Map(
      licences.length
        ? (await db.select({ licence: licensees.licence, clubCode: licensees.clubCode }).from(licensees).where(inArray(licensees.licence, licences))).map((l) => [
            l.licence,
            l.clubCode,
          ])
        : [],
    );
    const code = `GRF${String(competition.id).padStart(3, '0')}`.slice(0, 8);
    const file = ianseoCompetition({
      code,
      name: competition.name,
      startDate: competition.startDate,
      endDate: competition.endDate,
      venue: competition.venue,
      where: cityOf(competition.address) || competition.address,
      organizer: competition.organizer,
      sessions: list.map((d) => ({
        session: d.position,
        label: d.label,
        targets: d.buttes,
        day: d.day,
        start: toTimeInput(d.warmup) || toTimeInput(d.greffe),
        end: toTimeInput(d.finish),
      })),
      entries: exported.map((e) => ({ ...e, club: clubs.get(e.licence) ?? '', clubCode: clubCodes.get(e.licence) ?? '' })),
    });
    c.header('Content-Type', 'application/octet-stream');
    c.header('Content-Disposition', `attachment; filename="${code}-${competition.slug}.ianseo"`);
    return c.body(new Uint8Array(file));
  });

  app.get('/api/admin/competitions/:id/export/csv', async (c) => {
    const competition = await competitionById(idParam(c, 'id'));
    const rows = await db
      .select({ entry: entries, archer: archers, depart: departs })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .innerJoin(departs, eq(entries.departId, departs.id))
      .where(and(eq(archers.competitionId, competition.id), ne(entries.status, 'cancelled')))
      .orderBy(asc(departs.position), asc(archers.lastName));
    const cell = csvCell;
    const header = [
      'Départ',
      'Statut',
      'Licence',
      'Nom',
      'Prénom',
      'Sexe',
      'Club',
      'Arme',
      'Catégorie',
      'Blason',
      'Email',
      'Téléphone',
      "Commentaire de l'archer",
      'Commentaire des organisateurs',
      'Inscrit le',
    ];
    const lines = rows.map(({ entry, archer, depart }) =>
      [
        depart.label,
        entry.status === 'confirmed' ? 'Inscrit' : entry.status === 'pending' ? 'À valider' : entry.status === 'offered' ? 'Place proposée' : "Liste d'attente",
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
        archer.comment,
        archer.note,
        entry.createdAt.toISOString(),
      ]
        .map(cell)
        .join(';'),
    );
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="inscriptions-${competition.slug}.csv"`);
    return c.body('\uFEFF' + [header.map(cell).join(';'), ...lines].join('\r\n') + '\r\n');
  });

  app.get('/api/admin/competitions/:id/greffe', async (c) => {
    return c.json(await greffeData(db, await competitionById(idParam(c, 'id'))));
  });

  const greffeOp = z.discriminatedUnion('kind', [
    z.object({ entryId: z.uuid(), kind: z.literal('present'), value: z.boolean(), at: z.iso.datetime() }),
    z.object({ entryId: z.uuid(), kind: z.literal('paid'), value: z.object({ method: z.enum(PAYMENT_CODES) }).nullable(), at: z.iso.datetime() }),
  ]);

  app.post('/api/admin/competitions/:id/greffe/sync', zValidator('json', z.object({ ops: z.array(greffeOp).max(1000) })), async (c) => {
    const competition = await competitionById(idParam(c, 'id'));
    const result = await applyGreffeOps(db, competition, c.req.valid('json').ops);
    return c.json({ ...result, data: await greffeData(db, competition) });
  });


  app.get('/api/admin/competitions/:id/export/tresorier', async (c) => {
    const competition = await competitionById(idParam(c, 'id'));
    const data = await greffeData(db, competition);
    const archerById = new Map(data.archers.map((a) => [a.id, a]));
    const departById = new Map(data.departs.map((d) => [d.id, d]));
    const euros = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2).replace('.', ','));
    const header = ['Départ', 'Nom', 'Prénom', 'Licence', 'Club', 'Statut', 'Tarif', 'Présent', 'Moyen de paiement', 'Montant encaissé', 'Encaissé le'];
    const lines = data.entries
      .map((e) => ({ e, a: archerById.get(e.archerId)!, d: departById.get(e.departId)! }))
      .sort((x, y) => data.departs.indexOf(x.d) - data.departs.indexOf(y.d) || x.a.lastName.localeCompare(y.a.lastName, 'fr'))
      .map(({ e, a, d }) =>
        [
          d.label,
          a.lastName,
          a.firstName,
          a.licence,
          a.club,
          e.status === 'confirmed' ? 'Inscrit' : 'Annulé après paiement',
          euros(a.price),
          e.presentAt ? 'oui' : 'non',
          e.paymentMethod ? paymentLabel(e.paymentMethod) : '',
          euros(e.paidAmount),
          e.paidAt ? e.paidAt.toISOString() : '',
        ]
          .map(csvCell)
          .join(';'),
      );
    const f = data.finance;
    const summary = [
      [],
      ['Total attendu', euros(f.expected)],
      ['Total encaissé', euros(f.collected)],
      ...Object.entries(f.byMethod).map(([method, m]) => [`dont ${paymentLabel(method)}`, euros(m.amount), `${m.count} paiement(s)`]),
      ['Reste à encaisser (présents)', euros(f.remaining)],
      ['Présents', String(f.present)],
      ['Absents', String(f.absent)],
    ].map((row) => row.map(csvCell).join(';'));
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="tresorier-${competition.slug}.csv"`);
    return c.body('\uFEFF' + [header.map(csvCell).join(';'), ...lines, ...summary].join('\r\n') + '\r\n');
  });

  return app;
}
