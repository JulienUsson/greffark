import { boolean, date, integer, jsonb, pgTable, serial, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import type { CompetitionStats } from '../../shared/stats';

export const settings = pgTable('settings', {
  id: integer('id').primaryKey().default(1),
  licenseesImportedAt: timestamp('licensees_imported_at', { withTimezone: true }),
});

export const competitions = pgTable('competitions', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  stats: jsonb('stats').$type<CompetitionStats>(),
  name: text('name').notNull().default('Concours salle 18 m'),
  startDate: date('start_date', { mode: 'string' }),
  endDate: date('end_date', { mode: 'string' }),
  venue: text('venue').notNull().default(''),
  address: text('address').notNull().default(''),
  mentions: text('mentions').notNull().default(''),
  contactName: text('contact_name').notNull().default(''),
  contactPhone: text('contact_phone').notNull().default(''),
  contactEmail: text('contact_email').notNull().default(''),
  info: text('info').notNull().default(''),
  registrationOpen: boolean('registration_open').notNull().default(false),
  publicList: boolean('public_list').notNull().default(true),
  publicPlan: boolean('public_plan').notNull().default(false),
  reminderDays: integer('reminder_days').notNull().default(3),
  waitlistConfirmHours: integer('waitlist_confirm_hours').notNull().default(48),
  reviewDays: integer('review_days').default(1),
  notifyMode: text('notify_mode').$type<NotifyMode>().notNull().default('off'),
  notifyEmails: text('notify_emails').notNull().default(''),
  digestSentAt: timestamp('digest_sent_at', { withTimezone: true }),
  priceYouth: integer('price_youth').default(700),
  priceAdult: integer('price_adult').default(1000),
  priceBeginner: integer('price_beginner'),
  organizer: text('organizer').notNull().default(''),
  coordinates: text('coordinates').notNull().default(''),
  referees: text('referees').notNull().default(''),
  highlight: text('highlight').notNull().default(''),
  registrationDeadline: date('registration_deadline', { mode: 'string' }),
  shootingStart: text('shooting_start').notNull().default("À l'issue des 3 volées d'échauffement"),
  payments: text('payments').notNull().default('cb,especes,cheque'),
  rewards: text('rewards').notNull().default(''),
  teams: text('teams').notNull().default(''),
  excludedCategories: text('excluded_categories').notNull().default(''),
  closing: text('closing').notNull().default('Amitiés sportives.'),
});

export const licensees = pgTable('licensees', {
  licence: text('licence').primaryKey(),
  lastName: text('last_name').notNull(),
  firstName: text('first_name').notNull(),
  sex: text('sex').notNull(),
  birthYear: integer('birth_year'),
  club: text('club').notNull(),
  clubCode: text('club_code').notNull().default(''),
  status: integer('status').notNull().default(0),
});

export const departs = pgTable('departs', {
  id: serial('id').primaryKey(),
  competitionId: integer('competition_id')
    .notNull()
    .references(() => competitions.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  label: text('label').notNull(),
  buttes: integer('buttes').notNull().default(15),
  day: text('day').notNull().default(''),
  greffe: text('greffe').notNull().default(''),
  warmup: text('warmup').notNull().default(''),
  results: text('results').notNull().default(''),
  finish: text('finish').notNull().default(''),
  rhythm: text('rhythm').notNull().default(''),
  manualPlan: boolean('manual_plan').notNull().default(false),
});

export const assets = pgTable('assets', {
  id: serial('id').primaryKey(),
  competitionId: integer('competition_id')
    .notNull()
    .references(() => competitions.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<AssetKind>().notNull(),
  position: integer('position').notNull().default(0),
  mime: text('mime').notNull(),
  data: text('data').notNull(),
});

export const archers = pgTable(
  'archers',
  {
  id: uuid('id').primaryKey().defaultRandom(),
  competitionId: integer('competition_id')
    .notNull()
    .references(() => competitions.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  licence: text('licence').notNull(),
  lastName: text('last_name').notNull(),
  firstName: text('first_name').notNull(),
  sex: text('sex').notNull(),
  club: text('club').notNull(),
  weapon: text('weapon').notNull(),
  ageCategory: text('age_category').notNull(),
  trispot: boolean('trispot').notNull().default(false),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  note: text('note').notNull().default(''),
  comment: text('comment').notNull().default(''),
  reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.competitionId, t.licence)],
);

export const entries = pgTable(
  'entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    archerId: uuid('archer_id')
      .notNull()
      .references(() => archers.id, { onDelete: 'cascade' }),
    departId: integer('depart_id')
      .notNull()
      .references(() => departs.id, { onDelete: 'cascade' }),
    status: text('status').$type<EntryStatus>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    butte: integer('butte'),
    letter: text('letter'),
    presentAt: timestamp('present_at', { withTimezone: true }),
    presentChangedAt: timestamp('present_changed_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    paidAmount: integer('paid_amount'),
    paymentMethod: text('payment_method'),
    paidChangedAt: timestamp('paid_changed_at', { withTimezone: true }),
    offerExpiresAt: timestamp('offer_expires_at', { withTimezone: true }),
  },
  (t) => [unique().on(t.archerId, t.departId)],
);

export type EntryStatus = 'confirmed' | 'pending' | 'offered' | 'waiting' | 'cancelled';
export type NotifyMode = 'off' | 'each' | 'daily';
export type AssetKind = 'header-left' | 'header-right' | 'partner';
export type Archer = typeof archers.$inferSelect;
export type Depart = typeof departs.$inferSelect;
export type Licensee = typeof licensees.$inferSelect;
export type Entry = typeof entries.$inferSelect;
export type Competition = typeof competitions.$inferSelect;
