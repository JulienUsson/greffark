import { expect, test } from '@playwright/test';
import { adminLogin, newCompetition, register } from './helpers';

test('l’édition manuelle du plan signale les règles non respectées', async ({ page, request }) => {
  const competition = await newCompetition(request);
  const depart = competition.departs[0]!;
  for (const [i, club] of ['Lempdes', 'Riom', 'Vichy', 'Thiers'].entries()) {
    await register(request, competition.slug, { licence: `30000${i}A`, lastName: `Archer${i}`, club: `Arc ${club}`, departIds: [depart.id] });
  }
  await adminLogin(page.request);
  await page.goto(`/admin/${competition.id}?onglet=plan`);
  await expect(page.locator('.butte .who')).toHaveCount(4);
  await expect(page.locator('.plan-warnings')).toHaveCount(0);

  await page.getByRole('button', { name: 'Modifier le placement' }).click();
  const occupied = page.locator('.butte').filter({ has: page.locator('.who') });
  await expect(occupied).toHaveCount(1);
  await occupied.locator('.slot.editable', { hasText: 'Arc Lempdes' }).click();
  await page
    .locator('.butte')
    .filter({ hasNot: page.locator('.who') })
    .first()
    .locator('.slot.editable')
    .first()
    .click();

  await expect(page.locator('.plan-warnings')).toContainText('un archer seul');
  await expect(page.getByRole('button', { name: 'Revenir au placement automatique' })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Revenir au placement automatique' }).click();
  await expect(page.locator('.plan-warnings')).toHaveCount(0);
});
