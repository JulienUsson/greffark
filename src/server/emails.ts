import { FACE_LABELS, findAgeCategory, priceFor, WEAPONS, type Prices, type Weapon } from '../shared/categories';
import { dayLabel, formatTime, isIsoDate, mapsUrl, PAYMENT_METHODS, splitList } from '../shared/mandat';
import type { Mail } from './mailer';
import { archerCard, button, esc, layout, note, paragraph, total as totalBox, type DepartLine } from './mailLayout';
import { archerFace } from './registrations';
import type { Archer, Depart, Entry, EntryStatus, Competition } from './db/schema';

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

export function waitingHint(settings: Pick<Competition, 'waitlistConfirmHours'>, who: 'vous' | 'groupe'): string {
  const hours = settings.waitlistConfirmHours;
  if (!hours) {
    return who === 'vous'
      ? "Si une place se libère sur un départ où vous êtes en liste d'attente, vous serez inscrit automatiquement et prévenu par email."
      : "Si une place se libère sur un départ en liste d'attente, l'archer sera inscrit automatiquement et vous serez prévenu par email.";
  }
  return who === 'vous'
    ? `Si une place se libère sur un départ où vous êtes en liste d'attente, vous recevrez un email pour la confirmer : vous aurez ${hours} h pour le faire, sinon elle sera proposée à l'archer suivant.`
    : `Si une place se libère sur un départ en liste d'attente, vous recevrez un email pour la confirmer : vous aurez ${hours} h pour le faire, sinon elle sera proposée à l'archer suivant.`;
}

export function formatDeadline(date: Date): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    .format(date)
    .replace(':', ' h ');
}

function manageLink(publicUrl: string, archer: Archer): string {
  return `${publicUrl.replace(/\/$/, '')}/inscription/${archer.token}`;
}

const activeDeparts = (list: { entry: Entry; depart: Depart }[]): DepartLine[] =>
  list
    .filter(({ entry }) => entry.status !== 'cancelled')
    .sort((a, b) => a.depart.position - b.depart.position)
    .map(({ entry, depart }) => ({ label: depart.label, position: depart.position, confirmed: entry.status === 'confirmed', pending: entry.status === 'pending' }));

export const entryText = (status: EntryStatus) =>
  status === 'confirmed'
    ? 'inscrit'
    : status === 'pending'
      ? "à valider par l'organisateur"
      : status === 'offered'
        ? 'place proposée, à confirmer'
        : status === 'waiting'
          ? "en liste d'attente"
          : 'annulé';

const REVIEW_NOTE =
  "À l'approche du concours, les nouvelles inscriptions doivent être validées par l'organisateur : vous recevrez un email dès qu'il l'aura fait. Rien n'est à régler tant qu'elle n'est pas validée.";

const archerName = (archer: Archer) => `${esc(archer.lastName.toUpperCase())} ${esc(archer.firstName)}`;

const archerDetails = (archer: Archer) => [
  [archer.club, `licence ${archer.licence}`].filter(Boolean).join(' · '),
  describe(archer),
  ...(archer.comment ? [`Commentaire : ${archer.comment}`] : []),
];

