/**
 * Shortcut slots. Chrome only lets an extension declare keyboard commands
 * statically in its manifest, so the manifest declares one command per slot
 * and the user decides which meme sits in which slot.
 */
export const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export type Slot = (typeof SLOTS)[number];

export const MAX_NAME_LENGTH = 60;

export interface Meme {
  readonly id: string;
  readonly name: string;
  readonly slot: Slot | null;
  /** Epoch milliseconds. */
  readonly createdAt: number;
  /** Pixel size of the stored image, after normalisation at import. */
  readonly width: number;
  readonly height: number;
}

export type Library = readonly Meme[];

/** How many times each meme has been shown, by id. */
export type Usage = Readonly<Record<string, number>>;

export function isSlot(value: unknown): value is Slot {
  return SLOTS.some((slot) => slot === value);
}

export function memeInSlot(library: Library, slot: Slot): Meme | undefined {
  return library.find((meme) => meme.slot === slot);
}

export function firstFreeSlot(library: Library): Slot | null {
  return SLOTS.find((slot) => memeInSlot(library, slot) === undefined) ?? null;
}

export function normaliseName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
}

/** A readable default name from an uploaded file: no extension, separators as spaces. */
export function nameFromFileName(fileName: string, fallback: string): string {
  const withoutExtension = fileName.replace(/\.[^./\\]+$/, '');
  return normaliseName(withoutExtension.replace(/[_-]+/g, ' ')) || fallback;
}

/** A new meme takes the first free shortcut slot, so it is reachable from the keyboard at once. */
export function addMeme(library: Library, meme: Omit<Meme, 'slot'>): Library {
  return [...library, { ...meme, slot: firstFreeSlot(library) }];
}

/**
 * The examples that come with the extension join without a slot, so the
 * user's own first uploads still get the slots that have default keys.
 */
export function addExamples(library: Library, examples: readonly Omit<Meme, 'slot'>[]): Library {
  return [...library, ...examples.map((example) => ({ ...example, slot: null }))];
}

/** A blank name is not a rename: the library comes back unchanged. */
export function renameMeme(library: Library, id: string, rawName: string): Library {
  const name = normaliseName(rawName);
  if (name === '') return library;
  return library.map((meme) => (meme.id === id ? { ...meme, name } : meme));
}

export function removeMeme(library: Library, id: string): Library {
  return library.filter((meme) => meme.id !== id);
}

/** A slot holds one meme: assigning an occupied slot takes it from its previous owner. */
export function assignSlot(library: Library, id: string, slot: Slot | null): Library {
  return library.map((meme) => {
    if (meme.id === id) return { ...meme, slot };
    if (slot !== null && meme.slot === slot) return { ...meme, slot: null };
    return meme;
  });
}

export function bumpUsage(usage: Usage, id: string): Usage {
  return { ...usage, [id]: (usage[id] ?? 0) + 1 };
}

/**
 * Which images to keep decoded in the call tab. Memes on a shortcut come
 * first (a key press must never wait for a decode), then the most used, then
 * the newest, up to `limit`.
 */
export function selectPreloadIds(library: Library, usage: Usage, limit: number): string[] {
  const rank = (meme: Meme): number => (meme.slot === null ? SLOTS.length + 1 : meme.slot);
  return [...library]
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (usage[b.id] ?? 0) - (usage[a.id] ?? 0) ||
        b.createdAt - a.createdAt ||
        a.id.localeCompare(b.id),
    )
    .slice(0, Math.max(0, limit))
    .map((meme) => meme.id);
}

export interface PreloadPlan {
  readonly load: readonly string[];
  readonly evict: readonly string[];
}

/** The difference between what should be decoded and what already is. */
export function planPreload(
  desired: readonly string[],
  loaded: ReadonlySet<string>,
  keep: string | null,
): PreloadPlan {
  const wanted = new Set(desired);
  return {
    load: desired.filter((id) => !loaded.has(id)),
    evict: [...loaded].filter((id) => !wanted.has(id) && id !== keep),
  };
}
