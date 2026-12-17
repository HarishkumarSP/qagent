import { test, expect, unique, asFile } from '../../fixtures';
import data from '../../data/columns-in-a-different-order-with-an-extra-column-4358.json';

test('Columns in a different order with an extra column are accepted', async ({ api }) => {
  const name = unique(data.schoolName);
  const res = await api('POST', '/api/schools', undefined, { multipart: { schoolName: name, city: data.city, studentsCsv: asFile(data.csvName, data.csvContent) } });
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ saved: true, imported: data.imported, duplicates: [], school: { id: expect.any(String), name, city: data.city } });
  expect(res.body.missingColumns).toBeUndefined();
  const detail = await api('GET', `/api/schools/${res.body.school.id}`);
  expect(detail.status).toBe(200);
  expect(detail.body.students).toHaveLength(3);
  expect(detail.body.students).toEqual(expect.arrayContaining([
    expect.objectContaining({ studentId: 'ST201', name: 'Ivan Petrov', grade: '4' }),
    expect.objectContaining({ studentId: 'ST202', name: 'Julia Chen', grade: '5' }),
    expect.objectContaining({ studentId: 'ST203', name: 'Kofi Mensah', grade: '6' })
  ]));
});
