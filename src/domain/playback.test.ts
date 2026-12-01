import { describe, expect, it } from 'vitest';
import { CAMERA, reducePlayback, type Playback } from './playback';

const showing = (memeId: string, restoreAt: number | null): Playback => ({
  mode: 'meme',
  memeId,
  restoreAt,
});

describe('reducePlayback', () => {
  it('shows a meme with a deadline when a duration is given', () => {
    const next = reducePlayback(CAMERA, { type: 'show', memeId: 'a', now: 1000, durationMs: 3000 });

    expect(next).toEqual(showing('a', 4000));
  });

  it('shows a meme without a deadline when the duration is indefinite', () => {
    const next = reducePlayback(CAMERA, { type: 'show', memeId: 'a', now: 1000, durationMs: null });

    expect(next).toEqual(showing('a', null));
  });

  it('switches straight from one meme to another and restarts the countdown', () => {
    const next = reducePlayback(showing('a', 4000), {
      type: 'show',
      memeId: 'b',
      now: 3500,
      durationMs: 3000,
    });

    expect(next).toEqual(showing('b', 6500));
  });

  it('restores the camera on demand', () => {
    expect(reducePlayback(showing('a', null), { type: 'restore' })).toBe(CAMERA);
  });

  it('keeps the meme while the deadline has not been reached', () => {
    const state = showing('a', 4000);

    expect(reducePlayback(state, { type: 'tick', now: 3999 })).toBe(state);
  });

  it('restores the camera once the deadline is reached', () => {
    expect(reducePlayback(showing('a', 4000), { type: 'tick', now: 4000 })).toBe(CAMERA);
  });

  it('never restores an indefinite meme on a tick', () => {
    const state = showing('a', null);

    expect(reducePlayback(state, { type: 'tick', now: Number.MAX_SAFE_INTEGER })).toBe(state);
  });

  it('returns the same object when restoring an already restored camera', () => {
    expect(reducePlayback(CAMERA, { type: 'restore' })).toBe(CAMERA);
  });
});
