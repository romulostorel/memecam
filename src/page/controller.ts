import { CAMERA, reducePlayback, type Playback, type PlaybackEvent } from '../domain/playback';
import type { PageStatus } from '../protocol/bridge';
import type { MemeFrames } from './meme-frames';

/**
 * How long a camera request waits to learn whether MemeCam is enabled before
 * giving up and handing the page its untouched stream. The answer normally
 * arrives within a few milliseconds of page load, long before any call starts.
 */
const CONFIG_TIMEOUT_MS = 1000;

export interface ControllerDeps {
  readonly supported: boolean;
  readonly frames: MemeFrames;
  readonly report: (status: PageStatus) => void;
  /** Monotonic milliseconds. */
  readonly now: () => number;
}

/**
 * The one place that knows what every outgoing camera track should be showing.
 *
 * A meme can only be on air while a camera track is live: a request with the
 * camera off is ignored, and the state returns to "camera" when the last
 * track ends. Otherwise a shortcut pressed with the camera off would arm a
 * meme that appears, to everyone, the moment the camera is turned on.
 */
export interface Controller {
  configure(enabled: boolean): void;
  /** Whether new camera tracks should be routed through MemeCam. */
  shouldIntercept(): Promise<boolean>;
  show(id: string, durationMs: number | null): Promise<void>;
  restore(): void;
  evict(ids: readonly string[]): void;
  /** Called for every camera frame: a replacement frame, or `null` to let the camera through. */
  replace(frame: VideoFrame): VideoFrame | null;
  trackStarted(): void;
  trackEnded(): void;
  status(): PageStatus;
}

export function createController(deps: ControllerDeps): Controller {
  const { supported, frames, report, now } = deps;

  let enabled = false;
  let playback: Playback = CAMERA;
  let liveTracks = 0;
  let lastSwitchMs: number | null = null;
  /** When the show request being served arrived; cleared once its first frame is out. */
  let switchRequestedAt: number | null = null;
  /** Invalidates a `show` still waiting for its image when something newer happens. */
  let generation = 0;
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined;

  let announceConfigured: () => void = () => undefined;
  const configured = new Promise<void>((resolve) => {
    announceConfigured = resolve;
  });

  const status = (): PageStatus => ({
    supported,
    enabled,
    liveTracks,
    showing: playback.mode === 'meme' ? playback.memeId : null,
    lastSwitchMs,
  });

  const transition = (event: PlaybackEvent): void => {
    const next = reducePlayback(playback, event);
    if (next === playback) return;
    playback = next;
    if (next.mode === 'camera') {
      clearTimeout(deadlineTimer);
      switchRequestedAt = null;
      frames.releaseStill();
    }
    report(status());
  };

  const restore = (): void => {
    generation += 1;
    transition({ type: 'restore' });
  };

  return {
    configure(nextEnabled) {
      const changed = nextEnabled !== enabled;
      enabled = nextEnabled;
      announceConfigured();
      if (!enabled) restore();
      if (changed) report(status());
    },

    async shouldIntercept() {
      if (!supported) return false;
      await Promise.race([
        configured,
        new Promise((resolve) => setTimeout(resolve, CONFIG_TIMEOUT_MS)),
      ]);
      return enabled;
    },

    async show(id, durationMs) {
      if (!supported || !enabled || liveTracks === 0) return;
      const requestedAt = now();
      generation += 1;
      const mine = generation;
      if (!(await frames.whenReady(id))) {
        console.warn('[MemeCam] image is not loaded, ignoring show', id);
        return;
      }
      if (mine !== generation || !enabled || liveTracks === 0) return;
      switchRequestedAt = requestedAt;
      transition({ type: 'show', memeId: id, now: now(), durationMs });
      clearTimeout(deadlineTimer);
      if (durationMs !== null) {
        // Frames enforce the deadline to the frame (see `replace`). This timer
        // only matters when no frames flow, e.g. the camera is muted by the
        // hardware while a meme is up, so the reported status still returns
        // to camera.
        deadlineTimer = setTimeout(() => {
          transition({ type: 'tick', now: now() });
        }, durationMs + 20);
      }
    },

    restore,

    evict(ids) {
      if (playback.mode === 'meme' && ids.includes(playback.memeId)) restore();
      frames.evict(ids);
    },

    replace(frame) {
      if (playback.mode !== 'meme') return null;
      // Driven by camera frames rather than a timer: timers are throttled in
      // background tabs, frame delivery is not.
      transition({ type: 'tick', now: now() });
      if (playback.mode !== 'meme') return null;
      const replacement = frames.frame(playback.memeId, frame);
      if (replacement !== null && switchRequestedAt !== null) {
        lastSwitchMs = now() - switchRequestedAt;
        switchRequestedAt = null;
        report(status());
      }
      return replacement;
    },

    trackStarted() {
      liveTracks += 1;
      report(status());
    },

    trackEnded() {
      liveTracks = Math.max(0, liveTracks - 1);
      if (liveTracks === 0) restore();
      report(status());
    },

    status,
  };
}
