import { test, expect, unique, asFile } from '../../fixtures';
import data from '../../data/rows-with-empty-studentid-or-name-are-skipped-2f0d.json';

test('Rows with empty studentId or name are skipped', async ({ api }) => {
  const name = unique(data.schoolName);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.csvFileName, data.csvContent) } });
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({
    saved: true,
    school: { id: expect.any(String), name, city: data.city },
    imported: data.expectedImported,
    duplicates: expect.any(Array),
    message: expect.any(String),
  });
  const detail = await api('GET', `/api/schools/${res.body.school.id}`);
  expect(detail.status).toBe(200);
  expect(Array.isArray(detail.body.students)).toBe(true);
  const ids = detail.body.students.map((s: { studentId: string }) => s.studentId).sort();
  expect(ids).toEqual([...data.storedIds].sort());
  const names = detail.body.students.map((s: { name: string }) => s.name);
  for (const n of data.skippedNames) expect(names).not.toContain(n);
});
