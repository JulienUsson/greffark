import { expect, test } from '@playwright/test';
import { adminLogin, newCompetition, register } from './helpers';

test('le greffe pointe et encaisse, y compris hors ligne, puis synchronise', async ({ page, context, request }) => {
  const competition = await newCompetition(request);
  const [d1, d2] = competition.departs;
  const martin = await register(request, competition.slug, { licence: '100001A', lastName: 'Martin', ageCategory: 'U18', departIds: [d1!.id, d2!.id] });
  await register(request, competition.slug, { licence: '100002A', lastName: 'Bernard', club: 'Compagnie de Vichy', departIds: [d1!.id] });
  await adminLogin(page.request);

  await page.goto(`/greffe/${martin}`);
  await expect(page).toHaveURL(new RegExp(`/admin/${competition.id}/greffe`));
  const martinRow = page.locator('.greffe-row', { hasText: 'MARTIN' });
  await expect(martinRow).toHaveClass(/highlighted/);
  await expect(martinRow.locator('.licence-check')).toContainText('100001A');
  await expect(martinRow.locator('.licence-check')).toContainText('base FFTA non importée');
  await martinRow.getByRole('button', { name: /^Encaisser/ }).click();
  await expect(martinRow.getByText(`Encaisser aussi le ${d2!.label}`)).toBeVisible();
  await martinRow.getByRole('button', { name: 'Espèces' }).click();
  await expect(martinRow.getByText('Payé 7 € · Espèces')).toBeVisible();
  await expect(page.locator('.sync-badge')).toContainText('Synchronisé');

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.sync-badge')).toContainText('Hors ligne');
  const bernardRow = page.locator('.greffe-row', { hasText: 'BERNARD' });
  await bernardRow.getByRole('button', { name: 'Pointer présent' }).click();
  await bernardRow.getByRole('button', { name: /^Encaisser/ }).click();
  await bernardRow.getByRole('button', { name: 'Carte bancaire' }).click();
  await expect(page.locator('.sync-badge')).toContainText('2 actions en attente');

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('.sync-badge')).toContainText('Synchronisé');

  const overview = await (await page.request.get(`/api/admin/competitions/${competition.id}/overview`)).json();
  expect(overview.finance).toMatchObject({ collected: 2400, present: 2, byMethod: { especes: { count: 2, amount: 1400 }, cb: { count: 1, amount: 1000 } } });
  const csv = await (await page.request.get(`/api/admin/competitions/${competition.id}/export/tresorier`)).text();
  expect(csv).toContain('24,00');
});
