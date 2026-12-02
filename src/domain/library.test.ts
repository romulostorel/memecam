import { describe, expect, it } from 'vitest';
import {
  addExamples,
  addMeme,
  assignSlot,
  bumpUsage,
  firstFreeSlot,
  memeInSlot,
  nameFromFileName,
  normaliseName,
  planPreload,
  removeMeme,
  renameMeme,
  selectPreloadIds,
  SLOTS,
  type Library,
  type Meme,
  type Slot,
} from './library';

const meme = (id: string, slot: Slot | null = null, createdAt = 0): Meme => ({
  id,
  name: id,
  slot,
  createdAt,
  width: 100,
  height: 100,
});

describe('addMeme', () => {
  it('gives the first free slot to a new meme', () => {
    const library = addMeme([meme('a', 1), meme('b', 3)], { ...meme('c'), name: 'New' });

    expect(library.at(-1)).toMatchObject({ id: 'c', slot: 2 });
  });

  it('leaves the meme without a slot when every slot is taken', () => {
    const full: Library = SLOTS.map((slot) => meme(`m${String(slot)}`, slot));

    expect(addMeme(full, meme('extra')).at(-1)).toMatchObject({ id: 'extra', slot: null });
  });
});

describe('addExamples', () => {
  it('adds the examples after the existing memes, without a slot', () => {
    const library = addExamples([meme('mine', 4)], [meme('llama'), meme('thinker')]);

    expect(library.map(({ id, slot }) => ({ id, slot }))).toEqual([
      { id: 'mine', slot: 4 },
      { id: 'llama', slot: null },
      { id: 'thinker', slot: null },
    ]);
  });

  it('leaves slot 1 for the first meme the user adds', () => {
    const withExamples = addExamples([], [meme('llama'), meme('thinker'), meme('scream')]);

    expect(addMeme(withExamples, meme('mine')).at(-1)).toMatchObject({ id: 'mine', slot: 1 });
  });
});

describe('firstFreeSlot', () => {
  it('returns null when every slot is taken', () => {
    expect(firstFreeSlot(SLOTS.map((slot) => meme(`m${String(slot)}`, slot)))).toBeNull();
  });
});

describe('renameMeme', () => {
  it('renames only the targeted meme', () => {
    const library = renameMeme([meme('a'), meme('b')], 'b', '  Surprised   Pikachu ');

    expect(library.map((m) => m.name)).toEqual(['a', 'Surprised Pikachu']);
  });

  it('ignores a blank name', () => {
    const library = [meme('a')];

    expect(renameMeme(library, 'a', '   ')).toBe(library);
  });
});

describe('normaliseName', () => {
  it('cuts a long name at the maximum length', () => {
    expect(normaliseName('x'.repeat(200))).toHaveLength(60);
  });
});

describe('nameFromFileName', () => {
  it.each([
    { fileName: 'surprised_pikachu.png', expected: 'surprised pikachu' },
    { fileName: 'this-is-fine.final.jpeg', expected: 'this is fine.final' },
    { fileName: 'no extension', expected: 'no extension' },
    { fileName: '.png', expected: 'Meme' },
  ])('turns "$fileName" into "$expected"', ({ fileName, expected }) => {
    expect(nameFromFileName(fileName, 'Meme')).toBe(expected);
  });
});

describe('removeMeme', () => {
  it('removes the meme and keeps the others', () => {
    expect(removeMeme([meme('a'), meme('b')], 'a').map((m) => m.id)).toEqual(['b']);
  });
});

describe('assignSlot', () => {
  it('moves a meme to a free slot', () => {
    expect(memeInSlot(assignSlot([meme('a', 1)], 'a', 4), 4)).toMatchObject({ id: 'a' });
  });

  it('takes an occupied slot from its previous owner', () => {
    const library = assignSlot([meme('a', 1), meme('b', 2)], 'b', 1);

    expect(library.map((m) => m.slot)).toEqual([null, 1]);
  });

  it('clears the slot of a meme', () => {
    expect(assignSlot([meme('a', 1)], 'a', null).map((m) => m.slot)).toEqual([null]);
  });
});

describe('bumpUsage', () => {
  it('starts counting at one', () => {
    expect(bumpUsage({}, 'a')).toEqual({ a: 1 });
  });

  it('increments an existing count without touching the others', () => {
    expect(bumpUsage({ a: 2, b: 7 }, 'a')).toEqual({ a: 3, b: 7 });
  });
});

describe('selectPreloadIds', () => {
  it('puts memes on a shortcut first, in slot order', () => {
    const library = [meme('free'), meme('second', 2), meme('first', 1)];

    expect(selectPreloadIds(library, { free: 99 }, 3)).toEqual(['first', 'second', 'free']);
  });

  it('ranks memes without a shortcut by how often they were shown', () => {
    const library = [meme('rare'), meme('often'), meme('never')];

    expect(selectPreloadIds(library, { rare: 1, often: 8 }, 3)).toEqual(['often', 'rare', 'never']);
  });

  it('prefers the newest meme among equally used ones', () => {
    const library = [meme('old', null, 100), meme('new', null, 200)];

    expect(selectPreloadIds(library, {}, 2)).toEqual(['new', 'old']);
  });

  it('stops at the limit', () => {
    const library = [meme('a', 1), meme('b', 2), meme('c', 3)];

    expect(selectPreloadIds(library, {}, 2)).toEqual(['a', 'b']);
  });
});

describe('planPreload', () => {
  it('loads what is missing and evicts what is no longer wanted', () => {
    const plan = planPreload(['a', 'b'], new Set(['b', 'c']), null);

    expect(plan).toEqual({ load: ['a'], evict: ['c'] });
  });

  it('never evicts the meme that is currently on screen', () => {
    const plan = planPreload(['a'], new Set(['a', 'live']), 'live');

    expect(plan).toEqual({ load: [], evict: [] });
  });
});
