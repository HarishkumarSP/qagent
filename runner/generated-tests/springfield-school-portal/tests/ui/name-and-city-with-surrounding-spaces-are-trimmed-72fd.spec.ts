import { test, expect, unique, asFile } from '../../fixtures';
import { OnboardingPage } from '../../pages/onboarding.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import { SchoolsPage } from '../../pages/schools.page';
import data from '../../data/name-and-city-with-surrounding-spaces-are-trimmed-72fd.json';

test('Name and city with surrounding spaces are trimmed and spaced duplicate is rejected', async ({ page }) => {
  const onb = new OnboardingPage(page);
  const nav = new NavBarPage(page);
  const schools = new SchoolsPage(page);
  const name = unique(data.schoolName);
  await page.goto('/dashboard');
  await nav.goToOnboarding();
  await onb.onboard({ name: data.padName + name + data.padName, city: data.padCity + data.city + data.padCity, csv: asFile(data.csvName, data.csv) });
  await expect(onb.result()).toContainText(data.successText);
  await nav.goToOnboarding();
  await expect(onb.heading()).toBeVisible();
  await onb.onboard({ name, city: data.city, csv: asFile(data.csvName, data.csv) });
  await expect(onb.errorText(data.duplicateText).first()).toBeVisible();
  await nav.goToSchools();
  await expect(schools.heading()).toBeVisible();
  await expect(schools.schoolLink(name)).toHaveCount(1);
  const row = schools.rowFor(name);
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('cell', { name: data.city, exact: true })).toBeVisible();
  await expect(row.getByRole('cell', { name: '5', exact: true })).toBeVisible();
});
