import { deflateSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { adminLogin, newCompetition } from './helpers';

const base = deflateSync(
  Buffer.from(
    JSON.stringify([
      { Id: '0990001A', FamilyName: 'LEFÈVRE-DUPONT', GivenName: 'Léa', Gender: 'W', BirthDate: '1990-04-12', CountryName: 'Club Fictif', Status: 0 },
    ]),
  ),
);

test('le formulaire public corrige le nom avec l’orthographe de la FFTA', async ({ page, request }) => {
  const competition = await newCompetition(request);
  await adminLogin(request);
  const imported = await request.post('/api/admin/licensees', { headers: { 'Content-Type': 'application/octet-stream' }, data: base });
  expect(imported.ok(), await imported.text()).toBeTruthy();
  await page.goto(`/c/${competition.slug}`);
  await page.getByLabel('N° de licence', { exact: true }).fill('0990001a');
  await page.getByLabel('Nom', { exact: true }).fill('lefebvre dupont');
  await page.getByLabel('Prénom', { exact: true }).click();
  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('LEFÈVRE-DUPONT');
  await expect(page.getByLabel('Prénom', { exact: true })).toHaveValue('Léa');
  await expect(page.getByText('Nom corrigé en LEFÈVRE-DUPONT.')).toBeVisible();
  await page.getByLabel('Classique').check();
  await page.locator('label.depart', { hasText: competition.departs[0]!.label }).locator('input').check();
  await page.getByRole('textbox', { name: /^Email/ }).fill('lea@example.org');
  await page.locator('input[type=checkbox][required]').check();
  await page.getByRole('button', { name: "S'inscrire" }).click();
  await expect(page.getByText('Inscription enregistrée')).toBeVisible();
  await page.goto(`/c/${competition.slug}/inscrits`);
  await expect(page.getByRole('row', { name: /LEFÈVRE-DUPONT Léa/ })).toBeVisible();
  await request.delete('/api/admin/licensees');
});
