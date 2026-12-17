// App map of 2026-12-17T11:39:06.659+00:00
import type { Page } from '@playwright/test';

export class DashboardPage {
  constructor(private readonly page: Page) {}
  heading = () => this.page.getByRole('heading', { name: 'Dashboard', level: 1 });
  signedInAs = () => this.page.getByText(/Signed in as/);
  schoolsTile = () => this.page.getByRole('link', { name: /Schools onboarded/ });
  onboardTile = () => this.page.getByRole('link', { name: /Onboard a school/ });
  onboardLink = () => this.page.getByRole('navigation').getByRole('link', { name: 'Onboard school' });
  signOut = () => this.page.getByRole('button', { name: 'Sign out' });

  open = () => this.page.goto('/dashboard');
  openOnboardTile = () => this.onboardTile().click();
}
