import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import { EXAMPLES } from '../src/app/examples';

const root = resolve(import.meta.dirname, '..');
const extensionPath = join(root, 'dist');

/**
 * A URL the production manifest matches. Requests to it never reach Google:
 * they are answered locally with the harness page.
 */
export const CALL_URL = 'https://meet.google.com/e2e-call';

/**
 * As strict as a real call page is likely to be: no remote anything, scripts
 * by nonce only, Trusted Types enforced. If the page script needed eval, DOM
 * string sinks, workers or image fetches, it would fail here first.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'nonce-e2e'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
].join('; ');

export interface Fixtures {
  readonly context: BrowserContext;
  readonly serviceWorker: Worker;
  readonly extensionId: string;
  /** The harness call page, loaded but with the camera not yet requested. */
  readonly callPage: Page;
}

/** Starts a browser on the given profile with the built extension and the harness in place. */
export async function launchWithExtension(profile: string): Promise<BrowserContext> {
  const context = await chromium.launchPersistentContext(profile, {
    // The full browser in its new headless mode; the default headless shell cannot load extensions.
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      // Lets the harness's synthetic microphone produce sound without a click.
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  await context.addInitScript({ path: join(root, 'e2e/harness/underlay.js') });
  const harness = await readFile(join(root, 'e2e/harness/call.html'), 'utf8');
  await context.route('https://meet.google.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      headers: { 'content-security-policy': CONTENT_SECURITY_POLICY },
      body: harness,
    }),
  );
  return context;
}

export async function serviceWorkerOf(context: BrowserContext): Promise<Worker> {
  const [running] = context.serviceWorkers();
  return running ?? (await context.waitForEvent('serviceworker'));
}

/**
 * Waits until a fresh install has added its examples. Until then the install
 * may rewrite the stored state, and a test that adds a meme or writes the
 * state itself could see its change overwritten.
 */
export async function examplesInstalled(worker: Worker): Promise<void> {
  await expect
    .poll(() =>
      worker.evaluate(async () => {
        const stored = await chrome.storage.local.get('memecam.state');
        const state = stored['memecam.state'] as { memes?: unknown[] } | undefined;
        return state?.memes?.length ?? 0;
      }),
    )
    .toBe(EXAMPLES.length);
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires destructuring here
  context: async ({}, use) => {
    const profile = await mkdtemp(join(tmpdir(), 'memecam-e2e-'));
    const context = await launchWithExtension(profile);
    await use(context);
    await context.close();
    await rm(profile, { recursive: true, force: true });
  },

  serviceWorker: async ({ context }, use) => {
    const worker = await serviceWorkerOf(context);
    await examplesInstalled(worker);
    await use(worker);
  },

  extensionId: async ({ serviceWorker }, use) => {
    await use(new URL(serviceWorker.url()).host);
  },

  callPage: async ({ context, serviceWorker }, use) => {
    // Depending on the service worker guarantees the extension is installed first.
    void serviceWorker;
    const page = await context.newPage();
    await page.goto(CALL_URL);
    await use(page);
  },
});

export { expect };
