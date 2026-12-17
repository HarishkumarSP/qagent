import { test, expect } from '../../fixtures';
import { createSchool } from '../../data/schools';
import students from '../../data/students.json';

test('A CSV without the grade column is rejected', async ({ api }) => {
  const id = await createSchool(api);
  const { filename, csv } = students.missingColumn;
  const res = await api('POST', `/api/schools/${id}/students`, { filename, size: csv.length, csv });
  expect(res.status).toBe(400);
  expect(JSON.stringify(res.body)).toContain('grade');
});