export function confirmationMail(settings: Competition, archer: Archer, list: { entry: Entry; depart: Depart }[], publicUrl: string): Mail {
  const price = priceFor(archer.ageCategory, pricesOf(settings));
  const lines = list
    .filter(({ entry }) => entry.status !== 'cancelled')
    .sort((a, b) => a.depart.position - b.depart.position)
    .map(({ entry, depart }) => `- ${depart.label} : ${entryText(entry.status)}`);
  const confirmed = list.filter(({ entry }) => entry.status === 'confirmed').length;
  const total = price === null ? null : price * confirmed;
  const waiting = list.some(({ entry }) => entry.status === 'waiting');
  const pending = list.some(({ entry }) => entry.status === 'pending');
  const html = layout(settings, publicUrl, {
    preheader:
      confirmed > 0
        ? `Inscription enregistrée, ${formatPrice(total)} à régler au greffe.`
        : pending
          ? "Inscription reçue, en attente de validation par l'organisateur."
          : "Inscription enregistrée en liste d'attente.",
    heading: confirmed === 0 && pending ? 'Inscription reçue' : 'Inscription enregistrée',
    body: [
      paragraph(`Bonjour ${esc(archer.firstName)},`),
      paragraph(`Votre inscription au concours <strong>${esc(settings.name)}</strong> est enregistrée.`),
      archerCard({ name: archerName(archer), details: archerDetails(archer), departs: activeDeparts(list) }),
      confirmed > 0 ? totalBox('À régler au greffe à votre arrivée', formatPrice(total)) : '',
      pending ? paragraph(esc(REVIEW_NOTE)) : '',
      waiting ? note(waitingHint(settings, 'vous')) : '',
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
      archer.comment ? `Votre commentaire : ${archer.comment}` : '',
      '',
      ...lines,
      '',
      confirmed > 0 ? `À régler au greffe à votre arrivée : ${formatPrice(total)}.` : '',
      pending ? REVIEW_NOTE : '',
      list.some(({ entry }) => entry.status === 'waiting')
        ? waitingHint(settings, 'vous')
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
        .map(({ entry, depart }) => `- ${depart.label} : ${entryText(entry.status)}`),
      `Consulter, modifier ou annuler : ${manageLink(publicUrl, archer)}`,
      '',
    ];
  });
  const waiting = items.some(({ list }) => list.some(({ entry }) => entry.status === 'waiting'));
  const pending = items.some(({ list }) => list.some(({ entry }) => entry.status === 'pending'));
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
      pending ? paragraph(esc(REVIEW_NOTE)) : '',
      waiting ? note(waitingHint(settings, 'groupe')) : '',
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
      pending ? REVIEW_NOTE : '',
      items.some(({ list }) => list.some(({ entry }) => entry.status === 'waiting'))
        ? waitingHint(settings, 'groupe')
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

export function pendingPromotionMail(settings: Competition, archer: Archer, depart: Depart, publicUrl: string): Mail {
  const html = layout(settings, publicUrl, {
    preheader: `Une place s'est libérée au ${depart.label}, l'organisateur doit valider votre inscription.`,
    heading: 'Une place s’est libérée',
    body: [
      paragraph(`Bonjour ${esc(archer.firstName)},`),
      paragraph(
        `Une place s'est libérée au <strong>${esc(depart.label)}</strong> et vous êtes le premier de la liste d'attente. Comme le concours approche, l'organisateur doit valider votre inscription : vous recevrez un email dès qu'il l'aura fait.`,
      ),
      archerCard({ name: archerName(archer), details: archerDetails(archer), departs: [{ label: depart.label, position: depart.position, confirmed: false, pending: true }] }),
      paragraph("Si vous ne pouvez plus venir, merci d'annuler pour libérer la place."),
      button(manageLink(publicUrl, archer), 'Gérer mon inscription'),
    ].join(''),
  });
  return {
    to: archer.email,
    subject: `Place libérée, à valider — ${depart.label} — ${settings.name}`,
    html,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      `Une place s'est libérée au ${depart.label} du concours « ${settings.name} » et vous êtes le premier de la liste d'attente.`,
      "Comme le concours approche, l'organisateur doit valider votre inscription : vous recevrez un email dès qu'il l'aura fait.",
      '',
      `Si vous ne pouvez plus venir, merci d'annuler pour libérer la place : ${manageLink(publicUrl, archer)}`,
    ].join('\n'),
  };
}

