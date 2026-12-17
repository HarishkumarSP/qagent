import { test, expect, unique, asFile, SECOND_USER, hasSecondUser } from '../../fixtures';
import data from '../../data/teacher-token-post-to-api-schools-returns-403-and-570f.json';

test.skip(!hasSecondUser, 'needs TEST_SECOND_USER');
test.use({ storageState: SECOND_USER });

test('Teacher token POST to /api/schools returns 403 and creates nothing', async ({ api }) => {
  const name = unique(data.schoolName);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.csvName, data.csv) } });
  expect(res.status).toBe(403);
  expect(res.body).toMatchObject({ error: data.error });
  expect(typeof res.body.error).toBe('string');
  const list = await api('GET', '/api/schools');
  expect(list.status).toBe(200);
  expect(Array.isArray(list.body.schools)).toBe(true);
  const found = list.body.schools.filter((s: { name: string }) => s.name.trim().toLowerCase() === name.trim().toLowerCase());
  expect(found).toHaveLength(0);
});
