import { test, expect } from '../../fixtures';
import { newSchool } from '../../data/schools';

test('Onboard a new school', async ({ api }) => {
  const school = newSchool();
  const res = await api('POST', '/api/schools', school);
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ id: expect.any(Number), name: school.name });
});