export function reviewedMail(settings: Competition, archer: Archer, depart: Depart, accepted: boolean, publicUrl: string): Mail {
  const price = priceFor(archer.ageCategory, pricesOf(settings));
  const html = layout(settings, publicUrl, {
    preheader: accepted ? `Votre inscription au ${depart.label} est validée.` : `Votre inscription au ${depart.label} n'a pas pu être validée.`,
    heading: accepted ? 'Inscription validée' : 'Inscription non validée',
    body: accepted
      ? [
          paragraph(`Bonjour ${esc(archer.firstName)},`),
          paragraph(`L'organisateur a validé votre inscription au <strong>${esc(depart.label)}</strong> du concours <strong>${esc(settings.name)}</strong>.`),
          archerCard({ name: archerName(archer), details: archerDetails(archer), departs: [{ label: depart.label, position: depart.position, confirmed: true }] }),
          totalBox('À régler au greffe pour ce départ', formatPrice(price)),
          paragraph("Si vous ne pouvez plus venir, merci d'annuler pour libérer la place."),
          button(manageLink(publicUrl, archer), 'Gérer mon inscription'),
        ].join('')
      : [
          paragraph(`Bonjour ${esc(archer.firstName)},`),
          paragraph(
            `L'organisateur n'a pas pu valider votre inscription au <strong>${esc(depart.label)}</strong> du concours <strong>${esc(settings.name)}</strong>. Pour toute question, contactez-le.`,
          ),
          button(manageLink(publicUrl, archer), 'Voir mon inscription'),
        ].join(''),
  });
  return {
    to: archer.email,
    subject: `${accepted ? 'Inscription validée' : 'Inscription non validée'} — ${depart.label} — ${settings.name}`,
    html,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      accepted
        ? `L'organisateur a validé votre inscription au ${depart.label} du concours « ${settings.name} ».`
        : `L'organisateur n'a pas pu valider votre inscription au ${depart.label} du concours « ${settings.name} ». Pour toute question, contactez-le.`,
      accepted ? `À régler au greffe pour ce départ : ${formatPrice(price)}.` : '',
      '',
      `Votre inscription : ${manageLink(publicUrl, archer)}`,
    ].join('\n'),
  };
}

export function offerMail(settings: Competition, archer: Archer, depart: Depart, expiresAt: Date, publicUrl: string): Mail {
  const price = priceFor(archer.ageCategory, pricesOf(settings));
  const deadline = formatDeadline(expiresAt);
  const html = layout(settings, publicUrl, {
    preheader: `Une place s'est libérée au ${depart.label} : confirmez-la avant ${deadline}.`,
    heading: 'Une place vous attend',
    body: [
      paragraph(`Bonjour ${esc(archer.firstName)},`),
      paragraph(
        `Une place s'est libérée au <strong>${esc(depart.label)}</strong> et elle vous est réservée. Confirmez-la avant le <strong>${esc(deadline)}</strong> : passé ce délai, elle sera proposée à l'archer suivant de la liste d'attente.`,
      ),
      archerCard({ name: archerName(archer), details: archerDetails(archer), departs: [{ label: depart.label, position: depart.position, confirmed: false, detail: `à confirmer avant le ${deadline}` }] }),
      button(manageLink(publicUrl, archer), 'Confirmer ou refuser la place'),
      totalBox('À régler au greffe pour ce départ', formatPrice(price)),
      note("Vous ne pouvez plus venir ? Refusez la place depuis le même lien : elle ira tout de suite à l'archer suivant."),
    ].join(''),
  });
  return {
    to: archer.email,
    subject: `Place disponible à confirmer — ${depart.label} — ${settings.name}`,
    html,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      `Une place s'est libérée au ${depart.label} du concours « ${settings.name} » et elle vous est réservée.`,
      `Confirmez-la avant le ${deadline} : passé ce délai, elle sera proposée à l'archer suivant de la liste d'attente.`,
      '',
      `Confirmer ou refuser : ${manageLink(publicUrl, archer)}`,
      `À régler au greffe pour ce départ : ${formatPrice(price)}.`,
    ].join('\n'),
  };
}

