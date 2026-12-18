import { test as base, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

export { expect };

export type TestFile = { name: string; mimeType: string; buffer: Buffer };
export type ApiResult = { status: number; body: any; ms: number };
export type ApiOptions = { multipart?: Record<string, string | number | boolean | TestFile> };
export type Api = (method: string, path: string, data?: unknown, options?: ApiOptions) => Promise<ApiResult>;

/** Use in a test file: test.use({ storageState: SIGNED_OUT }) */
export const SIGNED_OUT = { cookies: [], origins: [] };
/** Session of the second account (TEST_SECOND_USER). Use: test.skip(!hasSecondUser, '...'); test.use({ storageState: SECOND_USER }) */
export const hasSecondUser = Boolean(process.env.TEST_SECOND_USER && process.env.TEST_SECOND_PASSWORD);
export const SECOND_USER = hasSecondUser ? '.auth/second.json' : SIGNED_OUT;

/** A value that no earlier test run has used. */
export const unique = (text: string) => `${text} ${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

/** A file made in memory, for setInputFiles() and for api(..., { multipart }). */
export const asFile = (name: string, content: string): TestFile => ({
  name, mimeType: name.endsWith('.csv') ? 'text/csv' : name.endsWith('.json') ? 'application/json' : 'text/plain', buffer: Buffer.from(content),
});

const forLog = (parts: NonNullable<ApiOptions['multipart']>) =>
  Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, typeof v === 'object' ? `${v.name} (${v.buffer.length} bytes)` : v]));

/**
 * Every test gets a unique x-correlation-id, so its requests can be found in the server log.
 * Network traffic (HAR), console output and API calls are saved next to the test result.
 */
export const test = base.extend<{ correlationId: string; api: Api }>({
  correlationId: [
    async ({}, use, testInfo) => {
      const id = randomUUID();
      testInfo.annotations.push({ type: 'correlation-id', description: id });
      await use(id);
    },
    { auto: true },
  ],

  contextOptions: async ({ contextOptions }, use, testInfo) => {
    const path = testInfo.outputPath('network.har');
    testInfo.attachments.push({ name: 'har', path, contentType: 'application/json' });
    await use({ ...contextOptions, recordHar: { path, content: 'embed' } });
  },

  page: async ({ page, baseURL, correlationId }, use, testInfo) => {
    // Wait for the HTML, not for every tracker script: slow public sites otherwise time out.
    const goto = page.goto.bind(page);
    page.goto = (url, options) => goto(url, { waitUntil: 'domcontentloaded', ...options });
    // Same origin only: a custom header on other origins would trigger CORS errors.
    const origin = new URL(baseURL!).origin;
    await page.route((url) => url.origin === origin, (route) =>
      route.continue({ headers: { ...route.request().headers(), 'x-correlation-id': correlationId, 'x-request-id': correlationId } }));

    const lines: { type: string; text: string }[] = [];
    page.on('console', (m) => lines.push({ type: m.type(), text: m.text() }));
    page.on('pageerror', (e) => lines.push({ type: 'pageerror', text: e.message }));
    await use(page);

    const save = (name: string, file: string, content: string, contentType: string) => {
      const path = testInfo.outputPath(file);
      writeFileSync(path, content);
      testInfo.attachments.push({ name, path, contentType });
    };
    save('console', 'console.json', JSON.stringify(lines, null, 2), 'application/json');
    if (testInfo.status !== testInfo.expectedStatus) {
      const tree = await page.locator('body').ariaSnapshot({ timeout: 3_000 }).catch(() => '');
      save('page-snapshot', 'page-snapshot.txt', tree, 'text/plain');
    }
  },

  /** Calls the API with the session of this test. Returns status, parsed body and duration. */
  api: async ({ playwright, baseURL, storageState, correlationId }, use, testInfo) => {
    const request = await playwright.request.newContext({
      baseURL, storageState, extraHTTPHeaders: { 'x-correlation-id': correlationId, 'x-request-id': correlationId },
    });
    const calls: unknown[] = [];
    await use(async (method, path, data, { multipart } = {}) => {
      const start = Date.now();
      const res = await request.fetch(path, { method, maxRedirects: 0, ...(multipart ? { multipart } : { data: data as any }) });
      const text = await res.text();
      let body: any = text;
      try { body = JSON.parse(text); } catch { /* not JSON */ }
      const ms = Date.now() - start;
      calls.push({ method, path, request: multipart ? forLog(multipart) : data ?? null, status: res.status(), response: body, ms });
      return { status: res.status(), body, ms };
    });
    const path = testInfo.outputPath('api-calls.json');
    writeFileSync(path, JSON.stringify(calls, null, 2));
    testInfo.attachments.push({ name: 'api-calls', path, contentType: 'application/json' });
    await request.dispose();
  },
});
