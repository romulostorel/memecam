import { CAMERA, reducePlayback, type Playback, type PlaybackEvent } from '../domain/playback';
import type { PageStatus } from '../protocol/bridge';
import type { MemeFrames } from './meme-frames';

/**
 * How long a camera request waits to learn whether MemeCam is enabled before
 * giving up and handing the page its untouched stream. The answer normally
 * arrives within a few milliseconds of page load, long before any call starts.
 */
const CONFIG_TIMEOUT_MS = 1000;

/**
 * How recently a frame must have passed through a relay on an outgoing track
 * for the page to count as "processing the camera itself". Generous against a
 * low frame rate, short enough to notice within a blink that the page went
 * back to sending the camera directly.
 */
const DOWNSTREAM_FRESH_MS = 500;

/**
 * While a meme is inserted after the page's effects, the page's preview
 * elements are looked at again every this many outgoing frames, to catch one
 * the page created or reassigned in the meantime. About half a second.
 */
const PREVIEW_RESYNC_FRAMES = 15;

/**
 * Where a frame is being looked at:
 * - `source`: on the camera stand-in, before anything the page does;
 * - `outgoing`: on a relay of the track the page sends, after its own processing.
 */
export type Stage = 'source' | 'outgoing';

export interface ControllerDeps {
  readonly supported: boolean;
  readonly frames: MemeFrames;
  readonly report: (status: PageStatus) => void;
  /**
   * Points the page's own preview at what is really being sent (`true`), or
   * gives it back (`false`). Returns how many preview elements show it now.
   */
  readonly syncPreview: (active: boolean) => number;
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
 *
 * A meme goes in at both stages. At the camera stand-in, so the page's own
 * preview shows it whatever the page renders that preview from. And, when the
 * page sends a processed version of the camera (a relay on the outgoing track
 * is carrying frames), again after that processing, so others get the whole
 * meme rather than what the page's effect made of it.
 *
 * In that second case the page's preview shows the effect's version of the
 * meme, so for as long as the meme is up any preview element playing the sent
 * track is pointed at the relay instead.
 */
export interface Controller {
  configure(enabled: boolean): void;
  /** Whether new camera tracks should be routed through MemeCam. */
  shouldIntercept(): Promise<boolean>;
  /** Whether MemeCam is usable and switched on right now, as far as is known. */
  isActive(): boolean;
  show(id: string, durationMs: number | null): Promise<void>;
  restore(): void;
  evict(ids: readonly string[]): void;
  /** Called for every frame at either stage: a replacement, or `null` to let the frame through. */
  replace(frame: VideoFrame, stage: Stage): VideoFrame | null;
  trackStarted(): void;
  trackEnded(): void;
  status(): PageStatus;
}

export function createController(deps: ControllerDeps): Controller {
  const { supported, frames, report, syncPreview, now } = deps;

  let enabled = false;
  let playback: Playback = CAMERA;
  let liveTracks = 0;
  let lastSwitchMs: number | null = null;
  /** When the show request being served arrived; cleared once its first frame is out. */
  let switchRequestedAt: number | null = null;
  /** Invalidates a `show` still waiting for its image when something newer happens. */
  let generation = 0;
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  /** When a frame last passed through a relay on an outgoing track. */
  let lastOutgoingFrameAt = Number.NEGATIVE_INFINITY;
  /** The `downstream` value last reported, to report again only when it changes. */
  let reportedDownstream = false;
  /** Whether the page's preview is currently pointed at the track being sent. */
  let previewSwitched = false;
  let outgoingFramesSincePreviewSync = 0;

  const downstream = (): boolean => now() - lastOutgoingFrameAt < DOWNSTREAM_FRESH_MS;

  /** Brings the page's preview in line with the state. Returns whether that changed anything. */
  const updatePreview = (): boolean => {
    outgoingFramesSincePreviewSync = 0;
    const switched = syncPreview(playback.mode === 'meme' && downstream()) > 0;
    const changed = switched !== previewSwitched;
    previewSwitched = switched;
    return changed;
  };

  let announceConfigured: () => void = () => undefined;
  const configured = new Promise<void>((resolve) => {
    announceConfigured = resolve;
  });

  const status = (): PageStatus => {
    reportedDownstream = downstream();
    return {
      supported,
      enabled,
      liveTracks,
      showing: playback.mode === 'meme' ? playback.memeId : null,
      downstream: reportedDownstream,
      previewSwitched,
      lastSwitchMs,
    };
  };

  const transition = (event: PlaybackEvent): void => {
    const next = reducePlayback(playback, event);
    if (next === playback) return;
    playback = next;
    if (next.mode === 'camera') {
      clearTimeout(deadlineTimer);
      switchRequestedAt = null;
      frames.releaseStill();
    }
    updatePreview();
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

    isActive() {
      return supported && enabled;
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

    replace(frame, stage) {
      if (stage === 'outgoing') lastOutgoingFrameAt = now();
      if (downstream() !== reportedDownstream) {
        // The page started or stopped sending a processed track.
        updatePreview();
        report(status());
      }
      if (playback.mode !== 'meme') return null;
      // Driven by frames rather than a timer: timers are throttled in
      // background tabs, frame delivery is not.
      transition({ type: 'tick', now: now() });
      if (playback.mode !== 'meme') return null;
      if (stage === 'outgoing') {
        outgoingFramesSincePreviewSync += 1;
        if (outgoingFramesSincePreviewSync >= PREVIEW_RESYNC_FRAMES && updatePreview()) {
          report(status());
        }
      }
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
