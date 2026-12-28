import { expect, test } from '@playwright/test';
import { newCompetition, register, setButtes } from './helpers';

test('la place libérée est proposée au premier de la liste d’attente, qui la confirme', async ({ page, request }) => {
  const competition = await newCompetition(request, { waitlistConfirmHours: 48 });
  const depart = competition.departs[0]!;
  await setButtes(request, depart, 1);
  const tokens: string[] = [];
  for (let i = 0; i < 4; i++)
    tokens.push(await register(request, competition.slug, { licence: `20000${i}A`, lastName: `Inscrit${i}`, club: `Club ${i}`, departIds: [depart.id] }));
  const waiting = await register(request, competition.slug, { licence: '200009A', lastName: 'Attente', departIds: [depart.id] });

  await page.goto(`/inscription/${waiting}`);
  await expect(page.locator('.pill', { hasText: "Liste d'attente" })).toBeVisible();
  await expect(page.getByText('vous aurez 48 h pour le faire')).toBeVisible();

  expect((await request.delete(`/api/registrations/${tokens[0]}/departs/${depart.id}`)).ok()).toBeTruthy();
  await page.reload();
  await expect(page.locator('.pill', { hasText: 'Place proposée' })).toBeVisible();
  await expect(page.getByText('elle vous est réservée jusqu')).toBeVisible();
  await page.getByRole('button', { name: 'Je confirme ma place' }).click();
  await expect(page.locator('.pill', { hasText: 'Inscrit' })).toBeVisible();
  await expect(page.getByAltText('QR code à présenter au greffe')).toBeVisible();
});
