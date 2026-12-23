import { FACE_LABELS, findAgeCategory, priceFor, WEAPONS, type Prices, type Weapon } from '../shared/categories';
import type { Mail } from './mailer';
import { archerFace } from './registrations';
import type { Archer, Depart, Entry, Competition } from './db/schema';

export function formatPrice(cents: number | null): string {
  if (cents === null) return 'tarif à préciser';
  return `${(cents / 100).toFixed(2).replace('.', ',').replace(',00', '')} €`;
}

export function pricesOf(settings: Competition): Prices {
  return { youth: settings.priceYouth, adult: settings.priceAdult, beginner: settings.priceBeginner };
}

function describe(archer: Archer): string {
  const weapon = WEAPONS.find((w) => w.code === (archer.weapon as Weapon))?.label ?? archer.weapon;
  const category = findAgeCategory(archer.ageCategory)?.label ?? archer.ageCategory;
  return `${weapon}, ${category} ${archer.sex === 'F' ? 'femme' : 'homme'}, ${FACE_LABELS[archerFace(archer)].toLowerCase()}`;
}

function manageLink(publicUrl: string, archer: Archer): string {
  return `${publicUrl.replace(/\/$/, '')}/inscription/${archer.token}`;
}

export function confirmationMail(settings: Competition, archer: Archer, list: { entry: Entry; depart: Depart }[], publicUrl: string): Mail {
  const price = priceFor(archer.ageCategory, pricesOf(settings));
  const lines = list
    .filter(({ entry }) => entry.status !== 'cancelled')
    .sort((a, b) => a.depart.position - b.depart.position)
    .map(({ entry, depart }) => `- ${depart.label} : ${entry.status === 'confirmed' ? 'inscrit' : "en liste d'attente"}`);
  const confirmed = list.filter(({ entry }) => entry.status === 'confirmed').length;
  const total = price === null ? null : price * confirmed;
  return {
    to: archer.email,
    subject: `Inscription — ${settings.name}`,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      `Votre inscription au concours « ${settings.name} » est enregistrée.`,
      `${archer.lastName.toUpperCase()} ${archer.firstName} — licence ${archer.licence} — ${archer.club}`,
      describe(archer),
      '',
      ...lines,
      '',
      confirmed > 0 ? `À régler au greffe à votre arrivée : ${formatPrice(total)}.` : '',
      list.some(({ entry }) => entry.status === 'waiting')
        ? "Si une place se libère sur un départ où vous êtes en liste d'attente, vous serez inscrit automatiquement et prévenu par email."
        : '',
      '',
      `Pour consulter, modifier ou annuler votre inscription : ${manageLink(publicUrl, archer)}`,
    ]
      .filter((l, i, all) => !(l === '' && all[i - 1] === ''))
      .join('\n'),
  };
}

export function groupConfirmationMail(settings: Competition, items: { archer: Archer; list: { entry: Entry; depart: Depart }[] }[], publicUrl: string): Mail {
  const prices = pricesOf(settings);
  let total: number | null = 0;
  const blocks = items.flatMap(({ archer, list }) => {
    const confirmed = list.filter(({ entry }) => entry.status === 'confirmed').length;
    const price = priceFor(archer.ageCategory, prices);
    total = total === null || price === null ? null : total + price * confirmed;
    return [
      `${archer.lastName.toUpperCase()} ${archer.firstName} — licence ${archer.licence} — ${archer.club}`,
      describe(archer),
      ...list
        .filter(({ entry }) => entry.status !== 'cancelled')
        .sort((a, b) => a.depart.position - b.depart.position)
        .map(({ entry, depart }) => `- ${depart.label} : ${entry.status === 'confirmed' ? 'inscrit' : "en liste d'attente"}`),
      `Consulter, modifier ou annuler : ${manageLink(publicUrl, archer)}`,
      '',
    ];
  });
  return {
    to: items[0]!.archer.email,
    subject: `Inscriptions — ${settings.name}`,
    text: [
      'Bonjour,',
      '',
      `Les inscriptions de ${items.length} archers au concours « ${settings.name} » sont enregistrées.`,
      '',
      ...blocks,
      `À régler au greffe à votre arrivée : ${formatPrice(total)}.`,
      items.some(({ list }) => list.some(({ entry }) => entry.status === 'waiting'))
        ? "Si une place se libère sur un départ en liste d'attente, l'archer sera inscrit automatiquement et vous serez prévenu par email."
        : '',
    ]
      .filter((l, i, all) => !(l === '' && all[i - 1] === ''))
      .join('\n'),
  };
}

export function promotionMail(settings: Competition, archer: Archer, depart: Depart, publicUrl: string): Mail {
  const price = priceFor(archer.ageCategory, pricesOf(settings));
  return {
    to: archer.email,
    subject: `Place libérée — ${depart.label} — ${settings.name}`,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      `Une place s'est libérée : vous êtes maintenant inscrit au ${depart.label} du concours « ${settings.name} ».`,
      `À régler au greffe à votre arrivée : ${formatPrice(price)} pour ce départ.`,
      '',
      `Si vous ne pouvez plus venir, merci d'annuler pour libérer la place : ${manageLink(publicUrl, archer)}`,
    ].join('\n'),
  };
}

export function linkMail(settings: Competition, archer: Archer, publicUrl: string): Mail {
  return {
    to: archer.email,
    subject: `Votre inscription — ${settings.name}`,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      `Voici le lien pour consulter ou modifier votre inscription au concours « ${settings.name} » :`,
      manageLink(publicUrl, archer),
    ].join('\n'),
  };
}
