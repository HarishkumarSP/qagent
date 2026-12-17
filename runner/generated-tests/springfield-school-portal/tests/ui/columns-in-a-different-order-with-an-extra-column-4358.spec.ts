import { test, expect, unique, asFile } from '../../fixtures';
import { DashboardPage } from '../../pages/dashboard.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import data from '../../data/columns-in-a-different-order-with-an-extra-column-4358.json';

test('Columns in a different order with an extra column are accepted', async ({ page }) => {
  const dashboard = new DashboardPage(page);
  const nav = new NavBarPage(page);
  const onboarding = new OnboardingPage(page);
  await dashboard.open();
  await nav.goToOnboarding();
  await expect(onboarding.heading()).toBeVisible();
  await onboarding.onboard({ name: unique(data.schoolName), city: data.city, csv: asFile(data.csvName, data.csvContent) });
  await expect(onboarding.result()).toContainText(data.expectedMessage);
  await expect(onboarding.viewSchool()).toBeVisible();
  await expect(onboarding.result()).not.toContainText('Missing required column');
});
