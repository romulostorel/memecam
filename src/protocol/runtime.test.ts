import { describe, expect, it } from 'vitest';
import {
  parseMediaReply,
  parseMediaRequest,
  parseStatusBroadcast,
  parseTabCommand,
  type TabCommand,
} from './runtime';

const status = {
  supported: true,
  enabled: true,
  liveTracks: 1,
  showing: null,
  downstream: false,
  previewSwitched: false,
  lastSwitchMs: null,
};

describe('parseTabCommand', () => {
  it.each<{ name: string; command: TabCommand }>([
    { name: 'show', command: { type: 'memecam/show', memeId: 'a' } },
    { name: 'show-slot', command: { type: 'memecam/show-slot', slot: 9 } },
    { name: 'restore', command: { type: 'memecam/restore' } },
    { name: 'get-status', command: { type: 'memecam/get-status' } },
  ])('accepts a $name command', ({ command }) => {
    expect(parseTabCommand(command)).toEqual(command);
  });

  it.each([
    { name: 'a slot outside the range', raw: { type: 'memecam/show-slot', slot: 10 } },
    { name: 'a show without a meme', raw: { type: 'memecam/show' } },
    { name: 'a message from another feature', raw: { type: 'memecam/status', status } },
    { name: 'a non-object', raw: 'memecam/restore' },
  ])('rejects $name', ({ raw }) => {
    expect(parseTabCommand(raw)).toBeNull();
  });
});

describe('parseStatusBroadcast', () => {
  it('accepts a well-formed broadcast', () => {
    expect(parseStatusBroadcast({ type: 'memecam/status', status })).toEqual({
      type: 'memecam/status',
      status,
    });
  });

  it('rejects a broadcast with a malformed status', () => {
    expect(
      parseStatusBroadcast({ type: 'memecam/status', status: { supported: true } }),
    ).toBeNull();
  });
});

describe('parseMediaRequest', () => {
  it('accepts a request with an id', () => {
    expect(parseMediaRequest({ type: 'memecam/get-media', id: 'a' })).toEqual({
      type: 'memecam/get-media',
      id: 'a',
    });
  });

  it('rejects a request without an id', () => {
    expect(parseMediaRequest({ type: 'memecam/get-media', id: '' })).toBeNull();
  });
});

describe('parseMediaReply', () => {
  it('accepts a reply carrying a data URL', () => {
    expect(parseMediaReply({ dataUrl: 'data:image/webp;base64,AAAA' })).toEqual({
      dataUrl: 'data:image/webp;base64,AAAA',
    });
  });

  it('treats anything else as a missing image', () => {
    expect(parseMediaReply(undefined)).toBeNull();
  });
});
