import { test, expect, unique, asFile, SECOND_USER, hasSecondUser } from '../../fixtures';
import { SchoolsPage } from '../../pages/schools.page';
import data from '../../data/teacher-token-post-to-api-schools-returns-403-and-570f.json';

test.skip(!hasSecondUser, 'needs TEST_SECOND_USER');
test.use({ storageState: SECOND_USER });

test('Teacher token POST to /api/schools returns 403 and creates nothing', async ({ page, api }) => {
  const name = unique(data.schoolName);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.csvName, data.csv) } });
  expect(res.status).toBe(403);
  expect(res.body.error).toBe(data.error);
  const schools = new SchoolsPage(page);
  await schools.open();
  await expect(schools.heading()).toBeVisible();
  await expect(schools.schoolLink(name)).toHaveCount(0);
});
