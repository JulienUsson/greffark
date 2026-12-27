import { describe, expect, it } from 'vitest';
import type { Archer, Competition } from './db/schema';
import { linkMail } from './emails';
import { esc } from './mailLayout';

describe('emails HTML', () => {
  it('échappe le texte saisi par les archers et le club', () => {
    expect(esc(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
    const settings = {
      slug: 's',
      name: 'Concours <i>',
      organizer: 'Club & Co',
      startDate: null,
      endDate: null,
      venue: '',
      address: '',
      publicList: false,
      contactName: '',
      contactPhone: '',
      contactEmail: '',
    } as unknown as Competition;
    const archer = { email: 'a@example.org', token: 't0k', firstName: '<script>', lastName: 'Doe' } as unknown as Archer;
    const { html } = linkMail(settings, archer, 'https://example.org/');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<i>');
    expect(html).toContain('Club &amp; Co');
    expect(html).toContain('href="https://example.org/inscription/t0k"');
    expect(html).toContain('href="https://example.org/c/s/mandat"');
    expect(html).not.toContain('/inscrits');
  });
});
