/**
 * The whole extension, driven the way a person would: add an image on the
 * library page, fire it from the popup, watch the far end of the call.
 *
 * Interface text is looked up through the extension's own i18n, so these
 * tests pass in whatever language the browser runs in.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext, Locator, Page, Worker } from '@playwright/test';
import { EXAMPLES } from '../src/app/examples';
import {
  CALL_URL,
  examplesInstalled,
  expect,
  launchWithExtension,
  serviceWorkerOf,
  test,
} from './fixtures';

type Colour = 'no-video' | 'magenta' | 'blue' | 'camera';

function classify(rgb: readonly number[] | null): Colour {
  if (rgb === null) return 'no-video';
  const [r = 0, g = 0, b = 0] = rgb;
  if (r > 170 && g < 100 && b > 170) return 'magenta';
  if (r < 90 && g < 100 && b > 170) return 'blue';
  return 'camera';
}

/** What the far end of the call is showing at the centre of the picture. */
async function farEnd(call: Page): Promise<Colour> {
  return classify(await call.evaluate(() => window.harness.pixel('remote', 0.5, 0.5)));
}

function message(worker: Worker, key: string, ...values: string[]): Promise<string> {
  return worker.evaluate(([k, v]) => chrome.i18n.getMessage(k, v), [key, values] as const);
}

async function png(page: Page, colour: string, width: number, height: number): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ([fill, w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.fillStyle = fill;
      context.fillRect(0, 0, w, h);
      return canvas.toDataURL('image/png');
    },
    [colour, width, height] as const,
  );
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
}

