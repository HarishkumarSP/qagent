import { test, expect } from '../../fixtures';

test('Schools are listed with their details', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Schools', exact: true }).click();
  for (const name of ['Name', 'Code', 'City', 'Students']) await expect(page.getByRole('columnheader', { name })).toBeVisible();
});
