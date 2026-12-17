import { test, expect, unique, asFile } from '../../fixtures';
import data from '../../data/same-school-name-again-and-in-lower-case-is-reject-8343.json';

test('Same school name again and in lower case is rejected with 409', async ({ api }) => {
  const name = unique(data.schoolName);
  const post = (n: string) => api('POST', '/api/schools', undefined, { multipart: { schoolName: n, city: data.city, studentsCsv: asFile(data.csvName, data.csv) } });
  const first = await post(name);
  expect(first.status).toBe(201);
  expect(first.body).toMatchObject({ saved: true, imported: 5, school: { id: expect.any(String), name, city: data.city } });

  for (const n of [name, name.toLowerCase()]) {
    const res = await post(n);
    expect(res.status).toBe(409);
    expect(res.body.saved).toBe(false);
    expect(typeof res.body.error).toBe('string');
    expect(res.body.errors.schoolName).toBe(data.duplicateText);
  }

  const list = await api('GET', '/api/schools');
  expect(list.status).toBe(200);
  expect(Array.isArray(list.body.schools)).toBe(true);
  const matches = list.body.schools.filter((s: { name: string }) => s.name.trim().toLowerCase() === name.toLowerCase());
  expect(matches).toHaveLength(1);
  expect(matches[0]).toMatchObject({ id: first.body.school.id, name, city: data.city, studentCount: 5 });
});
