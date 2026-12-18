// App map of 2026-12-18T07:07:30.357+00:00
import type { Page } from '@playwright/test';

export class HomePage {
  constructor(private readonly page: Page) {}
  cookieAllowAll = () => this.page.getByRole('button', { name: 'Allow all' });
  cookieCustomize = () => this.page.getByRole('button', { name: 'Customize' });
  cookieShowDetails = () => this.page.getByRole('link', { name: 'Show details' });
  navigation = () => this.page.getByRole('navigation');
  products = () => this.page.getByRole('link', { name: 'Products', exact: true });
  about = () => this.page.getByRole('link', { name: 'About', exact: true });
  careers = () => this.page.getByRole('link', { name: 'Careers', exact: true });
  resources = () => this.page.getByRole('link', { name: 'Resources', exact: true });
  contact = () => this.page.getByRole('link', { name: 'Contact', exact: true });
  payrollLogin = () => this.page.getByRole('link', { name: 'PAYROLL LOGIN' });
  tryItNowHeader = () => this.page.getByRole('navigation').getByRole('link', { name: 'TRY IT NOW' });
  tryItNow = () => this.page.getByRole('link', { name: 'TRY IT NOW' });
  learnMore = () => this.page.getByRole('link', { name: 'LEARN MORE' });
  switchToArabic = () => this.page.getByRole('link', { name: 'Switch to العربية' });
  mainHeading = () => this.page.getByRole('heading', { name: 'Pay people with peace of mind', level: 1 });
  headings = () => this.page.getByRole('heading');
  testimonial = (n: number) => this.page.getByRole('group', { name: `${n} / 15` });

  open = () => this.page.goto('/');
  async acceptCookies() {
    if (await this.cookieAllowAll().isVisible().catch(() => false)) await this.cookieAllowAll().click();
  }
}
