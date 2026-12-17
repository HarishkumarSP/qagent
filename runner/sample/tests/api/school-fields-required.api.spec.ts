import { test, expect } from '../../fixtures';

test('Required school fields are validated', async ({ api }) => {
  const res = await api('POST', '/api/schools', { name: '', code: '', email: '', city: '' });
  expect(res.status).toBe(400);
  expect(Object.keys(res.body.errors).sort()).toEqual(['city', 'code', 'email', 'name']);
});
