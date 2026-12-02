import { describe, expect, it } from 'vitest';
import type { PageStatus } from '../protocol/bridge';
import type { CallTabReply } from './call-tabs';
import { canShow, summarise, type Transmission } from './overview';

const status = (patch: Partial<PageStatus> = {}): PageStatus => ({
  supported: true,
  enabled: true,
  liveTracks: 0,
  showing: null,
  downstream: false,
  previewSwitched: false,
  lastSwitchMs: null,
  ...patch,
});

const tab = (tabId: number, patch?: Partial<PageStatus>): CallTabReply => ({
  tabId,
  reachable: true,
  status: status(patch),
});

const stale = (tabId: number): CallTabReply => ({ tabId, reachable: false, status: null });

describe('summarise', () => {
  it.each<{ name: string; enabled: boolean; tabs: CallTabReply[]; expected: Transmission }>([
    {
      name: 'reports disabled whatever the tabs say',
      enabled: false,
      tabs: [tab(1, { liveTracks: 1, showing: 'a' })],
      expected: { kind: 'disabled' },
    },
    {
      name: 'reports no call without call tabs',
      enabled: true,
      tabs: [],
      expected: { kind: 'no-call' },
    },
    {
      name: 'asks for a reload when no call tab answers',
      enabled: true,
      tabs: [stale(1), stale(2)],
      expected: { kind: 'reload-needed' },
    },
    {
      name: 'reports the camera off when a tab answers without a live track',
      enabled: true,
      tabs: [tab(1)],
      expected: { kind: 'camera-off' },
    },
    {
      name: 'reports the camera off when a tab answers before its page script reported',
      enabled: true,
      tabs: [{ tabId: 1, reachable: true, status: null }],
      expected: { kind: 'camera-off' },
    },
    {
      name: 'reports the camera when a track is live',
      enabled: true,
      tabs: [tab(1, { liveTracks: 1 })],
      expected: { kind: 'camera' },
    },
    {
      name: 'reports the meme on air',
      enabled: true,
      tabs: [tab(1, { liveTracks: 1, showing: 'a' })],
      expected: { kind: 'meme', memeId: 'a' },
    },
    {
      name: 'prefers a meme on air in one tab over a camera in another',
      enabled: true,
      tabs: [tab(1, { liveTracks: 1 }), tab(2, { liveTracks: 1, showing: 'b' })],
      expected: { kind: 'meme', memeId: 'b' },
    },
    {
      name: 'prefers a live camera over a tab that needs a reload',
      enabled: true,
      tabs: [stale(1), tab(2, { liveTracks: 1 })],
      expected: { kind: 'camera' },
    },
    {
      name: 'reports unsupported when no answering tab can replace video',
      enabled: true,
      tabs: [tab(1, { supported: false })],
      expected: { kind: 'unsupported' },
    },
  ])('$name', ({ enabled, tabs, expected }) => {
    expect(summarise(enabled, tabs)).toEqual(expected);
  });
});

describe('canShow', () => {
  it.each<{ kind: Transmission['kind']; expected: boolean }>([
    { kind: 'camera', expected: true },
    { kind: 'camera-off', expected: false },
    { kind: 'no-call', expected: false },
    { kind: 'reload-needed', expected: false },
    { kind: 'unsupported', expected: false },
    { kind: 'disabled', expected: false },
  ])('is $expected while the status is $kind', ({ kind, expected }) => {
    expect(canShow({ kind } as Transmission)).toBe(expected);
  });

  it('is true while a meme is on air, so another one can replace it', () => {
    expect(canShow({ kind: 'meme', memeId: 'a' })).toBe(true);
  });
});
