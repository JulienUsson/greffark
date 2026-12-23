import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const DEFAULT_DEPARTS = ['Départ 1', 'Départ 2', 'Départ 3'];

export async function seed(db: Db): Promise<void> {
  await db.insert(schema.settings).values({ id: 1 }).onConflictDoNothing();
  const [existing] = await db.select({ id: schema.competitions.id }).from(schema.competitions).limit(1);
  if (existing) return;
  const [competition] = await db.insert(schema.competitions).values({ slug: 'concours-salle-18-m' }).returning();
  await db.insert(schema.departs).values(DEFAULT_DEPARTS.map((label, i) => ({ competitionId: competition!.id, label, position: i + 1 })));
}

export { schema };
