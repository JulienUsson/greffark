import { readFile } from 'node:fs/promises';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { createApp } from './app';
import { AzureBlobBackupStore, managedIdentityToken, scheduleBackups } from './backups';
import { schema, seed } from './db';
import { backupAlerts } from './health';
import { ConsoleMailer, SmtpMailer } from './mailer';
import { scheduleMails } from './notifications';

const env = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Variable d'environnement manquante : ${name}`);
  return value;
};

const client = postgres(env('DATABASE_URL'), { max: 5 });
const db = drizzle(client, { schema });
await migrate(db, { migrationsFolder: 'drizzle' });
await seed(db);

const smtpUrl = process.env.SMTP_URL;
const mailer = smtpUrl ? new SmtpMailer(smtpUrl, env('MAIL_FROM')) : new ConsoleMailer();

const oidc = process.env.OIDC_ISSUER
  ? {
      issuer: env('OIDC_ISSUER'),
      clientId: env('OIDC_CLIENT_ID'),
      clientSecret: env('OIDC_CLIENT_SECRET'),
      allowedEmails: env('ADMIN_EMAILS').split(','),
    }
  : undefined;

const publicUrl = env('PUBLIC_URL', 'http://localhost:3000');
const backups = process.env.BACKUP_URL ? new AzureBlobBackupStore(process.env.BACKUP_URL, managedIdentityToken()) : undefined;
const alertEmails = (process.env.ALERT_EMAILS ?? process.env.ADMIN_EMAILS ?? '').split(',');
if (backups) scheduleBackups(db, backups, console.log, backupAlerts(mailer, alertEmails, publicUrl));
scheduleMails(db, mailer, publicUrl);

const app = createApp({
  db,
  mailer,
  backups,
  config: {
    adminPassword: oidc ? undefined : env('ADMIN_PASSWORD'),
    oidc,
    sessionSecret: env('SESSION_SECRET'),
    publicUrl,
  },
});

if (process.env.NODE_ENV === 'production') {
  app.use('/*', serveStatic({ root: './dist/client' }));
  const index = await readFile('./dist/client/index.html', 'utf8');
  app.all('/api/*', (c) => c.json({ error: 'Introuvable' }, 404));
  app.get('*', (c) => c.html(index));
}

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => console.log(`Greffark écoute sur le port ${port}`));
