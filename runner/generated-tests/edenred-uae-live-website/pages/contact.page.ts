// App map of 2026-12-18T07:07:30.357+00:00
import type { Page } from '@playwright/test';

export class ContactPage {
  constructor(private readonly page: Page) {}
  cookieAllowAll = () => this.page.getByRole('button', { name: 'Allow all' });
  subject = () => this.page.getByRole('combobox', { name: 'Subject * Subject *' });
  name = () => this.page.getByRole('textbox', { name: 'Name * Name *' });
  workEmail = () => this.page.getByRole('textbox', { name: 'Work Email * Work Email *' });
  phone = () => this.page.getByRole('textbox', { name: 'Phone * Phone *' });
  comment = () => this.page.getByRole('textbox', { name: 'Comment or Message Comment or Message' });
  heardAbout = () => this.page.getByRole('combobox', { name: 'How did you hear about us? * How did you hear about us? *' });
  submit = () => this.page.getByRole('button', { name: 'Submit' });
  switchToArabic = () => this.page.getByRole('link', { name: 'Switch to العربية' });
  h1 = () => this.page.getByRole('heading', { level: 1 });

  open = () => this.page.goto('/contact-us/');
  async acceptCookies() {
    if (await this.cookieAllowAll().isVisible().catch(() => false)) await this.cookieAllowAll().click();
  }
  // Fills fields only; never submits (live production site).
  async fillWithoutSubmitting(d: { subject?: string; name?: string; email?: string; phone?: string; comment?: string; heard?: string }) {
    if (d.subject) await this.subject().selectOption({ label: d.subject });
    if (d.name !== undefined) await this.name().fill(d.name);
    if (d.email !== undefined) await this.workEmail().fill(d.email);
    if (d.phone !== undefined) await this.phone().fill(d.phone);
    if (d.comment !== undefined) await this.comment().fill(d.comment);
    if (d.heard) await this.heardAbout().selectOption({ label: d.heard });
  }
}
