import { test, expect, unique, asFile } from '../../fixtures';
import { OnboardingPage } from '../../pages/onboarding.page';
import { SchoolsPage } from '../../pages/schools.page';
import { NavBarPage } from '../../pages/nav-bar.page';
import data from '../../data/same-school-name-again-and-in-lower-case-is-reject-8343.json';

test('Same school name again and in lower case is rejected with 409', async ({ page }) => {
  const onboarding = new OnboardingPage(page);
  const nav = new NavBarPage(page);
  const schools = new SchoolsPage(page);
  const name = unique(data.schoolName);
  await page.goto('/dashboard');
  await nav.goToOnboarding();
  await expect(onboarding.heading()).toBeVisible();
  await onboarding.onboard({ name, city: data.city, csv: asFile(data.csvName, data.csv) });
  await expect(onboarding.result()).toContainText(data.successText);

  await onboarding.onboard({ name, city: data.city, csv: asFile(data.csvName, data.csv) });
  await expect(onboarding.errorText(data.duplicateText).first()).toBeVisible();

  await onboarding.schoolName().fill('');
  await onboarding.onboard({ name: name.toLowerCase(), city: data.city, csv: asFile(data.csvName, data.csv) });
  await expect(onboarding.errorText(data.duplicateText).first()).toBeVisible();
  await expect(onboarding.result()).not.toContainText(data.successText);

  await nav.goToSchools();
  await expect(schools.heading()).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') })).toHaveCount(1);
});
