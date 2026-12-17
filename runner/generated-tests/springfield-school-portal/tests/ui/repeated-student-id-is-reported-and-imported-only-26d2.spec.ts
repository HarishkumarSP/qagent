import { test, expect, unique, asFile } from '../../fixtures';
import { DashboardPage } from '../../pages/dashboard.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import { SchoolsPage } from '../../pages/schools.page';
import { SchoolDetailPage } from '../../pages/school-detail.page';
import data from '../../data/repeated-student-id-is-reported-and-imported-only-26d2.json';

test('Repeated student ID is reported and imported only once', async ({ page }) => {
  const name = unique(data.schoolName);
  const dash = new DashboardPage(page);
  const nav = new NavBarPage(page);
  const onboarding = new OnboardingPage(page);
  await dash.open();
  await nav.goToOnboarding();
  await expect(onboarding.heading()).toBeVisible();
  await onboarding.onboard({ name, city: data.city, csv: asFile(data.csvName, data.csv) });
  await expect(onboarding.result()).toContainText('School created. 3 student(s) imported.');
  await expect(onboarding.result()).toContainText('Duplicate student IDs reported: ST001');
  await nav.goToSchools();
  const schools = new SchoolsPage(page);
  const row = schools.rowFor(name);
  await expect(row).toBeVisible();
  await expect(row.getByRole('cell', { name: data.city, exact: true })).toBeVisible();
  await expect(row.getByRole('cell', { name: '3', exact: true })).toBeVisible();
  await schools.openSchool(name);
  const detail = new SchoolDetailPage(page);
  await expect(detail.heading()).toContainText(name);
  for (const id of data.studentIds) {
    await expect(detail.studentCell(id)).toHaveCount(1);
  }
  await expect(detail.studentRows()).toHaveCount(4);
});
