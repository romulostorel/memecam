import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './settings';
import { EMPTY_STATE, parseState, parseUsage } from './state';

const validMeme = { id: 'a', name: 'A', slot: 1, createdAt: 10, width: 640, height: 480 };

describe('parseState', () => {
  it.each([
    { name: 'undefined', raw: undefined },
    { name: 'null', raw: null },
    { name: 'a string', raw: 'memes' },
    { name: 'an array', raw: [] },
  ])('falls back to the empty state for $name', ({ raw }) => {
    expect(parseState(raw)).toEqual(EMPTY_STATE);
  });

  it('keeps a well-formed state as it is', () => {
    const state = {
      version: 1,
      settings: { enabled: false, autoRestoreSeconds: null },
      memes: [validMeme],
    };

    expect(parseState(state)).toEqual(state);
  });

  it('replaces an unknown duration with the default', () => {
    const state = parseState({ settings: { enabled: true, autoRestoreSeconds: 7 }, memes: [] });

    expect(state.settings.autoRestoreSeconds).toBe(DEFAULT_SETTINGS.autoRestoreSeconds);
  });

  it.each([
    { name: 'no id', entry: { ...validMeme, id: '' } },
    { name: 'a slot outside the range', entry: { ...validMeme, slot: 12 } },
    { name: 'a zero width', entry: { ...validMeme, width: 0 } },
    { name: 'a name that is not text', entry: { ...validMeme, name: 42 } },
    { name: 'a non-object', entry: 'meme' },
  ])('drops a meme with $name and keeps the valid ones', ({ entry }) => {
    const state = parseState({ memes: [entry, { ...validMeme, id: 'ok', slot: 2 }] });

    expect(state.memes.map((meme) => meme.id)).toEqual(['ok']);
  });

  it('drops a second meme with the same id', () => {
    const state = parseState({ memes: [validMeme, { ...validMeme, name: 'Copy', slot: 2 }] });

    expect(state.memes.map((meme) => meme.name)).toEqual(['A']);
  });

  it('clears the slot of a second meme claiming the same slot', () => {
    const state = parseState({ memes: [validMeme, { ...validMeme, id: 'b' }] });

    expect(state.memes.map((meme) => meme.slot)).toEqual([1, null]);
  });
});

describe('parseUsage', () => {
  it('keeps positive whole counts and drops everything else', () => {
    expect(parseUsage({ a: 3, b: -1, c: 'many', d: 1.5, e: 0 })).toEqual({ a: 3 });
  });

  it('falls back to no usage for a non-object', () => {
    expect(parseUsage('often')).toEqual({});
  });
});
