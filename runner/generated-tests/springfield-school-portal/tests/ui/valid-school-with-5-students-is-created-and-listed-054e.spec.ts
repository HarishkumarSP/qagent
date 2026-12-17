import { test, expect, unique, asFile } from '../../fixtures';
import { DashboardPage } from '../../pages/dashboard.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import { SchoolsPage } from '../../pages/schools.page';
import { SchoolDetailPage } from '../../pages/school-detail.page';
import data from '../../data/valid-school-with-5-students-is-created-and-listed-054e.json';

test('Valid school with 5 students is created and listed with its detail page', async ({ page }) => {
  const dashboard = new DashboardPage(page);
  const nav = new NavBarPage(page);
  const onboarding = new OnboardingPage(page);
  const schools = new SchoolsPage(page);
  const detail = new SchoolDetailPage(page);
  const name = unique(data.schoolName);

  await dashboard.open();
  await expect(dashboard.heading()).toBeVisible();
  await nav.goToOnboarding();
  await expect(onboarding.heading()).toBeVisible();
  await onboarding.onboard({ name, city: data.city, csv: asFile(data.csvFileName, data.csvContent) });

  await expect(onboarding.result()).toContainText(data.successMessage);
  await expect(onboarding.viewSchool()).toBeVisible();
  await expect(onboarding.schoolName()).toHaveValue('');
  await expect(onboarding.city()).toHaveValue('');

  await nav.goToSchools();
  await expect(schools.heading()).toBeVisible();
  const row = schools.rowFor(name);
  await expect(row).toBeVisible();
  const cells = row.getByRole('cell');
  await expect(cells.nth(1)).toHaveText(data.city);
  await expect(cells.nth(2)).toHaveText(String(data.imported));
  await expect(cells.nth(3)).not.toHaveText('');

  await schools.openSchool(name);
  await expect(detail.heading()).toContainText(name);
  await expect(page.getByText(data.city).first()).toBeVisible();
  for (const s of data.students) {
    const r = page.getByRole('row', { name: new RegExp(`^${s.studentId} ${s.name} ${s.grade}$`) });
    await expect(r).toHaveCount(1);
  }
});
