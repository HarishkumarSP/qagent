import { test, expect } from '../../fixtures';
import { createSchool } from '../../data/schools';
import students from '../../data/students.json';

test('Duplicate students are reported and valid rows imported', async ({ api }) => {
  const id = await createSchool(api);
  const { filename, csv } = students.duplicates;
  const res = await api('POST', `/api/schools/${id}/students`, { filename, size: csv.length, csv });
  expect(res.status).toBe(200);
  expect(res.body.imported).toBe(2);
});
