import { test, expect, SECOND_USER, hasSecondUser } from '../../fixtures';
import { DashboardPage } from '../../pages/dashboard.page';
import { OnboardingPage } from '../../pages/onboarding.page';
import data from '../../data/teacher-sees-no-onboarding-links-and-gets-access-d-11a9.json';

test.skip(!hasSecondUser, 'needs TEST_SECOND_USER');
test.use({ storageState: SECOND_USER });

test('Teacher sees no onboarding links and gets Access denied at /onboarding', async ({ page }) => {
  const dash = new DashboardPage(page);
  await dash.open();
  await expect(dash.heading()).toBeVisible();
  await expect(dash.schoolsTile()).toBeVisible();
  await expect(dash.onboardTile()).toHaveCount(0);
  await expect(dash.onboardLink()).toHaveCount(0);

  const onboarding = new OnboardingPage(page);
  const response = await page.goto(data.onboardingPath);
  expect(response?.status()).toBe(data.expectedStatus);
  await expect(onboarding.accessDenied()).toBeVisible();
  await expect(onboarding.schoolName()).toHaveCount(0);
  await expect(onboarding.submit()).toHaveCount(0);

  await onboarding.backToDashboard().click();
  await expect(page).toHaveURL(new RegExp(data.dashboardPath + '$'));
  await expect(dash.heading()).toBeVisible();
});
