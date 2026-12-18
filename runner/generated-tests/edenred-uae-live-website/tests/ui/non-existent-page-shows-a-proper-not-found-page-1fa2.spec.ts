import { test, expect } from '../../fixtures';
import { HomePage } from '../../pages/home.page';
import data from '../../data/non-existent-page-shows-a-proper-not-found-page-1fa2.json';

test('Non-existent page shows a proper not-found page', async ({ page }) => {
  const response = await page.goto(data.missingPath);
  expect(response?.status()).toBe(404);
  const home = new HomePage(page);
  await home.acceptCookies();
  await expect(page.getByText(/not found|404|doesn.t exist|does not exist/i).first()).toBeVisible();
  await expect(home.navigation().first()).toBeVisible();
  await expect(home.contact().first()).toBeVisible();
  await expect(page.getByRole('contentinfo').or(page.getByText('Single Business Tower').last())).toBeVisible();
  await page.getByRole('navigation').first().getByRole('complementary').getByRole('link').first().click();
  await expect(page).toHaveURL(/^https:\/\/edenred\.ae\/?$/);
  await expect(home.mainHeading()).toBeVisible();
});
