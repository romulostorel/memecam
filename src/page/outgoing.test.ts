import { describe, expect, it } from 'vitest';
import { isCameraLike } from './outgoing';

type TrackLike = Parameters<typeof isCameraLike>[0];

const track = (patch: Partial<TrackLike> = {}): TrackLike => ({
  kind: 'video',
  readyState: 'live',
  contentHint: '',
  getSettings: () => ({ width: 1280, height: 720 }),
  ...patch,
});

describe('isCameraLike', () => {
  it('accepts a live video track with no sign of being a screen', () => {
    expect(isCameraLike(track())).toBe(true);
  });

  it('accepts a track hinted as motion, as call apps hint their camera', () => {
    expect(isCameraLike(track({ contentHint: 'motion' }))).toBe(true);
  });

  it.each([
    { name: 'an audio track', patch: { kind: 'audio' } },
    { name: 'a track that has ended', patch: { readyState: 'ended' as const } },
    { name: 'a track hinted as detail, like a shared screen', patch: { contentHint: 'detail' } },
    { name: 'a track hinted as text, like a shared document', patch: { contentHint: 'text' } },
    {
      name: 'a screen capture',
      patch: { getSettings: () => ({ displaySurface: 'monitor' }) },
    },
    {
      name: 'a tab capture',
      patch: { getSettings: () => ({ displaySurface: 'browser' }) },
    },
  ])('rejects $name', ({ patch }) => {
    expect(isCameraLike(track(patch))).toBe(false);
  });
});
