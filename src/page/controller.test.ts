import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageStatus } from '../protocol/bridge';
import { createController, type Controller } from './controller';
import type { MemeFrames } from './meme-frames';

const cameraFrame = {} as VideoFrame;
const memeFrame = {} as VideoFrame;

interface Setup {
  readonly controller: Controller;
  readonly reports: PageStatus[];
  /** Every request made to switch (`true`) or give back (`false`) the page's preview. */
  readonly previewSyncs: boolean[];
  readonly frames: MemeFrames;
  /** Moves the injected clock, without firing timers. */
  readonly advance: (ms: number) => void;
}

function setup(
  options: {
    supported?: boolean;
    ready?: Record<string, Promise<boolean>>;
    /** Camera tracks live at the start; one by default, as during a call. */
    liveTracks?: number;
    /** Preview elements the page has that can be pointed at the track being sent. */
    previews?: number;
  } = {},
): Setup {
  const ready = options.ready ?? { a: Promise.resolve(true), b: Promise.resolve(true) };
  let clock = 1000;
  const reports: PageStatus[] = [];
  const previewSyncs: boolean[] = [];
  const frames: MemeFrames = {
    load: vi.fn(),
    evict: vi.fn(),
    whenReady: (id) => ready[id] ?? Promise.resolve(false),
    frame: vi.fn(() => memeFrame),
    releaseStill: vi.fn(),
  };
  const controller = createController({
    supported: options.supported ?? true,
    frames,
    report: (status) => reports.push(status),
    syncPreview: (active) => {
      previewSyncs.push(active);
      return active ? (options.previews ?? 0) : 0;
    },
    now: () => clock,
  });
  for (let track = 0; track < (options.liveTracks ?? 1); track += 1) controller.trackStarted();
  return {
    controller,
    reports,
    previewSyncs,
    frames,
    advance: (ms) => {
      clock += ms;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('show', () => {
  it('puts the meme on screen once its image is ready', async () => {
    const { controller } = setup();
    controller.configure(true);

    await controller.show('a', null);

    expect(controller.status().showing).toBe('a');
  });

  it('is ignored while MemeCam is switched off', async () => {
    const { controller } = setup();
    controller.configure(false);

    await controller.show('a', null);

    expect(controller.status().showing).toBeNull();
  });

  it('is ignored for an image that was never loaded', async () => {
    const { controller } = setup();
    controller.configure(true);

    await controller.show('missing', null);

    expect(controller.status().showing).toBeNull();
  });

  it('is ignored when the browser cannot replace video', async () => {
    const { controller } = setup({ supported: false });
    controller.configure(true);

    await controller.show('a', null);

    expect(controller.status().showing).toBeNull();
  });

  it('is ignored while no camera is live, so a meme cannot be armed for later', async () => {
    const { controller } = setup({ liveTracks: 0 });
    controller.configure(true);

    await controller.show('a', null);
    controller.trackStarted();

    expect(controller.status().showing).toBeNull();
  });

  it('is dropped when the camera is restored before its image finished decoding', async () => {
    let finishDecoding: (ok: boolean) => void = () => undefined;
    const slow = new Promise<boolean>((resolve) => {
      finishDecoding = resolve;
    });
    const { controller } = setup({ ready: { slow } });
    controller.configure(true);
    const pending = controller.show('slow', null);

    controller.restore();
    finishDecoding(true);
    await pending;

    expect(controller.status().showing).toBeNull();
  });

  it('replaces a meme already on screen', async () => {
    const { controller } = setup();
    controller.configure(true);
    await controller.show('a', null);

    await controller.show('b', null);

    expect(controller.status().showing).toBe('b');
  });
});

describe('replace', () => {
  it('lets the camera through while no meme is on screen', () => {
    const { controller } = setup();
    controller.configure(true);

    expect(controller.replace(cameraFrame, 'source')).toBeNull();
  });

  it('answers with the meme frame while a meme is on screen', async () => {
    const { controller } = setup();
    controller.configure(true);
    await controller.show('a', null);

    expect(controller.replace(cameraFrame, 'source')).toBe(memeFrame);
  });

  it('reports how long the switch took, measured from the request', async () => {
    const { controller, advance } = setup();
    controller.configure(true);
    await controller.show('a', null);
    advance(30);

    controller.replace(cameraFrame, 'source');

    expect(controller.status().lastSwitchMs).toBe(30);
  });

  it('keeps the meme until its deadline', async () => {
    const { controller, advance } = setup();
    controller.configure(true);
    await controller.show('a', 3000);
    advance(2999);

    expect(controller.replace(cameraFrame, 'source')).toBe(memeFrame);
  });

  it('returns to the camera on the first frame past the deadline', async () => {
    const { controller, advance } = setup();
    controller.configure(true);
    await controller.show('a', 3000);
    advance(3000);

    expect(controller.replace(cameraFrame, 'source')).toBeNull();
  });

  it('lets the camera through if the image on screen is no longer decoded', async () => {
    const { controller, frames } = setup();
    controller.configure(true);
    await controller.show('a', null);
    vi.mocked(frames.frame).mockReturnValue(null);

    expect(controller.replace(cameraFrame, 'source')).toBeNull();
  });
});

describe('a page that processes the camera before sending it', () => {
  it('gets the meme on the track it sends', async () => {
    const { controller } = setup();
    controller.configure(true);
    await controller.show('a', null);

    expect(controller.replace(cameraFrame, 'outgoing')).toBe(memeFrame);
  });

  it('also gets the meme at the camera, so its own preview shows it whatever it renders from', async () => {
    const { controller } = setup();
    controller.configure(true);
    await controller.show('a', null);
    controller.replace(cameraFrame, 'outgoing');

    expect(controller.replace(cameraFrame, 'source')).toBe(memeFrame);
  });

  it('is reported, so the interface can say the preview stays on the camera', () => {
    const { controller } = setup();

    controller.replace(cameraFrame, 'outgoing');

    expect(controller.status().downstream).toBe(true);
  });

  it('is reported as gone once its processed track stops carrying frames', () => {
    const { controller, reports, advance } = setup();
    controller.replace(cameraFrame, 'outgoing');
    advance(500);

    controller.replace(cameraFrame, 'source');

    expect(reports.at(-1)).toMatchObject({ downstream: false });
  });

  it('still returns to the camera at the deadline', async () => {
    const { controller, advance } = setup();
    controller.configure(true);
    await controller.show('a', 3000);
    advance(3000);

    expect(controller.replace(cameraFrame, 'outgoing')).toBeNull();
  });
});

describe('the page’s own preview', () => {
  it('is pointed at the track being sent when a meme goes in after the page’s effects', async () => {
    const { controller } = setup({ previews: 1 });
    controller.configure(true);
    controller.replace(cameraFrame, 'outgoing');

    await controller.show('a', null);

    expect(controller.status()).toMatchObject({ downstream: true, previewSwitched: true });
  });

  it('is reported as untouched when the page has no preview that can be switched', async () => {
    const { controller } = setup({ previews: 0 });
    controller.configure(true);
    controller.replace(cameraFrame, 'outgoing');

    await controller.show('a', null);

    expect(controller.status()).toMatchObject({ downstream: true, previewSwitched: false });
  });

  it('is left alone when the meme goes in at the camera, which the page already previews', async () => {
    const { controller, previewSyncs } = setup({ previews: 1 });
    controller.configure(true);

    await controller.show('a', null);

    expect(previewSyncs).not.toContain(true);
  });

  it('is given back when the camera is restored', async () => {
    const { controller, previewSyncs } = setup({ previews: 1 });
    controller.configure(true);
    controller.replace(cameraFrame, 'outgoing');
    await controller.show('a', null);

    controller.restore();

    expect(previewSyncs.at(-1)).toBe(false);
    expect(controller.status().previewSwitched).toBe(false);
  });

  it('is given back when the page stops sending a processed track mid-meme', async () => {
    const { controller, advance } = setup({ previews: 1 });
    controller.configure(true);
    controller.replace(cameraFrame, 'outgoing');
    await controller.show('a', null);
    advance(500);

    controller.replace(cameraFrame, 'source');

    expect(controller.status()).toMatchObject({ downstream: false, previewSwitched: false });
  });

  it('is looked at again periodically while the meme is up, to catch a new preview element', async () => {
    const { controller, previewSyncs } = setup({ previews: 1 });
    controller.configure(true);
    controller.replace(cameraFrame, 'outgoing');
    await controller.show('a', null);
    const before = previewSyncs.length;

    Array.from({ length: 15 }).forEach(() => controller.replace(cameraFrame, 'outgoing'));

    expect(previewSyncs.length).toBe(before + 1);
  });
});

describe('isActive', () => {
  it('is false until the configuration is known', () => {
    expect(setup().controller.isActive()).toBe(false);
  });

  it('follows the on/off switch', () => {
    const { controller } = setup();

    controller.configure(true);

    expect(controller.isActive()).toBe(true);
  });

  it('is false when the browser cannot replace video', () => {
    const { controller } = setup({ supported: false });

    controller.configure(true);

    expect(controller.isActive()).toBe(false);
  });
});

describe('automatic restore without frames', () => {
  it('still reports the camera once the duration has passed', async () => {
    const { controller, advance } = setup();
    controller.configure(true);
    await controller.show('a', 3000);

    advance(3020);
    vi.advanceTimersByTime(3020);

    expect(controller.status().showing).toBeNull();
  });
});

describe('restore', () => {
  it('returns to the camera and frees the frame kept for the meme', async () => {
    const { controller, frames } = setup();
    controller.configure(true);
    await controller.show('a', null);

    controller.restore();

    expect(controller.status().showing).toBeNull();
    expect(frames.releaseStill).toHaveBeenCalledOnce();
  });
});

describe('configure', () => {
  it('takes the meme off screen when MemeCam is switched off', async () => {
    const { controller } = setup();
    controller.configure(true);
    await controller.show('a', null);

    controller.configure(false);

    expect(controller.status()).toMatchObject({ enabled: false, showing: null });
  });
});

describe('evict', () => {
  it('takes the meme off screen when its image is removed', async () => {
    const { controller, frames } = setup();
    controller.configure(true);
    await controller.show('a', null);

    controller.evict(['a']);

    expect(controller.status().showing).toBeNull();
    expect(frames.evict).toHaveBeenCalledWith(['a']);
  });

  it('leaves the meme on screen when another image is removed', async () => {
    const { controller } = setup();
    controller.configure(true);
    await controller.show('a', null);

    controller.evict(['b']);

    expect(controller.status().showing).toBe('a');
  });
});

describe('shouldIntercept', () => {
  it('follows the configuration once it is known', async () => {
    const { controller } = setup();
    controller.configure(true);

    await expect(controller.shouldIntercept()).resolves.toBe(true);
  });

  it('waits for a configuration that arrives late', async () => {
    const { controller } = setup();
    const decision = controller.shouldIntercept();

    controller.configure(true);

    await expect(decision).resolves.toBe(true);
  });

  it('leaves the camera alone when no configuration ever arrives', async () => {
    const { controller } = setup();
    const decision = controller.shouldIntercept();

    await vi.advanceTimersByTimeAsync(1000);

    await expect(decision).resolves.toBe(false);
  });

  it('leaves the camera alone when the browser cannot replace video', async () => {
    const { controller } = setup({ supported: false });
    controller.configure(true);

    await expect(controller.shouldIntercept()).resolves.toBe(false);
  });
});

describe('track accounting', () => {
  it('counts the camera tracks routed through MemeCam', () => {
    const { controller } = setup({ liveTracks: 0 });

    controller.trackStarted();
    controller.trackStarted();
    controller.trackEnded();

    expect(controller.status().liveTracks).toBe(1);
  });

  it('reports every change to the extension', () => {
    const { controller, reports } = setup({ liveTracks: 0 });

    controller.trackStarted();

    expect(reports.at(-1)).toMatchObject({ liveTracks: 1 });
  });

  it('takes the meme off when the last camera track ends', async () => {
    const { controller } = setup();
    controller.configure(true);
    await controller.show('a', null);

    controller.trackEnded();

    expect(controller.status()).toMatchObject({ liveTracks: 0, showing: null });
  });

  it('keeps the meme while another camera track is still live', async () => {
    const { controller } = setup({ liveTracks: 2 });
    controller.configure(true);
    await controller.show('a', null);

    controller.trackEnded();

    expect(controller.status().showing).toBe('a');
  });
});
