import { test, expect, asFile } from '../../fixtures';
import data from '../../data/empty-school-name-and-city-show-both-field-errors-3baf.json';

test('Empty school name and city show both field errors and save nothing', async ({ api }) => {
  const before = await api('GET', '/api/schools');
  expect(before.status).toBe(200);
  const beforeIds = (before.body.schools as Array<{ id: string }>).map((s) => s.id);

  const res = await api('POST', '/api/schools', undefined, {
    multipart: { schoolName: data.schoolName, city: data.city, studentsCsv: asFile(data.csvFileName, data.csvContent) },
  });
  expect(res.status).toBe(400);
  expect(res.body).toMatchObject({
    error: expect.any(String),
    saved: false,
    errors: { schoolName: data.messages.schoolName, city: data.messages.city },
  });
  expect(res.body.errors.studentsCsv).toBeUndefined();

  const after = await api('GET', '/api/schools');
  expect(after.status).toBe(200);
  const newOnes = (after.body.schools as Array<{ id: string }>).filter((s) => !beforeIds.includes(s.id));
  expect(newOnes).toHaveLength(0);
});
