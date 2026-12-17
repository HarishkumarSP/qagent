import { test, expect, unique, asFile } from '../../fixtures';
import { DashboardPage } from '../../pages/dashboard.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import { SchoolsPage } from '../../pages/schools.page';
import data from '../../data/plain-text-txt-file-is-rejected-as-not-csv-50dd.json';

test('Plain text .txt file is rejected as not CSV', async ({ page }) => {
  const name = unique(data.schoolName);
  const dashboard = new DashboardPage(page);
  const nav = new NavBarPage(page);
  const onboarding = new OnboardingPage(page);
  await dashboard.open();
  await nav.goToOnboarding();
  await expect(onboarding.heading()).toBeVisible();
  await onboarding.onboard({ name, city: data.city, csv: asFile(data.fileName, data.fileContent) });
  await expect(onboarding.errorText(data.errorMessage)).toBeVisible();
  await expect(onboarding.result()).toContainText(data.summaryMessage);
  await expect(onboarding.viewSchool()).toHaveCount(0);
  const schools = new SchoolsPage(page);
  await schools.open();
  await expect(schools.heading()).toBeVisible();
  await expect(schools.schoolLink(name)).toHaveCount(0);
});
