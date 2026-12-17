import { test, expect, unique, asFile } from '../../fixtures';
import { DashboardPage } from '../../pages/dashboard.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import { SchoolsPage } from '../../pages/schools.page';
import data from '../../data/csv-larger-than-1-mb-is-rejected-as-too-large-12dd.json';

function bigCsv(): string {
  const rows: string[] = [data.header];
  for (let i = 1; i <= data.rowCount; i++) rows.push(`ST${String(i).padStart(6, '0')},Student Name Number ${i},${(i % 12) + 1}`);
  return rows.join('\n') + '\n';
}

test('CSV larger than 1 MB is rejected as too large', async ({ page }) => {
  const name = unique(data.schoolName);
  const content = bigCsv();
  expect(content.length).toBeGreaterThan(1048576);
  const dashboard = new DashboardPage(page);
  await dashboard.open();
  await new NavBarPage(page).goToOnboarding();
  const onboarding = new OnboardingPage(page);
  await expect(onboarding.heading()).toBeVisible();
  await onboarding.onboard({ name, city: data.city, csv: asFile(data.fileName, content) });
  await expect(onboarding.errorText(data.expectedMessage).first()).toBeVisible();
  await expect(page.getByText(/Missing required column/)).toHaveCount(0);
  await expect(onboarding.viewSchool()).toHaveCount(0);
  const schools = new SchoolsPage(page);
  await schools.open();
  await expect(schools.heading()).toBeVisible();
  await expect(schools.table()).toBeVisible();
  await expect(schools.schoolLink(name)).toHaveCount(0);
});
