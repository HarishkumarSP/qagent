import { chromium, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

/** Signs in once through the UI and saves the session for every UI and API test. Without LOGIN_URL (a public site) nobody signs in. */
export default async function globalSetup() {
  if (!process.env.BASE_URL) throw new Error('Set BASE_URL before running the tests (see README.md)');
  if (!process.env.LOGIN_URL) {
    mkdirSync('.auth', { recursive: true });
    writeFileSync('.auth/state.json', JSON.stringify({ cookies: [], origins: [] }));
    return;
  }
  for (const k of ['TEST_USER', 'TEST_PASSWORD']) {
    if (!process.env[k]) throw new Error(`Set ${k} before running the tests (see README.md)`);
  }
  await signIn(process.env.TEST_USER!, process.env.TEST_PASSWORD!, '.auth/state.json');
  // Optional: an account with fewer rights, for access tests.
  const { TEST_SECOND_USER, TEST_SECOND_PASSWORD } = process.env;
  if (TEST_SECOND_USER && TEST_SECOND_PASSWORD) await signIn(TEST_SECOND_USER, TEST_SECOND_PASSWORD, '.auth/second.json');
}

async function signIn(user: string, password: string, file: string) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(process.env.LOGIN_URL!);
    const loginPath = new URL(page.url()).pathname;
    await fillFirst(page, /e-?mail|user ?name|login/i, 'email', user);
    await fillFirst(page, /password/i, 'password', password);
    await page.getByRole('button', { name: /sign in|log ?in|submit|continue/i }).first().click();
    await page.waitForURL((u) => u.pathname !== loginPath, { timeout: 10_000 }).catch(() => {
      throw new Error(`Login failed for ${user}: still on the login page. Check the user name and password.`);
    });
    await page.context().storageState({ path: file });
  } finally {
    await browser.close();
  }
}

async function fillFirst(page: Page, label: RegExp, type: string, value: string) {
  const labelled = page.getByLabel(label).first();
  await ((await labelled.count()) ? labelled : page.locator(`input[type=${type}]`).first()).fill(value);
}
