import { FACE_LABELS, findAgeCategory, priceFor, WEAPONS, type Prices, type Weapon } from '../shared/categories';
import type { Mail } from './mailer';
import { archerCard, button, esc, layout, note, paragraph, total as totalBox, type DepartLine } from './mailLayout';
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

const activeDeparts = (list: { entry: Entry; depart: Depart }[]): DepartLine[] =>
  list
    .filter(({ entry }) => entry.status !== 'cancelled')
    .sort((a, b) => a.depart.position - b.depart.position)
    .map(({ entry, depart }) => ({ label: depart.label, position: depart.position, confirmed: entry.status === 'confirmed' }));

const archerName = (archer: Archer) => `${esc(archer.lastName.toUpperCase())} ${esc(archer.firstName)}`;

const archerDetails = (archer: Archer) => [[archer.club, `licence ${archer.licence}`].filter(Boolean).join(' · '), describe(archer)];

export function confirmationMail(settings: Competition, archer: Archer, list: { entry: Entry; depart: Depart }[], publicUrl: string): Mail {
  const price = priceFor(archer.ageCategory, pricesOf(settings));
  const lines = list
    .filter(({ entry }) => entry.status !== 'cancelled')
    .sort((a, b) => a.depart.position - b.depart.position)
    .map(({ entry, depart }) => `- ${depart.label} : ${entry.status === 'confirmed' ? 'inscrit' : "en liste d'attente"}`);
  const confirmed = list.filter(({ entry }) => entry.status === 'confirmed').length;
  const total = price === null ? null : price * confirmed;
  const waiting = list.some(({ entry }) => entry.status === 'waiting');
  const html = layout(settings, publicUrl, {
    preheader: confirmed > 0 ? `Inscription enregistrée, ${formatPrice(total)} à régler au greffe.` : "Inscription enregistrée en liste d'attente.",
    heading: 'Inscription enregistrée',
    body: [
      paragraph(`Bonjour ${esc(archer.firstName)},`),
      paragraph(`Votre inscription au concours <strong>${esc(settings.name)}</strong> est enregistrée.`),
      archerCard({ name: archerName(archer), details: archerDetails(archer), departs: activeDeparts(list) }),
      confirmed > 0 ? totalBox('À régler au greffe à votre arrivée', formatPrice(total)) : '',
      waiting ? note("Si une place se libère sur un départ où vous êtes en liste d'attente, vous serez inscrit automatiquement et prévenu par email.") : '',
      button(manageLink(publicUrl, archer), 'Consulter ou modifier mon inscription'),
      note("Ce lien est personnel : il permet aussi d'annuler l'inscription pour libérer la place."),
    ].join(''),
  });
  return {
    to: archer.email,
    subject: `Inscription — ${settings.name}`,
    html,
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
  const waiting = items.some(({ list }) => list.some(({ entry }) => entry.status === 'waiting'));
  const html = layout(settings, publicUrl, {
    preheader: `${items.length} archers inscrits, ${formatPrice(total)} à régler au greffe.`,
    heading: 'Inscriptions enregistrées',
    body: [
      paragraph('Bonjour,'),
      paragraph(`Les inscriptions de <strong>${items.length} archers</strong> au concours <strong>${esc(settings.name)}</strong> sont enregistrées.`),
      ...items.map(({ archer, list }) =>
        archerCard({
          name: archerName(archer),
          details: archerDetails(archer),
          departs: activeDeparts(list),
          link: { href: manageLink(publicUrl, archer), label: 'Consulter, modifier ou annuler →' },
        }),
      ),
      totalBox('À régler au greffe à votre arrivée', formatPrice(total)),
      waiting ? note("Si une place se libère sur un départ en liste d'attente, l'archer sera inscrit automatiquement et vous serez prévenu par email.") : '',
      note('Chaque lien est personnel à un archer : il permet de modifier ou d’annuler son inscription.'),
    ].join(''),
  });
  return {
    to: items[0]!.archer.email,
    subject: `Inscriptions — ${settings.name}`,
    html,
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
  const html = layout(settings, publicUrl, {
    preheader: `Vous êtes maintenant inscrit au ${depart.label}.`,
    heading: 'Une place s’est libérée',
    body: [
      paragraph(`Bonjour ${esc(archer.firstName)},`),
      paragraph(`Une place s'est libérée : vous passez de la liste d'attente aux inscrits du <strong>${esc(depart.label)}</strong>.`),
      archerCard({ name: archerName(archer), details: archerDetails(archer), departs: [{ label: depart.label, position: depart.position, confirmed: true }] }),
      totalBox('À régler au greffe pour ce départ', formatPrice(price)),
      paragraph("Si vous ne pouvez plus venir, merci d'annuler pour libérer la place."),
      button(manageLink(publicUrl, archer), 'Gérer mon inscription'),
    ].join(''),
  });
  return {
    to: archer.email,
    subject: `Place libérée — ${depart.label} — ${settings.name}`,
    html,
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
  const html = layout(settings, publicUrl, {
    preheader: 'Le lien pour consulter ou modifier votre inscription.',
    heading: 'Votre lien d’inscription',
    body: [
      paragraph(`Bonjour ${esc(archer.firstName)},`),
      paragraph(
        `Voici le lien pour consulter ou modifier l'inscription de <strong>${archerName(archer)}</strong> au concours <strong>${esc(settings.name)}</strong>.`,
      ),
      button(manageLink(publicUrl, archer), 'Ouvrir mon inscription'),
      note("Vous n'avez pas demandé ce lien ? Ignorez simplement cet email."),
    ].join(''),
  });
  return {
    to: archer.email,
    subject: `Votre inscription — ${settings.name}`,
    html,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      `Voici le lien pour consulter ou modifier votre inscription au concours « ${settings.name} » :`,
      manageLink(publicUrl, archer),
    ].join('\n'),
  };
}

export function cancellationMail(
  settings: Competition,
  archer: Archer,
  depart: Depart,
  list: { entry: Entry; depart: Depart }[],
  publicUrl: string,
  by: 'organisateur' | 'archer',
): Mail {
  const remaining = activeDeparts(list);
  const confirmed = remaining.filter((d) => d.confirmed).length;
  const price = priceFor(archer.ageCategory, pricesOf(settings));
  const total = price === null ? null : price * confirmed;
  const what =
    by === 'organisateur'
      ? `l'organisateur a annulé votre inscription au ${depart.label} du concours « ${settings.name} ».`
      : `votre annulation au ${depart.label} du concours « ${settings.name} » est bien prise en compte.`;
  const html = layout(settings, publicUrl, {
    preheader: `Inscription annulée : ${depart.label}.`,
    heading: 'Inscription annulée',
    body: [
      paragraph(`Bonjour ${esc(archer.firstName)},`),
      paragraph(
        by === 'organisateur'
          ? `L'organisateur a annulé votre inscription au <strong>${esc(depart.label)}</strong>.`
          : `Votre annulation au <strong>${esc(depart.label)}</strong> est bien prise en compte.`,
      ),
      remaining.length > 0
        ? archerCard({ name: archerName(archer), details: archerDetails(archer), departs: remaining })
        : paragraph("Vous n'êtes plus inscrit à aucun départ de ce concours."),
      confirmed > 0 ? totalBox('À régler au greffe à votre arrivée', formatPrice(total)) : '',
      by === 'organisateur' ? note("S'il s'agit d'une erreur, contactez l'organisateur (coordonnées en bas de cet email).") : '',
      button(manageLink(publicUrl, archer), remaining.length > 0 ? 'Consulter mon inscription' : "M'inscrire à un autre départ"),
    ].join(''),
  });
  return {
    to: archer.email,
    subject: `Inscription annulée — ${depart.label} — ${settings.name}`,
    html,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      `${what.charAt(0).toUpperCase()}${what.slice(1)}`,
      '',
      ...(remaining.length > 0
        ? ['Vos départs :', ...remaining.map((d) => `- ${d.label} : ${d.confirmed ? 'inscrit' : "en liste d'attente"}`), '']
        : ["Vous n'êtes plus inscrit à aucun départ de ce concours.", '']),
      confirmed > 0 ? `À régler au greffe à votre arrivée : ${formatPrice(total)}.` : '',
      by === 'organisateur' ? "S'il s'agit d'une erreur, contactez l'organisateur." : '',
      `Votre inscription : ${manageLink(publicUrl, archer)}`,
    ]
      .filter((l, i, all) => !(l === '' && all[i - 1] === ''))
      .join('\n'),
  };
}
