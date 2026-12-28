import { expect, type APIRequestContext } from '@playwright/test';

export type Depart = { id: number; label: string };
export type Competition = { id: number; slug: string; departs: Depart[] };
export type ArcherInput = {
  licence: string;
  lastName: string;
  firstName?: string;
  club?: string;
  sex?: 'F' | 'H';
  weapon?: 'CL' | 'CO' | 'BB';
  ageCategory?: string;
  departIds: number[];
  email?: string;
};

let counter = 0;

export async function adminLogin(request: APIRequestContext): Promise<void> {
  const res = await request.post('/api/admin/login', { data: { password: 'e2e' } });
  expect(res.ok()).toBeTruthy();
}

export async function newCompetition(request: APIRequestContext, settings: Record<string, unknown> = {}): Promise<Competition> {
  await adminLogin(request);
  const created = await request.post('/api/admin/competitions', { data: { name: `Concours e2e ${Date.now()} ${++counter}` } });
  expect(created.status()).toBe(201);
  const { id, slug } = await created.json();
  const overview = await (await request.get(`/api/admin/competitions/${id}/overview`)).json();
  const put = await request.put(`/api/admin/competitions/${id}`, {
    data: { ...overview.settings, registrationOpen: true, startDate: '2099-01-10', venue: 'Gymnase', address: 'Lempdes', ...settings },
  });
  expect(put.ok(), await put.text()).toBeTruthy();
  const pub = await (await request.get(`/api/competitions/${slug}`)).json();
  return { id, slug, departs: pub.departs.map((d: Depart) => ({ id: d.id, label: d.label })) };
}

export async function setButtes(request: APIRequestContext, depart: Depart & { position?: number }, buttes: number, position = 1): Promise<void> {
  const res = await request.put(`/api/admin/departs/${depart.id}`, { data: { label: depart.label, buttes, position } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

export async function register(request: APIRequestContext, slug: string, archer: ArcherInput): Promise<string> {
  const res = await request.post(`/api/competitions/${slug}/registrations`, {
    data: {
      archers: [{ firstName: 'Test', club: 'Arc Club Lempdes', sex: 'H', weapon: 'CL', ageCategory: 'S1', trispot: false, ...archer }],
      email: archer.email ?? 'archer@example.org',
      consent: true,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).registrations[0].token;
}
