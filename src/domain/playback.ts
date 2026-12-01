/**
 * What the outgoing video track is showing. Times are milliseconds on whatever
 * monotonic clock the caller uses; the reducer only ever compares them.
 */
export type Playback =
  | { readonly mode: 'camera' }
  | {
      readonly mode: 'meme';
      readonly memeId: string;
      /** When the camera comes back by itself; `null` keeps the meme until restored. */
      readonly restoreAt: number | null;
    };

export type PlaybackEvent =
  | {
      readonly type: 'show';
      readonly memeId: string;
      readonly now: number;
      readonly durationMs: number | null;
    }
  | { readonly type: 'restore' }
  | { readonly type: 'tick'; readonly now: number };

export const CAMERA: Playback = { mode: 'camera' };

/**
 * Returns the same object when nothing changes, so callers can detect a
 * transition with `next !== previous`.
 */
export function reducePlayback(state: Playback, event: PlaybackEvent): Playback {
  switch (event.type) {
    case 'show':
      // Showing while a meme is already up replaces it and restarts the countdown.
      return {
        mode: 'meme',
        memeId: event.memeId,
        restoreAt: event.durationMs === null ? null : event.now + event.durationMs,
      };
    case 'restore':
      return state.mode === 'camera' ? state : CAMERA;
    case 'tick':
      if (state.mode === 'meme' && state.restoreAt !== null && event.now >= state.restoreAt) {
        return CAMERA;
      }
      return state;
  }
}
