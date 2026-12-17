import { chromium, type Page } from '@playwright/test';

/** Signs in once through the UI and saves the session for every UI and API test. */
export default async function globalSetup() {
  for (const k of ['BASE_URL', 'LOGIN_URL', 'TEST_USER', 'TEST_PASSWORD']) {
    if (!process.env[k]) throw new Error(`Set ${k} before running the tests (see README.md)`);
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(process.env.LOGIN_URL!);
    const loginPath = new URL(page.url()).pathname;
    await fillFirst(page, /e-?mail|user ?name|login/i, 'email', process.env.TEST_USER!);
    await fillFirst(page, /password/i, 'password', process.env.TEST_PASSWORD!);
    await page.getByRole('button', { name: /sign in|log ?in|submit|continue/i }).first().click();
    await page.waitForURL((u) => u.pathname !== loginPath, { timeout: 10_000 }).catch(() => {
      throw new Error('Login failed: still on the login page. Check TEST_USER and TEST_PASSWORD.');
    });
    await page.context().storageState({ path: '.auth/state.json' });
  } finally {
    await browser.close();
  }
}

async function fillFirst(page: Page, label: RegExp, type: string, value: string) {
  const labelled = page.getByLabel(label).first();
  await ((await labelled.count()) ? labelled : page.locator(`input[type=${type}]`).first()).fill(value);
}
