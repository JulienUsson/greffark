import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL, { onnotice: () => undefined });
await sql`drop schema if exists drizzle cascade`;
await sql`drop schema if exists public cascade`;
await sql`create schema public`;
await sql.end();
