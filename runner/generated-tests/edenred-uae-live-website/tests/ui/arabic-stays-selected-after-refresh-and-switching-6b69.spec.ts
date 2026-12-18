import { test, expect } from '../../fixtures';
import { HomeArPage } from '../../pages/home-ar.page';
import { HomePage } from '../../pages/home.page';
import data from '../../data/arabic-stays-selected-after-refresh-and-switching-6b69.json';

test('Arabic stays selected after refresh and switching back reaches English', async ({ page }) => {
  const ar = new HomeArPage(page);
  const en = new HomePage(page);
  await page.goto(data.arabicPath);
  await ar.acceptCookies();
  await expect(ar.mainHeading()).toBeVisible();

  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(page).toHaveURL(new RegExp(data.arabicPath.replace(/\//g, '\\/') + '$'));
    await expect(ar.mainHeading()).toBeVisible();
    await expect(page.getByRole('heading', { name: data.arabicHeading, level: 1 })).toBeVisible();
    await expect(ar.switchToEnglish()).toBeVisible();
  }

  await ar.switchToEnglish().click({ timeout: 15000 });
  await expect(page).toHaveURL(data.englishUrl);
  await expect(page.getByRole('heading', { name: data.englishHeading, level: 1 })).toBeVisible();
  await expect(en.switchToArabic()).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(data.englishUrl);
  await expect(page.getByRole('heading', { name: data.englishHeading, level: 1 })).toBeVisible();
  await expect(en.switchToArabic()).toBeVisible();
});
