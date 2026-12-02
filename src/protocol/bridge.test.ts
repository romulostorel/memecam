import { describe, expect, it } from 'vitest';
import {
  parseToExtension,
  parseToPage,
  toExtension,
  toPage,
  type PageStatus,
  type ToPage,
} from './bridge';

const status: PageStatus = {
  supported: true,
  enabled: true,
  liveTracks: 1,
  showing: 'a',
  downstream: false,
  previewSwitched: false,
  lastSwitchMs: 12.5,
};

describe('parseToPage', () => {
  it.each<{ name: string; message: ToPage }>([
    { name: 'config', message: { type: 'config', enabled: true } },
    {
      name: 'load',
      message: { type: 'load', id: 'a', bytes: new ArrayBuffer(4), mimeType: 'image/webp' },
    },
    { name: 'evict', message: { type: 'evict', ids: ['a', 'b'] } },
    { name: 'show with a duration', message: { type: 'show', id: 'a', durationMs: 3000 } },
    { name: 'show without a duration', message: { type: 'show', id: 'a', durationMs: null } },
    { name: 'restore', message: { type: 'restore' } },
  ])('round-trips a $name message', ({ message }) => {
    expect(parseToPage(toPage(message))).toEqual(message);
  });

  it.each([
    { name: 'a message on the other channel', data: toExtension({ type: 'ready' }) },
    { name: 'a foreign message', data: { source: 'react-devtools', payload: {} } },
    { name: 'a string', data: 'memecam:to-page' },
    { name: 'null', data: null },
    { name: 'an unknown type', data: { channel: 'memecam:to-page', message: { type: 'explode' } } },
    {
      name: 'a show without an id',
      data: { channel: 'memecam:to-page', message: { type: 'show', id: '', durationMs: null } },
    },
    {
      name: 'a show with a negative duration',
      data: { channel: 'memecam:to-page', message: { type: 'show', id: 'a', durationMs: -5 } },
    },
    {
      name: 'a load whose bytes are not a buffer',
      data: {
        channel: 'memecam:to-page',
        message: { type: 'load', id: 'a', bytes: 'AAAA', mimeType: 'image/png' },
      },
    },
    {
      name: 'a config without a boolean',
      data: { channel: 'memecam:to-page', message: { type: 'config', enabled: 'yes' } },
    },
  ])('rejects $name', ({ data }) => {
    expect(parseToPage(data)).toBeNull();
  });
});

describe('parseToExtension', () => {
  it('round-trips a ready message', () => {
    expect(parseToExtension(toExtension({ type: 'ready' }))).toEqual({ type: 'ready' });
  });

  it('round-trips a status message', () => {
    expect(parseToExtension(toExtension({ type: 'status', status }))).toEqual({
      type: 'status',
      status,
    });
  });

  it.each([
    { name: 'a negative track count', patch: { liveTracks: -1 } },
    { name: 'a fractional track count', patch: { liveTracks: 0.5 } },
    { name: 'a non-boolean support flag', patch: { supported: 'yes' } },
    { name: 'an empty meme id', patch: { showing: '' } },
    { name: 'a non-boolean downstream flag', patch: { downstream: 1 } },
    { name: 'a missing preview flag', patch: { previewSwitched: undefined } },
    { name: 'a negative latency', patch: { lastSwitchMs: -1 } },
  ])('rejects a status with $name', ({ patch }) => {
    const data = {
      channel: 'memecam:to-extension',
      message: { type: 'status', status: { ...status, ...patch } },
    };

    expect(parseToExtension(data)).toBeNull();
  });

  it('rejects a message meant for the page', () => {
    expect(parseToExtension(toPage({ type: 'restore' }))).toBeNull();
  });
});
