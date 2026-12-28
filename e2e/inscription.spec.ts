import { expect, test } from '@playwright/test';
import { newCompetition } from './helpers';

test('un archer s’inscrit, retrouve sa page avec son QR code et ajoute un départ', async ({ page, request }) => {
  const competition = await newCompetition(request);
  await page.goto(`/c/${competition.slug}`);
  await page.getByLabel('N° de licence', { exact: true }).fill('123456A');
  await page.getByLabel('Nom', { exact: true }).fill('Durand');
  await page.getByLabel('Prénom', { exact: true }).fill('Paul');
  await page.getByLabel('Club', { exact: true }).fill('Archers de Riom');
  await page.getByLabel('Homme').check();
  await page.getByLabel('Classique').check();
  await page.getByRole('combobox', { name: /^Catégorie/ }).selectOption('S1');
  await page.locator('label.depart', { hasText: competition.departs[0]!.label }).locator('input').check();
  await page.getByRole('textbox', { name: /^Email/ }).fill('paul@example.org');
  await page.getByRole('textbox', { name: /^Commentaire pour l'organisateur/ }).fill('Arrivée vers 9 h');
  await page.locator('input[type=checkbox][required]').check();
  await page.getByRole('button', { name: "S'inscrire" }).click();

  await expect(page).toHaveURL(/\/inscription\/[^/?]+\?nouveau=1/);
  await expect(page.getByText('Inscription enregistrée')).toBeVisible();
  await expect(page.getByText('Arrivée vers 9 h')).toBeVisible();
  const qr = page.getByAltText('QR code à présenter au greffe');
  await expect(qr).toBeVisible();
  await expect.poll(() => qr.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  await page.locator('.depart', { hasText: competition.departs[1]!.label }).getByRole('button', { name: "M'inscrire" }).click();
  await expect(page.locator('.departs').first()).toContainText(competition.departs[1]!.label);
  await expect(page.locator('.summary .total')).toHaveText(/^20\s?€$/);

  await page.goto(`/c/${competition.slug}/inscrits`);
  await expect(page.getByRole('row', { name: /DURAND Paul Archers de Riom/ }).first()).toBeVisible();
  await expect(page.getByText('123456A')).toHaveCount(0);
});
