import { test, expect, unique, asFile } from '../../fixtures';
import { DashboardPage } from '../../pages/dashboard.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import { SchoolsPage } from '../../pages/schools.page';
import data from '../../data/csv-without-grade-column-is-rejected-naming-only-g-5453.json';

test('CSV without grade column is rejected naming only grade', async ({ page }) => {
  const name = unique(data.schoolName);
  const dashboard = new DashboardPage(page);
  const nav = new NavBarPage(page);
  const onboarding = new OnboardingPage(page);
  await dashboard.open();
  await nav.goToOnboarding();
  await expect(onboarding.heading()).toBeVisible();
  await onboarding.onboard({ name, city: data.city, csv: asFile(data.csvFileName, data.csvContent) });
  await expect(onboarding.errorText(data.missingMessage)).toBeVisible();
  await expect(page.getByText(/Missing required column\(s\):/)).toHaveText(data.missingMessage);
  await expect(onboarding.result()).toContainText(data.summaryMessage);
  const schools = new SchoolsPage(page);
  await schools.open();
  await expect(schools.heading()).toBeVisible();
  await expect(schools.schoolLink(name)).toHaveCount(0);
});
