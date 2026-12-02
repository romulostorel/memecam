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

type Colour = 'no-video' | 'magenta' | 'blue' | 'cyan' | 'black' | 'camera';

/** Tolerant of video compression; the fake camera is a green test card, none of the other three. */
function classify(rgb: readonly number[] | null): Colour {
  if (rgb === null) return 'no-video';
  const [r = 0, g = 0, b = 0] = rgb;
  if (r > 170 && g < 100 && b > 170) return 'magenta';
  if (r < 90 && g < 100 && b > 170) return 'blue';
  if (r < 100 && g > 170 && b > 170) return 'cyan';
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

/**
 * A call app with a virtual background sends a processed copy of the camera,
 * not the camera. The harness effect paints the left third of every frame
 * cyan; a meme that still shows cyan there went through the effect.
 */
test.describe('when the page applies its own effect before sending', () => {
  const LEFT = [0.1, 0.5] as const;
  const CENTRE = [0.5, 0.5] as const;

  const show = (page: Page): Promise<void> =>
    page.evaluate(() => {
      window.harness.send({ type: 'show', id: 'meme', durationMs: null });
    });

  const restore = (page: Page): Promise<void> =>
    page.evaluate(() => {
      window.harness.send({ type: 'restore' });
    });

  /** Whether the page, asking its own preview element, still gets the stream it assigned. */
  const pageSeesItsOwnStream = (page: Page): Promise<boolean> =>
    page.evaluate(() => {
      const element = document.querySelector<HTMLVideoElement>('#local');
      return element?.srcObject === window.harness.call.previewStream;
    });

  test('the far end and the page’s own preview both get the whole meme', async ({ callPage }) => {
    await callPage.evaluate(() => window.harness.start({ effect: true }));
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('cyan');
    await callPage.evaluate(() => window.harness.load('meme', '#ff00ff', 640, 480));

    await show(callPage);
    await expect.poll(() => colourAt(callPage, 'remote', ...CENTRE)).toBe('magenta');
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('magenta');
    await expect.poll(() => colourAt(callPage, 'local', ...CENTRE)).toBe('magenta');
    await expect.poll(() => colourAt(callPage, 'local', ...LEFT)).toBe('magenta');
    expect(await lastStatus(callPage)).toMatchObject({
      showing: 'meme',
      downstream: true,
      previewSwitched: true,
    });
    expect(await pageSeesItsOwnStream(callPage)).toBe(true);

    await restore(callPage);
    await expect.poll(() => colourAt(callPage, 'remote', ...CENTRE)).toBe('camera');
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('cyan');
    // The preview is back on the page's own processed track.
    await expect.poll(() => colourAt(callPage, 'local', ...CENTRE)).toBe('camera');
    await expect.poll(() => colourAt(callPage, 'local', ...LEFT)).toBe('cyan');

    const seenByPage = await callPage.evaluate(() => {
      const { call } = window.harness;
      return {
        ownTrackOnSender: call.sender.track === call.sentTrack,
        renegotiations: call.renegotiations,
      };
    });
    expect(seenByPage).toEqual({ ownTrackOnSender: true, renegotiations: 0 });
    expect(await pageSeesItsOwnStream(callPage)).toBe(true);
    expect(await lastStatus(callPage)).toMatchObject({ showing: null, previewSwitched: false });
  });

  test('a preview playing a copy of the sent track shows the whole meme, as on Google Meet', async ({
    callPage,
  }) => {
    // Meet's self-view plays a different track object than the one it sends
    // (diagnostic line from a real call, 2026-12-01).
    await callPage.evaluate(() => window.harness.start({ effect: true, previewOf: 'clone' }));
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('cyan');
    await callPage.evaluate(() => window.harness.load('meme', '#ff00ff', 640, 480));

    await show(callPage);

    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('magenta');
    await expect.poll(() => colourAt(callPage, 'local', ...LEFT)).toBe('magenta');
    expect(await lastStatus(callPage)).toMatchObject({ downstream: true, previewSwitched: true });
    expect(await pageSeesItsOwnStream(callPage)).toBe(true);

    await restore(callPage);
    await expect.poll(() => colourAt(callPage, 'local', ...LEFT)).toBe('cyan');
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('cyan');
  });

  test('a preview MemeCam cannot switch still shows the meme, as the page’s effect draws it', async ({
    callPage,
  }) => {
    const diagnostics: string[] = [];
    callPage.on('console', (message) => {
      if (message.text().includes('[MemeCam] self-view diagnostic'))
        diagnostics.push(message.text());
    });
    await callPage.evaluate(() => window.harness.start({ effect: true, previewOf: 'separate' }));
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('cyan');
    await callPage.evaluate(() => window.harness.load('meme', '#ff00ff', 640, 480));

    await show(callPage);

    // Others get the whole meme, from after the effect.
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('magenta');
    // The user's own tile shows the meme too, with the effect still painted on it.
    await expect.poll(() => colourAt(callPage, 'local', ...CENTRE)).toBe('magenta');
    expect(await colourAt(callPage, 'local', ...LEFT)).toBe('cyan');
    expect(await lastStatus(callPage)).toMatchObject({ downstream: true, previewSwitched: false });
    await expect.poll(() => diagnostics.length).toBe(1);
    expect(diagnostics[0]).toContain('"previewSwitched":0');

    await restore(callPage);
    await expect.poll(() => colourAt(callPage, 'local', ...CENTRE)).toBe('camera');
    await expect.poll(() => colourAt(callPage, 'remote', ...CENTRE)).toBe('camera');
  });

  test('a preview of the camera itself shows the whole meme', async ({ callPage }) => {
    await callPage.evaluate(() => window.harness.start({ effect: true, previewOf: 'camera' }));
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('cyan');
    await callPage.evaluate(() => window.harness.load('meme', '#ff00ff', 640, 480));

    await show(callPage);

    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('magenta');
    await expect.poll(() => colourAt(callPage, 'local', ...LEFT)).toBe('magenta');
  });

  test('the meme follows the page as it turns the effect on and off mid-call', async ({
    callPage,
  }) => {
    await startCall(callPage);
    await callPage.evaluate(() => window.harness.load('meme', '#ff00ff', 640, 480));

    await callPage.evaluate(() => window.harness.setEffect(true));
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('cyan');
    await show(callPage);
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('magenta');
    await expect.poll(() => colourAt(callPage, 'local', ...LEFT)).toBe('magenta');

    // Effect off while the meme is up: the camera stand-in is sent again and takes over.
    await callPage.evaluate(() => window.harness.setEffect(false));
    await expect.poll(async () => (await lastStatus(callPage))?.downstream).toBe(false);
    await expect.poll(() => colourAt(callPage, 'local', ...LEFT)).toBe('magenta');
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('magenta');
    expect(await pageSeesItsOwnStream(callPage)).toBe(true);

    await restore(callPage);
    await expect.poll(() => colourAt(callPage, 'remote', ...CENTRE)).toBe('camera');
    await expect.poll(() => colourAt(callPage, 'local', ...CENTRE)).toBe('camera');
  });

  test('disabling the processed track sends black, not the meme', async ({ callPage }) => {
    await callPage.evaluate(() => window.harness.start({ effect: true }));
    await expect.poll(() => colourAt(callPage, 'remote', ...LEFT)).toBe('cyan');
    await callPage.evaluate(() => window.harness.load('meme', '#ff00ff', 640, 480));
    await show(callPage);
    await expect.poll(() => colourAt(callPage, 'remote', ...CENTRE)).toBe('magenta');

    await callPage.evaluate(() => {
      window.harness.call.sentTrack.enabled = false;
    });

    await expect.poll(() => colourAt(callPage, 'remote', ...CENTRE)).toBe('black');
  });
});
