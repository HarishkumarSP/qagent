import { test, expect, unique, asFile } from '../../fixtures';
import data from '../../data/valid-school-with-5-students-is-created-and-listed-054e.json';

test('Valid school with 5 students is created and listed with its detail page', async ({ api }) => {
  const name = unique(data.schoolName);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.csvFileName, data.csvContent) } });
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({
    saved: true,
    school: { id: expect.any(String), name, city: data.city },
    imported: data.imported,
    duplicates: [],
    invalidRows: 0,
    message: expect.any(String),
  });
  const id = res.body.school.id;

  const list = await api('GET', '/api/schools');
  expect(list.status).toBe(200);
  expect(Array.isArray(list.body.schools)).toBe(true);
  const entry = list.body.schools.find((s: any) => s.id === id);
  expect(entry).toMatchObject({ id, name, city: data.city, createdAt: expect.any(String), studentCount: data.imported });

  const detail = await api('GET', `/api/schools/${id}`);
  expect(detail.status).toBe(200);
  expect(detail.body.school).toMatchObject({ id, name, city: data.city });
  expect(detail.body.students).toHaveLength(data.students.length);
  for (const s of data.students) {
    const found = detail.body.students.filter((x: any) => x.studentId === s.studentId);
    expect(found).toHaveLength(1);
    expect(found[0].name).toBe(s.name);
    expect(String(found[0].grade)).toBe(s.grade);
  }
});
