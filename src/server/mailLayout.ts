import { competitionSubtitle } from '../shared/mandat';
import type { Competition } from './db/schema';

const C = {
  navy: '#12284a',
  gold: '#f5c518',
  red: '#d62e2e',
  blue: '#1f6fd1',
  black: '#1b1b1b',
  bg: '#f3f4f7',
  soft: '#f6f7fa',
  text: '#15202f',
  muted: '#5c6677',
  border: '#d8dce5',
  ok: '#19774a',
  okBg: '#e1f3e9',
  warn: '#8a5a00',
  warnBg: '#fdf1cf',
};

const FONT = "'Barlow', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const DISPLAY = "'Barlow Condensed', 'Arial Narrow', 'Segoe UI', Helvetica, Arial, sans-serif";
const RINGS = [C.gold, C.red, C.blue, C.black];

export const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const target = (size: number) => {
  const step = size / 5;
  const rings = ['#ffffff', C.black, C.blue, C.red, C.gold];
  return rings.reduceRight(
    (inner, color, i) =>
      `<div style="width:${size - i * step}px;height:${size - i * step}px;box-sizing:border-box;padding:${step / 2}px;border-radius:50%;background:${color}">${inner}</div>`,
    '',
  );
};

export const dot = (position: number) =>
  `<div style="width:12px;height:12px;border-radius:50%;background:${RINGS[Math.max(0, position - 1) % RINGS.length]}"></div>`;

export const pill = (confirmed: boolean) =>
  `<span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:13px;font-weight:700;background:${confirmed ? C.okBg : C.warnBg};color:${confirmed ? C.ok : C.warn}">${confirmed ? 'Inscrit' : "Liste d'attente"}</span>`;

export const paragraph = (html: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:${C.text}">${html}</p>`;

export const note = (html: string) => `<p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:${C.muted}">${html}</p>`;

export const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 18px"><tr><td style="border-radius:8px;background:${C.gold}"><a href="${esc(href)}" style="display:inline-block;padding:13px 22px;font-family:${DISPLAY};font-size:18px;font-weight:700;letter-spacing:.02em;color:${C.navy};text-decoration:none">${esc(label)} &rarr;</a></td></tr></table>`;

export const total = (label: string, amount: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;border-collapse:separate"><tr><td style="background:${C.navy};border-radius:10px;padding:16px 20px"><div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:${C.gold}">${esc(label)}</div><div style="font-family:${DISPLAY};font-size:30px;font-weight:700;color:#ffffff;line-height:1.2">${esc(amount)}</div></td></tr></table>`;

export const qrCode = (src: string, caption: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px"><tr><td align="center" style="border:1px solid ${C.border};border-radius:10px;padding:16px"><img src="${esc(src)}" width="160" height="160" alt="QR code à présenter au greffe" style="display:block;margin:0 auto 8px;width:160px;height:160px"><div style="font-size:14px;color:${C.muted}">${esc(caption)}</div></td></tr></table>`;

export type DepartLine = { label: string; position: number; confirmed: boolean; detail?: string };

export const archerCard = (a: { name: string; details: string[]; departs: DepartLine[]; link?: { href: string; label: string } }) => {
  const rows = a.departs
    .map(
      (d) =>
        `<tr><td style="padding:8px 0;border-top:1px solid ${C.border};width:20px;vertical-align:middle">${dot(d.position)}</td><td style="padding:8px 8px;border-top:1px solid ${C.border};font-size:15px;font-weight:600;color:${C.text}">${esc(d.label)}${d.detail ? `<div style="font-size:14px;font-weight:400;color:${C.muted}">${esc(d.detail)}</div>` : ''}</td><td align="right" style="padding:8px 0;border-top:1px solid ${C.border}">${pill(d.confirmed)}</td></tr>`,
    )
    .join('');
  const link = a.link
    ? `<div style="margin-top:10px;font-size:14px"><a href="${esc(a.link.href)}" style="color:${C.blue};font-weight:600">${esc(a.link.label)}</a></div>`
    : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:separate"><tr><td style="background:${C.soft};border:1px solid ${C.border};border-radius:10px;padding:16px 18px"><div style="font-family:${DISPLAY};font-size:21px;font-weight:700;color:${C.navy};line-height:1.2">${a.name}</div>${a.details.map((d) => `<div style="font-size:14px;color:${C.muted};line-height:1.45">${esc(d)}</div>`).join('')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px">${rows}</table>${link}</td></tr></table>`;
};

export function layout(settings: Competition, publicUrl: string, { preheader, heading, body }: { preheader: string; heading: string; body: string }): string {
  const base = publicUrl.replace(/\/$/, '');
  const subtitle = competitionSubtitle(settings);
  const links = [`<a href="${esc(`${base}/c/${settings.slug}/mandat`)}" style="color:${C.blue}">Mandat du concours</a>`];
  if (settings.publicList) links.push(`<a href="${esc(`${base}/c/${settings.slug}/inscrits`)}" style="color:${C.blue}">Liste des inscrits</a>`);
  if (settings.publicPlan) links.push(`<a href="${esc(`${base}/c/${settings.slug}/plan`)}" style="color:${C.blue}">Plan des cibles</a>`);
  const contact = [settings.contactName, settings.contactPhone, settings.contactEmail].filter(Boolean).map(esc).join(' · ');
  const stripe = RINGS.map((c) => `<td style="height:5px;line-height:5px;font-size:0;background:${c}">&nbsp;</td>`).join('');
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};font-family:${FONT};color:${C.text}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;border-collapse:separate">
<tr><td style="background:${C.navy};border-radius:14px 14px 0 0;padding:20px 24px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="width:44px;vertical-align:middle">${target(40)}</td>
<td style="padding-left:14px;vertical-align:middle">
<div style="font-family:${DISPLAY};font-size:24px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#ffffff;line-height:1.1">Greffark</div>
<div style="font-size:13px;color:#c9d3e3">${esc(settings.organizer || "Inscriptions aux concours de tir à l'arc")}</div>
</td></tr></table>
</td></tr>
<tr><td style="padding:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${stripe}</tr></table></td></tr>
<tr><td style="background:#ffffff;padding:28px 28px 12px;border-left:1px solid ${C.border};border-right:1px solid ${C.border}">
<div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:${C.blue}">${esc(heading)}</div>
<h1 style="margin:4px 0 4px;font-family:${DISPLAY};font-size:30px;line-height:1.15;color:${C.navy}">${esc(settings.name)}</h1>
${subtitle ? `<div style="font-size:15px;color:${C.muted};margin-bottom:20px">${esc(subtitle)}</div>` : '<div style="height:16px"></div>'}
${body}
</td></tr>
<tr><td style="background:#ffffff;border:1px solid ${C.border};border-top:0;border-radius:0 0 14px 14px;padding:16px 28px 22px">
<div style="border-top:1px solid ${C.border};padding-top:14px;font-size:13px;line-height:1.6;color:${C.muted}">
${links.join(' &nbsp;·&nbsp; ')}
${contact ? `<br>Renseignements : ${contact}` : ''}
</div>
</td></tr>
<tr><td align="center" style="padding:14px 12px;font-size:12px;color:${C.muted}">Email envoyé par Greffark pour ${esc(settings.organizer || "l'organisateur du concours")}.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
