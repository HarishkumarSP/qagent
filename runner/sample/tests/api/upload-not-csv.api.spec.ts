import { test, expect } from '../../fixtures';
import { createSchool } from '../../data/schools';
import students from '../../data/students.json';

test('A file that is not a CSV is rejected', async ({ api }) => {
  const id = await createSchool(api);
  const { filename, csv } = students.notCsv;
  const res = await api('POST', `/api/schools/${id}/students`, { filename, size: csv.length, csv });
  expect(res.status).toBe(415);
  expect(res.body.error).toMatch(/csv/i);
});
