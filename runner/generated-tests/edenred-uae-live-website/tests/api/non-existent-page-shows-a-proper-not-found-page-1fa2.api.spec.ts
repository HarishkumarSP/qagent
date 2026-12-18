import { test, expect } from '../../fixtures';
import data from '../../data/non-existent-page-shows-a-proper-not-found-page-1fa2.json';

test('Non-existent page shows a proper not-found page', async ({ api }) => {
  const res = await api('GET', data.missingPath);
  expect(res.status).toBe(404);
  expect(typeof res.body).toBe('string');
  expect(String(res.body).length).toBeGreaterThan(0);
  expect(String(res.body)).toMatch(/not found|404/i);
});
