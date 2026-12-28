import { expect, test } from '@playwright/test';
import { adminLogin, newCompetition, register } from './helpers';

test('à partir de la veille, les nouvelles inscriptions se valident dans Inscrits ou au greffe', async ({ page, request }) => {
  const tomorrow = new Date(Date.now() + 24 * 3_600_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  const competition = await newCompetition(request, { startDate: tomorrow, reviewDays: 1 });
  const [d1] = competition.departs;

  await page.goto(`/c/${competition.slug}`);
  await expect(page.getByText('les nouvelles inscriptions doivent être validées')).toBeVisible();
  const token = await register(request, competition.slug, { licence: '300001A', lastName: 'Tardif', departIds: [d1!.id] });
  await register(request, competition.slug, { licence: '300002A', lastName: 'Retard', club: 'Compagnie de Vichy', departIds: [d1!.id] });
  await page.goto(`/inscription/${token}`);
  await expect(page.locator('.pill', { hasText: 'En attente de validation' })).toBeVisible();

  await adminLogin(page.request);
  await page.goto(`/admin/${competition.id}`);
  await page.getByRole('button', { name: 'Les valider' }).click();
  await page.getByRole('button', { name: 'Voir les inscriptions à valider' }).click();
  const row = page.getByRole('row', { name: /TARDIF/ });
  await row.getByRole('button', { name: 'Valider' }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: 'Voir toutes les inscriptions' }).click();
  await expect(row.locator('.pill', { hasText: 'Inscrit' })).toBeVisible();

  await page.goto(`/admin/${competition.id}/greffe`);
  const greffeRow = page.locator('.greffe-row', { hasText: 'RETARD' });
  await expect(greffeRow.locator('.pill', { hasText: 'Inscription à valider' })).toBeVisible();
  await expect(greffeRow.getByRole('button', { name: /^Encaisser/ })).toHaveCount(0);
  await greffeRow.getByRole('button', { name: "Valider l'inscription" }).click();
  await expect(greffeRow.getByRole('button', { name: /^Encaisser/ })).toBeVisible();
  await expect(greffeRow.locator('.pill', { hasText: 'Inscription à valider' })).toHaveCount(0);
});
