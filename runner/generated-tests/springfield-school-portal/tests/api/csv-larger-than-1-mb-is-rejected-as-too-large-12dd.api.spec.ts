import { test, expect, unique, asFile } from '../../fixtures';
import data from '../../data/csv-larger-than-1-mb-is-rejected-as-too-large-12dd.json';

function bigCsv(): string {
  const rows: string[] = [data.header];
  for (let i = 1; i <= data.rowCount; i++) rows.push(`ST${String(i).padStart(6, '0')},Student Name Number ${i},${(i % 12) + 1}`);
  return rows.join('\n') + '\n';
}

test('CSV larger than 1 MB is rejected as too large', async ({ api }) => {
  const name = unique(data.schoolName);
  const content = bigCsv();
  expect(content.length).toBeGreaterThan(1048576);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.fileName, content) } });
  expect(res.status).toBe(413);
  expect(res.body).toMatchObject({ saved: false, errors: { studentsCsv: expect.any(String) } });
  expect(res.body.errors.studentsCsv).toContain(data.expectedMessage);
  expect(res.body.missingColumns).toBeUndefined();
  const list = await api('GET', '/api/schools');
  expect(list.status).toBe(200);
  expect(Array.isArray(list.body.schools)).toBe(true);
  const names = list.body.schools.map((s: { name: string }) => s.name.toLowerCase());
  expect(names).not.toContain(name.toLowerCase());
});