async function openLibrary(context: BrowserContext, extensionId: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/library.html`);
  return page;
}

/** Adds a solid-colour image to the library through the file picker. */
async function addImage(library: Page, fileName: string, colour: string): Promise<void> {
  await library.getByTestId('file-input').setInputFiles({
    name: fileName,
    mimeType: 'image/png',
    buffer: await png(library, colour, 640, 480),
  });
}

async function startCall(context: BrowserContext): Promise<Page> {
  const call = await context.newPage();
  await call.goto(CALL_URL);
  await call.evaluate(() => window.harness.start());
  await expect.poll(() => farEnd(call)).toBe('camera');
  return call;
}

async function openPopup(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 372, height: 560 });
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  return popup;
}

/** The name box of every meme on the library page, in the order shown. */
async function nameBoxes(library: Page, worker: Worker): Promise<Locator> {
  return library.getByRole('textbox', { name: await message(worker, 'nameLabel') });
}

test('the place to add images says where they are kept before any is added', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const library = await openLibrary(context, extensionId);

  await expect(
    library.getByRole('button', { name: await message(serviceWorker, 'chooseFiles') }),
  ).toBeVisible();
  await expect(library.getByText(await message(serviceWorker, 'importDisclosure'))).toBeVisible();
});

test('a fresh install starts with the examples and leaves the keyed slots to the user', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const library = await openLibrary(context, extensionId);
  const names = await nameBoxes(library, serviceWorker);
  await expect(names).toHaveCount(EXAMPLES.length);
  expect(
    await names.evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).value)),
  ).toEqual([
    await message(serviceWorker, 'exampleJudging'),
    await message(serviceWorker, 'exampleThinking'),
    await message(serviceWorker, 'exampleHelp'),
  ]);

  await addImage(library, 'mine.png', '#ff00ff');
  await expect(names).toHaveCount(EXAMPLES.length + 1);
  // Memes are listed in the order they were added: the examples, then this one.
  const mine = library.getByRole('listitem').filter({ has: names }).last();
  await expect(
    mine.getByRole('combobox', { name: await message(serviceWorker, 'slotLabel') }),
  ).toHaveValue('1');
});

test('images chosen while others are still being added are all kept, each with its own slot', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const library = await openLibrary(context, extensionId);
  const names = await nameBoxes(library, serviceWorker);
  await expect(names).toHaveCount(EXAMPLES.length);
  const colours = ['#ff00ff', '#0000ff', '#00ff00'];

  // Three separate choices in a row, each made before the one before it is
  // stored. Playwright's own file chooser is too slow to make them overlap.
  await library.getByTestId('file-input').evaluate(async (element, fills) => {
    const input = element as HTMLInputElement;
    const files = await Promise.all(
      fills.map(async (fill, index) => {
        const canvas = new OffscreenCanvas(640, 480);
        const context = canvas.getContext('2d');
        if (context === null) throw new Error('no canvas');
        context.fillStyle = fill;
        context.fillRect(0, 0, 640, 480);
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        return new File([blob], `choice-${String(index + 1)}.png`, { type: 'image/png' });
      }),
    );
    for (const file of files) {
      const chosen = new DataTransfer();
      chosen.items.add(file);
      input.files = chosen.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, colours);

  await expect(names).toHaveCount(EXAMPLES.length + colours.length);
  const slots = library.getByRole('combobox', { name: await message(serviceWorker, 'slotLabel') });
  const values = await slots.evaluateAll((boxes) =>
    boxes.map((box) => (box as HTMLSelectElement).value),
  );
  // They may finish in any order; what matters is that none took another's slot.
  expect(values.filter((value) => value !== '').sort()).toEqual(['1', '2', '3']);
});

test('an example can be shown on a call straight away', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  // A meme can only go on air while a camera is live.
  await startCall(context);
  const popup = await openPopup(context, extensionId);
  const thinking = await message(serviceWorker, 'exampleThinking');

  await popup
    .getByRole('button', { name: await message(serviceWorker, 'showMeme', thinking) })
    .click();

  // The status only names a meme once the call tab reports its frames going out.
  await expect(popup.getByTestId('status')).toContainText(
    await message(serviceWorker, 'statusMeme', thinking),
  );
  await expect(
    popup.getByRole('button', { name: await message(serviceWorker, 'showMeme', thinking) }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('a meme added to the library is shown from the popup and taken down again', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const library = await openLibrary(context, extensionId);
  await addImage(library, 'pink_square.png', '#ff00ff');
  const tileName = await message(serviceWorker, 'showMeme', 'pink square');
  await expect(library.getByRole('button', { name: tileName })).toBeVisible();

  const call = await startCall(context);
  const popup = await openPopup(context, extensionId);
  const status = popup.getByTestId('status');
  await expect(status).toContainText(await message(serviceWorker, 'statusCamera'));

  await popup.getByRole('button', { name: tileName }).click();
  await expect.poll(() => farEnd(call)).toBe('magenta');
  await expect(status).toContainText(await message(serviceWorker, 'statusMeme', 'pink square'));
  await expect(popup.getByRole('button', { name: tileName })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await popup.getByRole('button', { name: await message(serviceWorker, 'restoreButton') }).click();
  await expect.poll(() => farEnd(call)).toBe('camera');
  await expect(status).toContainText(await message(serviceWorker, 'statusCamera'));
});

test('the camera comes back by itself after the chosen duration', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const library = await openLibrary(context, extensionId);
  await addImage(library, 'pink.png', '#ff00ff');
  const call = await startCall(context);
  const popup = await openPopup(context, extensionId);
  await expect(popup.getByTestId('status')).toContainText(
    await message(serviceWorker, 'statusCamera'),
  );

  await popup.getByText(await message(serviceWorker, 'autoRestoreSeconds', '3')).click();
  await popup
    .getByRole('button', { name: await message(serviceWorker, 'showMeme', 'pink') })
    .click();
  await expect.poll(() => farEnd(call)).toBe('magenta');

  // No click on "back to camera": the three seconds do it.
  await expect.poll(() => farEnd(call), { timeout: 6000 }).toBe('camera');
  await expect(popup.getByTestId('status')).toContainText(
    await message(serviceWorker, 'statusCamera'),
  );
});

test('keyboard commands show the meme of a slot and restore the camera', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const library = await openLibrary(context, extensionId);
  await addImage(library, 'first.png', '#ff00ff');
  await addImage(library, 'second.png', '#0000ff');
  await expect(
    library.getByRole('button', { name: await message(serviceWorker, 'showMeme', 'second') }),
  ).toBeVisible();
  const call = await startCall(context);

  // Chrome offers no way to synthesise the key press itself; this fires the
  // event the browser raises when the key bound to the command is pressed.
  const press = (command: string): Promise<void> =>
    serviceWorker.evaluate((name) => {
      const event = chrome.commands.onCommand as unknown as { dispatch(name: string): void };
      event.dispatch(name);
    }, command);

  await press('meme-slot-2');
  await expect.poll(() => farEnd(call)).toBe('blue');

  await press('meme-slot-1');
  await expect.poll(() => farEnd(call)).toBe('magenta');

  await press('restore-camera');
  await expect.poll(() => farEnd(call)).toBe('camera');
});

test('a meme request sends the image only to the call tab whose camera is live', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const library = await openLibrary(context, extensionId);
  await addImage(library, 'pink.png', '#ff00ff');
  await expect(
    library.getByRole('button', { name: await message(serviceWorker, 'showMeme', 'pink') }),
  ).toBeVisible();
  const call = await startCall(context);
  // A second Meet tab without a camera, such as a landing page left open.
  const idle = await context.newPage();
  await idle.goto(CALL_URL);

  // What the service worker does on a key press, waiting until every call tab has answered.
  await serviceWorker.evaluate(async () => {
    const tabs = await chrome.tabs.query({ url: 'https://meet.google.com/*' });
    await Promise.all(
      tabs.flatMap((tab) =>
        tab.id === undefined
          ? []
          : [chrome.tabs.sendMessage(tab.id, { type: 'memecam/show-slot', slot: 1 })],
      ),
    );
  });

  await expect.poll(() => farEnd(call)).toBe('magenta');
  expect(await idle.evaluate(() => window.harness.imagesReceived)).toEqual([]);
  const usage = await serviceWorker.evaluate(async () => {
    const stored = await chrome.storage.local.get('memecam.usage');
    return stored['memecam.usage'] as Record<string, number> | undefined;
  });
  expect(Object.values(usage ?? {})).toEqual([1]);

  // Once its camera is live, that tab gets its images like any call.
  await idle.evaluate(() => window.harness.start());
  await expect
    .poll(() => idle.evaluate(() => window.harness.imagesReceived.length))
    .toBeGreaterThan(0);
});

test('renaming, moving and deleting a meme on the library page', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const library = await openLibrary(context, extensionId);
  await addImage(library, 'draft.png', '#ff00ff');
  await expect(
    library.getByRole('button', { name: await message(serviceWorker, 'showMeme', 'draft') }),
  ).toBeVisible();
  const call = await startCall(context);
  const names = await nameBoxes(library, serviceWorker);
  // Memes are listed in the order they were added: the examples, then this one.
  const card = library.getByRole('listitem').filter({ has: names }).last();

  const name = card.getByRole('textbox', { name: await message(serviceWorker, 'nameLabel') });
  await name.fill('This is fine');
  await name.press('Enter');
  const renamed = library.getByRole('button', {
    name: await message(serviceWorker, 'showMeme', 'This is fine'),
  });
  await expect(renamed).toBeVisible();

  await card
    .getByRole('combobox', { name: await message(serviceWorker, 'slotLabel') })
    .selectOption('7');
  // The key finds the meme only once the new slot is saved, a moment after
  // the choice; a person never presses it that fast.
  await expect
    .poll(() =>
      serviceWorker.evaluate(async () => {
        const stored = await chrome.storage.local.get('memecam.state');
        const state = stored['memecam.state'] as { memes: { name: string; slot?: number }[] };
        return state.memes.find((meme) => meme.name === 'This is fine')?.slot;
      }),
    )
    .toBe(7);
  await serviceWorker.evaluate(() => {
    const event = chrome.commands.onCommand as unknown as { dispatch(name: string): void };
    event.dispatch('meme-slot-7');
  });
  await expect.poll(() => farEnd(call)).toBe('magenta');

  // Deleting the meme that is on air also takes it off the call.
  await card.getByRole('button', { name: await message(serviceWorker, 'deleteButton') }).click();
  await card.getByRole('button', { name: await message(serviceWorker, 'deleteConfirm') }).click();
  await expect(renamed).toHaveCount(0);
  await expect.poll(() => farEnd(call)).toBe('camera');
  await expect(names).toHaveCount(EXAMPLES.length);
});

test('a file that is not an image is reported and nothing is added', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const library = await openLibrary(context, extensionId);

  await library.getByTestId('file-input').setInputFiles({
    name: 'notes.png',
    mimeType: 'image/png',
    buffer: Buffer.from('this is not a picture'),
  });

  await expect(library.getByRole('alert')).toContainText(
    await message(serviceWorker, 'importFailed', 'notes.png'),
  );
  await expect(await nameBoxes(library, serviceWorker)).toHaveCount(EXAMPLES.length);
});

test('the library survives a browser restart', async () => {
  const profile = await mkdtemp(join(tmpdir(), 'memecam-e2e-restart-'));

  const first = await launchWithExtension(profile);
  const firstWorker = await serviceWorkerOf(first);
  await examplesInstalled(firstWorker);
  const extensionId = new URL(firstWorker.url()).host;
  const library = await openLibrary(first, extensionId);
  await addImage(library, 'keeper.png', '#ff00ff');
  await expect(
    library.getByRole('button', { name: await message(firstWorker, 'showMeme', 'keeper') }),
  ).toBeVisible();
  await first.close();

  const second = await launchWithExtension(profile);
  const secondWorker = await serviceWorkerOf(second);
  const call = await startCall(second);
  const popup = await openPopup(second, new URL(secondWorker.url()).host);
  await popup
    .getByRole('button', { name: await message(secondWorker, 'showMeme', 'keeper') })
    .click();

  await expect.poll(() => farEnd(call)).toBe('magenta');

  await second.close();
  await rm(profile, { recursive: true, force: true });
});
