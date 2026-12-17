import type { Page } from '@playwright/test';

export class AddSchoolPage {
  constructor(private readonly page: Page) {}
  readonly url = '/schools/new';
  name = () => this.page.getByLabel('School name');
  code = () => this.page.getByLabel('School code');
  email = () => this.page.getByLabel('Contact email');
  city = () => this.page.getByLabel('City');
  submit = () => this.page.getByRole('button', { name: 'Create school' });
  message = () => this.page.getByRole('alert');

  open = () => this.page.goto(this.url);
  async create(s: { name: string; code: string; email: string; city: string }) {
    await this.name().fill(s.name);
    await this.code().fill(s.code);
    await this.email().fill(s.email);
    await this.city().fill(s.city);
    await this.submit().click();
  }
}
