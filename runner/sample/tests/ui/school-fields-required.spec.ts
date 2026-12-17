import { test, expect } from '../../fixtures';
import { AddSchoolPage } from '../../pages/add-school.page';

test('Required school fields are validated', async ({ page }) => {
  const add = new AddSchoolPage(page);
  await add.open();
  await add.submit().click();
  await expect(page.getByText('School name is required')).toBeVisible();
  await expect(page).toHaveURL(add.url);
});
