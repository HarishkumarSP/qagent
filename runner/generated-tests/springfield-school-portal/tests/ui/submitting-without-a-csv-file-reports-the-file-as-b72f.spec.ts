import { test, expect, unique } from '../../fixtures';
import { DashboardPage } from '../../pages/dashboard.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import { SchoolsPage } from '../../pages/schools.page';
import data from '../../data/submitting-without-a-csv-file-reports-the-file-as-b72f.json';

test('Submitting without a CSV file reports the file as required', async ({ page }) => {
  const name = unique(data.schoolName);
  const dashboard = new DashboardPage(page);
  const nav = new NavBarPage(page);
  const onboarding = new OnboardingPage(page);
  await dashboard.open();
  await nav.goToOnboarding();
  await expect(onboarding.heading()).toBeVisible();
  await onboarding.onboard({ name, city: data.city });
  await expect(onboarding.errorText(data.fileError)).toBeVisible();
  await expect(onboarding.result()).toContainText(data.resultMessage);
  const schools = new SchoolsPage(page);
  await schools.open();
  await expect(schools.heading()).toBeVisible();
  await expect(schools.schoolLink(name)).toHaveCount(0);
});
