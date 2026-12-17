import { test, expect, unique } from '../../fixtures';
import data from '../../data/submitting-without-a-csv-file-reports-the-file-as-b72f.json';

test('Submitting without a CSV file reports the file as required', async ({ api }) => {
  const name = unique(data.schoolName);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city } });
  expect(res.status).toBe(400);
  expect(res.body).toMatchObject({ saved: false, error: expect.any(String), errors: { studentsCsv: expect.any(String) } });
  expect(res.body.errors.studentsCsv).toBe(data.fileError);
  const list = await api('GET', '/api/schools');
  expect(list.status).toBe(200);
  expect(Array.isArray(list.body.schools)).toBe(true);
  expect(list.body.schools.some((s: { name: string }) => s.name === name)).toBe(false);
});
