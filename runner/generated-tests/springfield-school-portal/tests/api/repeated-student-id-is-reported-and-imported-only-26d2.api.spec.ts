import { test, expect, unique, asFile } from '../../fixtures';
import data from '../../data/repeated-student-id-is-reported-and-imported-only-26d2.json';

test('Repeated student ID is reported and imported only once', async ({ api }) => {
  const name = unique(data.schoolName);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.csvName, data.csv) } });
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ saved: true, imported: data.imported, duplicates: data.duplicates, school: { id: expect.any(String), name, city: data.city } });
  const id = res.body.school.id;
  const list = await api('GET', '/api/schools');
  expect(list.status).toBe(200);
  const entry = list.body.schools.find((s: any) => s.id === id);
  expect(entry).toMatchObject({ name, city: data.city, studentCount: 3, createdAt: expect.any(String) });
  const detail = await api('GET', `/api/schools/${id}`);
  expect(detail.status).toBe(200);
  expect(Array.isArray(detail.body.students)).toBe(true);
  const ids = detail.body.students.map((s: any) => s.studentId).sort();
  expect(ids).toEqual(data.studentIds);
});
