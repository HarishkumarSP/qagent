// App map of 2026-12-17T11:39:06.659+00:00
import type { Page } from '@playwright/test';

export class SchoolsPage {
  constructor(private readonly page: Page) {}
  heading = () => this.page.getByRole('heading', { name: 'Schools', level: 1 });
  table = () => this.page.getByRole('table');
  rows = () => this.page.getByRole('row');
  rowFor = (name: string) => this.page.getByRole('row', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `) });
  schoolLink = (name: string) => this.page.getByRole('link', { name, exact: true });

  open = () => this.page.goto('/schools');
  openSchool = (name: string) => this.schoolLink(name).click();
}
