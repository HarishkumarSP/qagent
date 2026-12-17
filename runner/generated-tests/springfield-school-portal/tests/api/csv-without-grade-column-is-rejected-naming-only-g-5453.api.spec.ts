import { test, expect, unique, asFile } from '../../fixtures';
import data from '../../data/csv-without-grade-column-is-rejected-naming-only-g-5453.json';

test('CSV without grade column is rejected naming only grade', async ({ api }) => {
  const name = unique(data.schoolName);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.csvFileName, data.csvContent) } });
  expect(res.status).toBe(422);
  expect(res.body).toMatchObject({ error: expect.any(String), saved: false, missingColumns: ['grade'], errors: { studentsCsv: expect.any(String) } });
  expect(res.body.missingColumns).toEqual(['grade']);
  expect(res.body.errors.studentsCsv).toContain(data.missingMessage);
  const list = await api('GET', '/api/schools');
  expect(list.status).toBe(200);
  expect(Array.isArray(list.body.schools)).toBe(true);
  const found = list.body.schools.filter((s: { name: string }) => s.name.trim().toLowerCase() === name.toLowerCase());
  expect(found).toHaveLength(0);
});
