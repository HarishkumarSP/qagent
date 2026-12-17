import { test, expect, unique, asFile } from '../../fixtures';
import data from '../../data/plain-text-txt-file-is-rejected-as-not-csv-50dd.json';

test('Plain text .txt file is rejected as not CSV', async ({ api }) => {
  const name = unique(data.schoolName);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.fileName, data.fileContent) } });
  expect(res.status).toBe(415);
  expect(res.body).toMatchObject({ saved: false, error: expect.any(String), errors: { studentsCsv: expect.any(String) } });
  expect(res.body.errors.studentsCsv).toContain(data.errorMessage);
  const list = await api('GET', '/api/schools');
  expect(list.status).toBe(200);
  expect(Array.isArray(list.body.schools)).toBe(true);
  const names = list.body.schools.map((s: { name: string }) => s.name.toLowerCase());
  expect(names).not.toContain(name.toLowerCase());
});
