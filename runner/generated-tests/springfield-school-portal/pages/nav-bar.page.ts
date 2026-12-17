// App map of 2026-12-17T11:39:06.659+00:00
import type { Page } from '@playwright/test';

export class NavBarPage {
  constructor(private readonly page: Page) {}
  navigation = () => this.page.getByRole('navigation');
  dashboard = () => this.navigation().getByRole('link', { name: 'Dashboard' });
  schools = () => this.navigation().getByRole('link', { name: 'Schools' });
  onboardSchool = () => this.navigation().getByRole('link', { name: 'Onboard school' });
  signOut = () => this.page.getByRole('button', { name: 'Sign out' });

  goToSchools = () => this.schools().click();
  goToOnboarding = () => this.onboardSchool().click();
  logout = () => this.signOut().click();
}
