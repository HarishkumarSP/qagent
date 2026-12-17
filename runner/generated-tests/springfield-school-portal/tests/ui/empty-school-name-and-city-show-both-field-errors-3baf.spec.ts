import { test, expect, asFile } from '../../fixtures';
import { DashboardPage } from '../../pages/dashboard.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import data from '../../data/empty-school-name-and-city-show-both-field-errors-3baf.json';

test('Empty school name and city show both field errors and save nothing', async ({ page, api }) => {
  const before = await api('GET', '/api/schools');
  expect(before.status).toBe(200);
  const beforeIds = (before.body.schools as Array<{ id: string }>).map((s) => s.id);

  const dashboard = new DashboardPage(page);
  const nav = new NavBarPage(page);
  const onboarding = new OnboardingPage(page);
  await dashboard.open();
  await nav.goToOnboarding();
  await expect(onboarding.heading()).toBeVisible();

  await onboarding.onboard({ name: data.schoolName, city: data.city, csv: asFile(data.csvFileName, data.csvContent) });

  await expect(onboarding.errorText(data.messages.schoolName)).toBeVisible();
  await expect(onboarding.errorText(data.messages.city)).toBeVisible();
  await expect(onboarding.result()).toContainText(data.messages.summary);
  await expect(onboarding.viewSchool()).toHaveCount(0);

  const after = await api('GET', '/api/schools');
  expect(after.status).toBe(200);
  const newOnes = (after.body.schools as Array<{ id: string }>).filter((s) => !beforeIds.includes(s.id));
  expect(newOnes).toHaveLength(0);
});
