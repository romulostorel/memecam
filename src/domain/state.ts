import { isSlot, MAX_NAME_LENGTH, type Library, type Meme, type Usage } from './library';
import { DEFAULT_SETTINGS, isAutoRestoreSeconds, type Settings } from './settings';

/**
 * Bump when the persisted shape changes, and add the step that upgrades the
 * previous shape to `parseState`. Steps are append-only: a released step is
 * never edited, because some browser out there still holds that shape.
 */
export const STATE_VERSION = 1;

export interface PersistedState {
  readonly version: typeof STATE_VERSION;
  readonly settings: Settings;
  readonly memes: Library;
}

export const EMPTY_STATE: PersistedState = {
  version: STATE_VERSION,
  settings: DEFAULT_SETTINGS,
  memes: [],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function parseSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return DEFAULT_SETTINGS;
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULT_SETTINGS.enabled,
    autoRestoreSeconds: isAutoRestoreSeconds(raw.autoRestoreSeconds)
      ? raw.autoRestoreSeconds
      : DEFAULT_SETTINGS.autoRestoreSeconds,
  };
}

function parseMeme(raw: unknown): Meme | null {
  if (!isRecord(raw)) return null;
  const { id, name, slot, createdAt, width, height } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof name !== 'string' || name === '' || name.length > MAX_NAME_LENGTH) return null;
  if (slot !== null && !isSlot(slot)) return null;
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null;
  if (!isPositiveInteger(width) || !isPositiveInteger(height)) return null;
  return { id, name, slot, createdAt, width, height };
}

/**
 * Storage is outside the type system: another version of the extension, a
 * sync conflict or a hand edit can leave anything there. Unreadable entries
 * are dropped one by one rather than discarding the whole library.
 */
export function parseState(raw: unknown): PersistedState {
  if (!isRecord(raw)) return EMPTY_STATE;
  const seenIds = new Set<string>();
  const seenSlots = new Set<number>();
  const memes: Meme[] = [];
  for (const entry of Array.isArray(raw.memes) ? raw.memes : []) {
    const meme = parseMeme(entry);
    if (meme === null || seenIds.has(meme.id)) continue;
    seenIds.add(meme.id);
    // Two memes on one slot cannot both answer the shortcut: the first keeps it.
    const slot = meme.slot !== null && seenSlots.has(meme.slot) ? null : meme.slot;
    if (slot !== null) seenSlots.add(slot);
    memes.push({ ...meme, slot });
  }
  return { version: STATE_VERSION, settings: parseSettings(raw.settings), memes };
}

export function parseUsage(raw: unknown): Usage {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, number] => isPositiveInteger(entry[1])),
  );
}
