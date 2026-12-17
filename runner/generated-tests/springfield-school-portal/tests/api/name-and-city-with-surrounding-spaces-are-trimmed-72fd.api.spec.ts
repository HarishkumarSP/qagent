import { test, expect, unique, asFile } from '../../fixtures';
import data from '../../data/name-and-city-with-surrounding-spaces-are-trimmed-72fd.json';

test('Name and city with surrounding spaces are trimmed and spaced duplicate is rejected', async ({ api }) => {
  const name = unique(data.schoolName);
  const first = await api('POST', '/api/schools', undefined, { multipart: { schoolName: data.padName + name + data.padName, city: data.padCity + data.city + data.padCity, studentsCsv: asFile(data.csvName, data.csv) } });
  expect(first.status).toBe(201);
  expect(first.body).toMatchObject({ saved: true, imported: 5, school: { id: expect.any(String), name, city: data.city } });
  const second = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.csvName, data.csv) } });
  expect(second.status).toBe(409);
  expect(second.body).toMatchObject({ saved: false, errors: { schoolName: expect.any(String) } });
  expect(second.body.errors.schoolName).toContain(data.duplicateText);
  const list = await api('GET', '/api/schools');
  expect(list.status).toBe(200);
  expect(Array.isArray(list.body.schools)).toBe(true);
  const matches = list.body.schools.filter((s: any) => String(s.name).trim().toLowerCase() === name.toLowerCase());
  expect(matches).toHaveLength(1);
  expect(matches[0]).toMatchObject({ id: first.body.school.id, name, city: data.city, studentCount: 5 });
});
