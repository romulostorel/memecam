/**
 * The video pipeline, driven at the level of the page script: these tests
 * speak the bridge protocol directly, so they hold regardless of the popup,
 * the storage or the keyboard commands.
 *
 * "Remote" always means the far end of a real WebRTC connection (encoded,
 * sent, decoded), not the local preview.
 */
import type { Page } from '@playwright/test';
import { CALL_URL, expect, test } from './fixtures';

type Colour = 'no-video' | 'magenta' | 'blue' | 'black' | 'camera';

/** Tolerant of video compression; the fake camera is a green test card, none of the other three. */
function classify(rgb: readonly number[] | null): Colour {
  if (rgb === null) return 'no-video';
  const [r = 0, g = 0, b = 0] = rgb;
  if (r > 170 && g < 100 && b > 170) return 'magenta';
  if (r < 90 && g < 100 && b > 170) return 'blue';
  if (r < 60 && g < 60 && b < 60) return 'black';
  return 'camera';
}

async function colourAt(
  page: Page,
  id: 'local' | 'remote',
  fx: number,
  fy: number,
): Promise<Colour> {
  return classify(
    await page.evaluate(([i, x, y]) => window.harness.pixel(i, x, y), [id, fx, fy] as const),
  );
}

/** Starts the call and waits until the far end is showing the camera. */
async function startCall(page: Page): Promise<void> {
  await page.evaluate(() => window.harness.start());
  await expect.poll(() => colourAt(page, 'remote', 0.5, 0.5)).toBe('camera');
}

async function lastStatus(page: Page): Promise<HarnessStatus | undefined> {
  return page.evaluate(() => window.harness.statuses.at(-1));
}

test('gives the page a stand-in track that reports the real camera', async ({ callPage }) => {
  await startCall(callPage);

  const seen = await callPage.evaluate(() => {
    const { call } = window.harness;
    const [real] = window.__underlay.cameraTracks;
    return {
      isStandIn: call.videoTrack !== real,
      videoTracksInStream: call.stream.getVideoTracks().length,
      label: call.videoTrack.label,
      sameDevice: call.videoTrack.getSettings().deviceId === real?.getSettings().deviceId,
      width: call.videoTrack.getSettings().width,
      height: call.videoTrack.getSettings().height,
      requestSeenByBrowser: window.__underlay.requests[0],
    };
  });

  expect(seen).toEqual({
    isStandIn: true,
    videoTracksInStream: 1,
    label: 'fake_device_0',
    sameDevice: true,
    width: 640,
    height: 480,
    // The page's own constraints reach the browser unchanged.
    requestSeenByBrowser: { video: { width: 640, height: 480 }, audio: true },
  });
});

test('shows a still image to the far end and restores the camera on the same track', async ({
  callPage,
}) => {
  await startCall(callPage);
  const before = await callPage.evaluate(() => window.harness.call.sender.track?.id);

  // A square image in a 4:3 frame: the middle is the image, the sides are bars.
  await callPage.evaluate(() => window.harness.load('square', '#ff00ff', 200, 200));
  await callPage.evaluate(() => {
    window.harness.send({ type: 'show', id: 'square', durationMs: null });
  });
  await expect.poll(() => colourAt(callPage, 'remote', 0.5, 0.5)).toBe('magenta');
  await expect.poll(() => colourAt(callPage, 'remote', 0.04, 0.5)).toBe('black');
  await expect.poll(() => colourAt(callPage, 'remote', 0.96, 0.5)).toBe('black');

  await callPage.evaluate(() => {
    window.harness.send({ type: 'restore' });
  });
  await expect.poll(() => colourAt(callPage, 'remote', 0.5, 0.5)).toBe('camera');

  const after = await callPage.evaluate(() => {
    const { call } = window.harness;
    return {
      trackId: call.sender.track?.id,
      sameObject: call.sender.track === call.videoTrack,
      state: call.videoTrack.readyState,
      renegotiations: call.renegotiations,
    };
  });
  expect(after).toEqual({ trackId: before, sameObject: true, state: 'live', renegotiations: 0 });
});

test('switches in well under 100 ms and goes straight from one meme to another', async ({
  callPage,
}) => {
  await startCall(callPage);
  await callPage.evaluate(async () => {
    await window.harness.load('first', '#ff00ff', 640, 480);
    await window.harness.load('second', '#0000ff', 640, 480);
  });
  // Decoding is part of preloading, not of the switch being measured.
  await callPage.waitForTimeout(500);

  await callPage.evaluate(() => {
    window.harness.send({ type: 'show', id: 'first', durationMs: null });
  });
  await expect.poll(async () => (await lastStatus(callPage))?.lastSwitchMs ?? null).not.toBeNull();
  const firstSwitch = (await lastStatus(callPage))?.lastSwitchMs;
  await expect.poll(() => colourAt(callPage, 'remote', 0.5, 0.5)).toBe('magenta');

  await callPage.evaluate(() => {
    window.harness.send({ type: 'show', id: 'second', durationMs: null });
  });
  await expect.poll(() => colourAt(callPage, 'remote', 0.5, 0.5)).toBe('blue');
  const status = await lastStatus(callPage);

  test.info().annotations.push({
    type: 'switch latency',
    description: `${String(firstSwitch)} ms, then ${String(status?.lastSwitchMs)} ms`,
  });
  expect(firstSwitch).toBeLessThan(100);
  expect(status).toMatchObject({ showing: 'second', liveTracks: 1 });
  expect(status?.lastSwitchMs).toBeLessThan(100);
});

