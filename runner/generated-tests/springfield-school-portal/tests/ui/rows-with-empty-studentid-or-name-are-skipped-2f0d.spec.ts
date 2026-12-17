import { test, expect, unique, asFile } from '../../fixtures';
import { NavBarPage } from '../../pages/nav-bar.page';
import { DashboardPage } from '../../pages/dashboard.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import { SchoolDetailPage } from '../../pages/school-detail.page';
import data from '../../data/rows-with-empty-studentid-or-name-are-skipped-2f0d.json';

test('Rows with empty studentId or name are skipped', async ({ page }) => {
  const dashboard = new DashboardPage(page);
  const nav = new NavBarPage(page);
  const onboarding = new OnboardingPage(page);
  const detail = new SchoolDetailPage(page);
  const name = unique(data.schoolName);
  await dashboard.open();
  await nav.goToOnboarding();
  await expect(onboarding.heading()).toBeVisible();
  await onboarding.onboard({ name, city: data.city, csv: asFile(data.csvFileName, data.csvContent) });
  await expect(onboarding.result()).toContainText(data.expectedMessage);
  await onboarding.viewSchool().click();
  await expect(detail.heading()).toContainText(name);
  for (const id of data.storedIds) {
    await expect(detail.studentCell(id)).toBeVisible();
  }
  for (const id of data.skippedIds) {
    await expect(detail.studentCell(id)).toHaveCount(0);
  }
  for (const n of data.skippedNames) {
    await expect(detail.studentCell(n)).toHaveCount(0);
  }
});
