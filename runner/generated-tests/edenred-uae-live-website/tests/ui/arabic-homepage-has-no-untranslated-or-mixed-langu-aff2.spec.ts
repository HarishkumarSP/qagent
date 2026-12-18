import { test, expect } from '../../fixtures';
import { HomeArPage } from '../../pages/home-ar.page';
import data from '../../data/arabic-homepage-has-no-untranslated-or-mixed-langu-aff2.json';

test('Arabic homepage has no untranslated or mixed-language text', async ({ page }) => {
  const home = new HomeArPage(page);
  await home.open();
  await expect(home.mainHeading()).toBeVisible();
  for (const name of data.arabicMenu) {
    await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible();
  }
  // Cookie banner must be localized, not English
  await expect.soft(page.getByRole('heading', { name: data.englishCookieHeading })).toHaveCount(0);
  // Same CTA must use the same wording
  await expect.soft(home.tryItNow(), 'hero CTA wording differs from header CTA').toHaveText(data.headerCta);
  // No missing spaces between words
  for (const s of data.missingSpaceSamples) {
    await expect.soft(page.getByText(s), `missing space: ${s}`).toHaveCount(0);
  }
  // No Latin-script customer names in Arabic testimonials
  for (const n of data.englishTestimonialNames) {
    await expect.soft(page.getByText(n, { exact: true }), `untranslated name: ${n}`).toHaveCount(0);
  }
});
