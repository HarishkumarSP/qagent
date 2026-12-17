// App map of 2026-12-17T11:39:06.659+00:00
import type { Page } from '@playwright/test';
import type { TestFile } from '../fixtures';

export class OnboardingPage {
  constructor(private readonly page: Page) {}
  heading = () => this.page.getByRole('heading', { name: 'Onboard a new school', level: 1 });
  schoolName = () => this.page.getByRole('textbox', { name: 'School name' });
  city = () => this.page.getByRole('textbox', { name: 'City' });
  studentsCsv = () => this.page.getByLabel('Students CSV (columns: studentId, name, grade · max 1 MB)');
  submit = () => this.page.getByRole('main').getByRole('button', { name: 'Onboard school' });
  result = () => this.page.getByRole('status');
  viewSchool = () => this.page.getByRole('link', { name: 'View school' });
  accessDenied = () => this.page.getByRole('heading', { name: 'Access denied' });
  backToDashboard = () => this.page.getByRole('main').getByRole('link', { name: /dashboard/i });
  errorText = (text: string) => this.page.getByText(text);

  open = () => this.page.goto('/onboarding');
  async onboard(school: { name?: string; city?: string; csv?: TestFile }) {
    if (school.name !== undefined) await this.schoolName().fill(school.name);
    if (school.city !== undefined) await this.city().fill(school.city);
    if (school.csv) await this.studentsCsv().setInputFiles(school.csv);
    await this.submit().click();
  }
}