test('brings the camera back by itself when the duration runs out', async ({ callPage }) => {
  await startCall(callPage);
  await callPage.evaluate(() => window.harness.load('brief', '#ff00ff', 640, 480));

  await callPage.evaluate(() => {
    window.harness.send({ type: 'show', id: 'brief', durationMs: 1500 });
  });
  await expect.poll(() => colourAt(callPage, 'remote', 0.5, 0.5)).toBe('magenta');
  await expect.poll(() => colourAt(callPage, 'remote', 0.5, 0.5)).toBe('camera');

  const timeline = await callPage.evaluate(() => {
    const { statuses } = window.harness;
    const shown = statuses.find((status) => status.showing === 'brief');
    const restored = statuses.findLast((status) => status.showing === null);
    return { onScreenMs: (restored?.at ?? 0) - (shown?.at ?? 0) };
  });
  // One camera frame of slack either side (the fake camera runs at 20 fps).
  expect(timeline.onScreenMs).toBeGreaterThan(1400);
  expect(timeline.onScreenMs).toBeLessThan(1700);
});

test('keeps the microphone untouched and flowing while the video is replaced', async ({
  callPage,
}) => {
  await startCall(callPage);
  await callPage.evaluate(() => window.harness.load('meme', '#ff00ff', 640, 480));
  const before = await callPage.evaluate(() => window.harness.audioFlow());

  await callPage.evaluate(() => {
    window.harness.send({ type: 'show', id: 'meme', durationMs: null });
  });
  await expect.poll(() => colourAt(callPage, 'remote', 0.5, 0.5)).toBe('magenta');
  await callPage.waitForTimeout(1000);

  const during = await callPage.evaluate(async () => {
    const { call, audioFlow } = window.harness;
    return {
      isTheBrowsersTrack: call.audioTrack === window.__underlay.micTracks[0],
      state: call.audioTrack.readyState,
      enabled: call.audioTrack.enabled,
      audio: await audioFlow(),
    };
  });
  expect(during).toMatchObject({ isTheBrowsersTrack: true, state: 'live', enabled: true });
  expect(during.audio.packets).toBeGreaterThan(before.packets);
  expect(during.audio.energy).toBeGreaterThan(before.energy);
});

test('releases the real camera only when the page has stopped every copy of the track', async ({
  callPage,
}) => {
  await startCall(callPage);

  const lifecycle = await callPage.evaluate(async () => {
    const { call } = window.harness;
    const [real] = window.__underlay.cameraTracks;
    const copy = call.videoTrack.clone();
    const copyLabel = copy.label;
    call.videoTrack.stop();
    const afterFirstStop = real?.readyState;
    copy.stop();
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { copyLabel, afterFirstStop, afterLastStop: real?.readyState };
  });

  expect(lifecycle).toEqual({
    copyLabel: 'fake_device_0',
    afterFirstStop: 'live',
    afterLastStop: 'ended',
  });
  expect(await lastStatus(callPage)).toMatchObject({ liveTracks: 0 });
});

test('ends the stand-in track when the camera itself goes away', async ({ callPage }) => {
  await startCall(callPage);

  const outcome = await callPage.evaluate(async () => {
    const { call } = window.harness;
    let endedEvents = 0;
    call.videoTrack.addEventListener('ended', () => (endedEvents += 1));
    // What the browser does when a camera is unplugged.
    window.__underlay.cameraTracks[0]?.dispatchEvent(new Event('ended'));
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { endedEvents, state: call.videoTrack.readyState };
  });

  expect(outcome).toEqual({ endedEvents: 1, state: 'ended' });
});

test('applies the page’s constraints to the real camera', async ({ callPage }) => {
  await startCall(callPage);

  const settings = await callPage.evaluate(async () => {
    const { call } = window.harness;
    await call.videoTrack.applyConstraints({ width: 320, height: 240 });
    const real = window.__underlay.cameraTracks[0]?.getSettings();
    const seen = call.videoTrack.getSettings();
    return { real: [real?.width, real?.height], seen: [seen.width, seen.height] };
  });

  expect(settings).toEqual({ real: [320, 240], seen: [320, 240] });
});

test('leaves the camera completely alone while MemeCam is switched off', async ({
  context,
  serviceWorker,
}) => {
  await serviceWorker.evaluate(() =>
    chrome.storage.local.set({
      'memecam.state': {
        version: 1,
        settings: { enabled: false, autoRestoreSeconds: 5 },
        memes: [],
      },
    }),
  );
  const page = await context.newPage();
  await page.goto(CALL_URL);
  await startCall(page);

  const untouched = await page.evaluate(
    () => window.harness.call.videoTrack === window.__underlay.cameraTracks[0],
  );

  expect(untouched).toBe(true);
});
