import { boolean, integer, pgTable, serial, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

export const settings = pgTable('settings', {
  id: integer('id').primaryKey().default(1),
  name: text('name').notNull().default('Concours salle 18 m'),
  location: text('location').notNull().default(''),
  dates: text('dates').notNull().default(''),
  info: text('info').notNull().default(''),
  registrationOpen: boolean('registration_open').notNull().default(false),
  priceYouth: integer('price_youth').default(700),
  priceAdult: integer('price_adult').default(1000),
  priceBeginner: integer('price_beginner'),
});

export const departs = pgTable('departs', {
  id: serial('id').primaryKey(),
  position: integer('position').notNull(),
  label: text('label').notNull(),
  buttes: integer('buttes').notNull().default(15),
});

export const archers = pgTable('archers', {
  id: uuid('id').primaryKey().defaultRandom(),
  token: text('token').notNull().unique(),
  licence: text('licence').notNull().unique(),
  lastName: text('last_name').notNull(),
  firstName: text('first_name').notNull(),
  sex: text('sex').notNull(),
  club: text('club').notNull(),
  weapon: text('weapon').notNull(),
  ageCategory: text('age_category').notNull(),
  trispot: boolean('trispot').notNull().default(false),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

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
  },
  (t) => [unique().on(t.archerId, t.departId)],
);

export type EntryStatus = 'confirmed' | 'waiting' | 'cancelled';
export type Archer = typeof archers.$inferSelect;
export type Depart = typeof departs.$inferSelect;
export type Entry = typeof entries.$inferSelect;
export type Settings = typeof settings.$inferSelect;
