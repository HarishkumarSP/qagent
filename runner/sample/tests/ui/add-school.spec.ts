import { test, expect } from '../../fixtures';
import { AddSchoolPage } from '../../pages/add-school.page';
import { newSchool } from '../../data/schools';

test('Onboard a new school', async ({ page }) => {
  const add = new AddSchoolPage(page);
  const school = newSchool();
  await add.open();
  await add.create(school);
  await expect(page.getByRole('heading', { name: school.name })).toBeVisible();
});
