import { describe, expect, it } from 'vitest';
import type { Transmission } from '../app/overview';
import type { Meme } from '../domain/library';
import { describeSlot, describeSlots, describeTransmission } from './presenters';

const pikachu: Meme = {
  id: 'a',
  name: 'Surprised Pikachu',
  slot: 1,
  createdAt: 0,
  width: 640,
  height: 480,
};

describe('describeTransmission', () => {
  it.each<{ kind: Exclude<Transmission['kind'], 'meme'>; tone: string; title: string }>([
    { kind: 'disabled', tone: 'idle', title: 'statusDisabled' },
    { kind: 'no-call', tone: 'idle', title: 'statusNoCall' },
    { kind: 'reload-needed', tone: 'attention', title: 'statusReload' },
    { kind: 'unsupported', tone: 'attention', title: 'statusUnsupported' },
    { kind: 'camera-off', tone: 'idle', title: 'statusCameraOff' },
    { kind: 'camera', tone: 'camera', title: 'statusCamera' },
  ])('describes $kind with the $tone tone', ({ kind, tone, title }) => {
    expect(describeTransmission({ kind }, [pikachu], 'Meme')).toMatchObject({ tone, title });
  });

  it('names the meme on air', () => {
    const view = describeTransmission({ kind: 'meme', memeId: 'a' }, [pikachu], 'Meme');

    expect(view).toMatchObject({
      tone: 'on-air',
      title: 'statusMeme',
      titleValues: ['Surprised Pikachu'],
    });
  });

  it('falls back to a generic name for a meme that is no longer in the library', () => {
    const view = describeTransmission({ kind: 'meme', memeId: 'gone' }, [pikachu], 'Meme');

    expect(view.titleValues).toEqual(['Meme']);
  });
});

describe('describeSlot', () => {
  it('carries the key bound to the slot', () => {
    expect(describeSlot(2, new Map([['meme-slot-2', '⌥⇧2']]))).toEqual({ slot: 2, key: '⌥⇧2' });
  });

  it('has no key when the user has not set one', () => {
    expect(describeSlot(7, new Map())).toEqual({ slot: 7, key: null });
  });
});

describe('describeSlots', () => {
  it('lists every slot in order', () => {
    expect(describeSlots(new Map()).map((view) => view.slot)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