export function offerExpiredMail(settings: Competition, archer: Archer, depart: Depart, publicUrl: string): Mail {
  const html = layout(settings, publicUrl, {
    preheader: `La place proposée au ${depart.label} n'a pas été confirmée à temps.`,
    heading: 'Délai de confirmation dépassé',
    body: [
      paragraph(`Bonjour ${esc(archer.firstName)},`),
      paragraph(
        `La place qui vous était proposée au <strong>${esc(depart.label)}</strong> n'a pas été confirmée dans le délai : elle a été proposée à l'archer suivant de la liste d'attente.`,
      ),
      paragraph("Vous pouvez vous remettre en liste d'attente depuis votre page d'inscription, tant que les inscriptions sont ouvertes."),
      button(manageLink(publicUrl, archer), 'Mon inscription'),
    ].join(''),
  });
  return {
    to: archer.email,
    subject: `Place non confirmée — ${depart.label} — ${settings.name}`,
    html,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      `La place qui vous était proposée au ${depart.label} du concours « ${settings.name} » n'a pas été confirmée dans le délai : elle a été proposée à l'archer suivant de la liste d'attente.`,
      '',
      `Vous pouvez vous remettre en liste d'attente depuis votre page d'inscription : ${manageLink(publicUrl, archer)}`,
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

export function departDay(depart: Depart, settings: Competition): string {
  return isIsoDate(depart.day) ? depart.day : (settings.startDate ?? '');
}

export function reminderMail(
  settings: Competition,
  archer: Archer,
  list: { entry: Entry; depart: Depart }[],
  publicUrl: string,
  targets?: Map<string, string>,
): Mail {
  const active = list.filter(({ entry }) => entry.status !== 'cancelled').sort((a, b) => a.depart.position - b.depart.position);
  const detail = ({ entry, depart }: { entry: Entry; depart: Depart }) => {
    const day = departDay(depart, settings);
    const target = entry.status === 'confirmed' ? targets?.get(entry.id) : undefined;
    return [day && dayLabel(day), depart.greffe && `greffe ${formatTime(depart.greffe)}`, target && `cible ${target}`].filter(Boolean).join(' · ');
  };
  const confirmed = active.filter(({ entry }) => entry.status === 'confirmed').length;
  const price = priceFor(archer.ageCategory, pricesOf(settings));
  const total = price === null ? null : price * confirmed;
  const map = mapsUrl(settings.coordinates, settings.address);
  const payments = splitList(settings.payments)
    .map((code) => PAYMENT_METHODS.find((m) => m.code === code)?.label ?? code)
    .join(', ');
  const first = active.find(({ entry }) => entry.status === 'confirmed');
  const firstDay = first ? departDay(first.depart, settings) : '';
  const html = layout(settings, publicUrl, {
    preheader: `Récapitulatif avant le concours${firstDay ? ` de ${dayLabel(firstDay).toLowerCase()}` : ''} : horaires, lieu et montant à régler.`,
    heading: 'C’est bientôt !',
    body: [
      paragraph(`Bonjour ${esc(archer.firstName)},`),
      paragraph(`Le concours <strong>${esc(settings.name)}</strong> approche. Voici votre récapitulatif.`),
      archerCard({
        name: archerName(archer),
        details: archerDetails(archer),
        departs: active.map((item) => ({
          label: item.depart.label,
          position: item.depart.position,
          confirmed: item.entry.status === 'confirmed',
          pending: item.entry.status === 'pending',
          detail: detail(item),
        })),
      }),
      settings.venue || settings.address
        ? paragraph(
            `<strong>Lieu</strong> : ${esc([settings.venue, settings.address].filter(Boolean).join(' — '))}${map ? ` · <a href="${esc(map)}" style="color:#1f6fd1">itinéraire</a>` : ''}`,
          )
        : '',
      confirmed > 0 ? totalBox('À régler au greffe à votre arrivée', formatPrice(total)) : '',
      payments ? note(`Paiements acceptés : ${esc(payments)}.`) : '',
      active.some(({ entry }) => entry.status === 'waiting')
        ? note("Vous êtes encore en liste d'attente sur un départ : vous serez prévenu par email si une place se libère.")
        : '',
      paragraph("Vous ne pouvez plus venir ? Merci de vous désister : votre place ira à un archer en liste d'attente."),
      button(manageLink(publicUrl, archer), 'Gérer mon inscription'),
    ].join(''),
  });
  return {
    to: archer.email,
    subject: `Rappel — ${settings.name}${firstDay ? ` — ${dayLabel(firstDay)}` : ''}`,
    html,
    text: [
      `Bonjour ${archer.firstName},`,
      '',
      `Le concours « ${settings.name} » approche. Voici votre récapitulatif.`,
      '',
      ...active.map(
        (item) => `- ${item.depart.label} : ${entryText(item.entry.status)}${detail(item) ? ` (${detail(item)})` : ''}`,
      ),
      '',
      settings.venue || settings.address ? `Lieu : ${[settings.venue, settings.address].filter(Boolean).join(' — ')}` : '',
      map ? `Itinéraire : ${map}` : '',
      confirmed > 0 ? `À régler au greffe à votre arrivée : ${formatPrice(total)}.` : '',
      payments ? `Paiements acceptés : ${payments}.` : '',
      '',
      `Vous ne pouvez plus venir ? Merci de vous désister pour libérer votre place : ${manageLink(publicUrl, archer)}`,
    ]
      .filter((l, i, all) => !(l === '' && all[i - 1] === ''))
      .join('\n'),
  };
}

export type Fill = { label: string; confirmed: number; capacity: number; waiting: number };

export type OrganizerEvent =
  | { kind: 'inscription'; items: { archer: Archer; list: { entry: Entry; depart: Depart }[] }[] }
  | { kind: 'ajout'; archer: Archer; depart: Depart; status: EntryStatus }
  | { kind: 'desistement'; archer: Archer; depart: Depart; promoted: { archer: Archer; depart: Depart; offered?: boolean; pending?: boolean }[] };

export function organizerRecipients(settings: Competition): string {
  const list = splitList(settings.notifyEmails.replace(/;/g, ','));
  return (list.length > 0 ? list : [settings.contactEmail]).filter(Boolean).join(', ');
}

const plainName = (archer: Archer) => `${archer.lastName.toUpperCase()} ${archer.firstName}`;
const statusLabel = (status: EntryStatus) =>
  status === 'confirmed' ? 'inscrit' : status === 'pending' ? 'à valider' : status === 'offered' ? 'place proposée' : status === 'waiting' ? "liste d'attente" : 'annulé';
const fillLines = (fill: Fill[]) => fill.map((f) => `${f.label} : ${f.confirmed}/${f.capacity} inscrits${f.waiting ? `, ${f.waiting} en attente` : ''}`);
const adminLink = (publicUrl: string, settings: Competition) => `${publicUrl.replace(/\/$/, '')}/admin/${settings.id}`;

export function organizerMail(settings: Competition, event: OrganizerEvent, fill: Fill[], publicUrl: string): Mail {
  let subject: string;
  let heading: string;
  let lines: string[];
  let cards: string[];
  if (event.kind === 'inscription') {
    const n = event.items.length;
    const review = event.items.some(({ list }) => list.some(({ entry }) => entry.status === 'pending'));
    heading = `${n > 1 ? `${n} nouvelles inscriptions` : 'Nouvelle inscription'}${review ? ' à valider' : ''}`;
    subject = `${heading} — ${n > 1 ? event.items.map(({ archer }) => plainName(archer)).join(', ') : plainName(event.items[0]!.archer)}`;
    lines = event.items.flatMap(({ archer, list }) => [
      `${plainName(archer)} — ${archer.club} — ${describe(archer)}`,
      ...(archer.comment ? [`  Commentaire : ${archer.comment}`] : []),
      ...activeDeparts(list).map((d) => `  - ${d.label} : ${d.confirmed ? 'inscrit' : d.pending ? 'À VALIDER' : "liste d'attente"}`),
    ]);
    cards = event.items.map(({ archer, list }) =>
      archerCard({ name: archerName(archer), details: [...archerDetails(archer), archer.email].filter(Boolean), departs: activeDeparts(list) }),
    );
  } else if (event.kind === 'ajout') {
    heading = 'Départ ajouté';
    subject = `Départ ajouté — ${plainName(event.archer)} — ${event.depart.label}`;
    lines = [`${plainName(event.archer)} (${event.archer.club}) s'est ajouté au ${event.depart.label} : ${statusLabel(event.status)}.`];
    cards = [
      archerCard({
        name: archerName(event.archer),
        details: archerDetails(event.archer),
        departs: [{ label: event.depart.label, position: event.depart.position, confirmed: event.status === 'confirmed', pending: event.status === 'pending' }],
      }),
    ];
  } else {
    heading = 'Désistement';
    subject = `Désistement — ${plainName(event.archer)} — ${event.depart.label}`;
    lines = [
      `${plainName(event.archer)} (${event.archer.club}) s'est désisté du ${event.depart.label}.`,
      ...event.promoted.map((p) =>
        p.offered
          ? `La place est proposée à ${plainName(p.archer)} (${p.archer.club}), premier de la liste d'attente du ${p.depart.label}, qui doit la confirmer.`
          : p.pending
            ? `${plainName(p.archer)} (${p.archer.club}), premier de la liste d'attente du ${p.depart.label}, prend la place : inscription à valider dans l'administration.`
            : `${plainName(p.archer)} (${p.archer.club}) passe de la liste d'attente aux inscrits du ${p.depart.label}.`,
      ),
    ];
    cards = lines.map((l) => paragraph(esc(l)));
  }
  const html = layout(settings, publicUrl, {
    preheader: lines[0] ?? heading,
    heading,
    body: [
      ...cards,
      fill.length > 0 ? note(fillLines(fill).map(esc).join('<br>')) : '',
      button(adminLink(publicUrl, settings), "Ouvrir l'administration"),
      note('Vous recevez cet email car vous êtes indiqué comme organisateur de ce concours dans Greffark.'),
    ].join(''),
  });
  return {
    to: organizerRecipients(settings),
    subject: `${subject} — ${settings.name}`,
    html,
    text: [...lines, '', ...fillLines(fill), '', `Administration : ${adminLink(publicUrl, settings)}`].join('\n'),
  };
}

export type DigestLine = { archer: Archer; depart: Depart; status: EntryStatus };

export function digestMail(settings: Competition, created: DigestLine[], cancelled: DigestLine[], fill: Fill[], publicUrl: string): Mail {
  const row = (l: DigestLine) =>
    `${plainName(l.archer)} — ${l.archer.club} — ${l.depart.label}${l.status === 'waiting' ? " (liste d'attente)" : l.status === 'pending' ? ' (à valider)' : ''}`;
  const section = (title: string, items: DigestLine[]) =>
    items.length === 0 ? '' : `${paragraph(`<strong>${esc(title)} (${items.length})</strong>`)}${note(items.map((l) => esc(row(l))).join('<br>'))}`;
  const summary = [
    created.length && `${created.length} inscription${created.length > 1 ? 's' : ''}`,
    cancelled.length && `${cancelled.length} désistement${cancelled.length > 1 ? 's' : ''}`,
  ]
    .filter(Boolean)
    .join(', ');
  const html = layout(settings, publicUrl, {
    preheader: `Depuis hier : ${summary}.`,
    heading: 'Récapitulatif des inscriptions',
    body: [
      paragraph(`Depuis le dernier récapitulatif : ${esc(summary)}.`),
      section('Nouvelles inscriptions', created),
      section('Désistements', cancelled),
      fill.length > 0 ? `${paragraph('<strong>Remplissage</strong>')}${note(fillLines(fill).map(esc).join('<br>'))}` : '',
      button(adminLink(publicUrl, settings), "Ouvrir l'administration"),
      note('Vous recevez cet email car vous êtes indiqué comme organisateur de ce concours dans Greffark.'),
    ].join(''),
  });
  return {
    to: organizerRecipients(settings),
    subject: `Récapitulatif : ${summary} — ${settings.name}`,
    html,
    text: [
      `Depuis le dernier récapitulatif : ${summary}.`,
      '',
      ...(created.length ? ['Nouvelles inscriptions :', ...created.map((l) => `- ${row(l)}`), ''] : []),
      ...(cancelled.length ? ['Désistements :', ...cancelled.map((l) => `- ${row(l)}`), ''] : []),
      'Remplissage :',
      ...fillLines(fill).map((l) => `- ${l}`),
      '',
      `Administration : ${adminLink(publicUrl, settings)}`,
    ].join('\n'),
  };
}
