/**
 * Settings, the meme list and usage counts, in `chrome.storage.local`.
 *
 * Two keys with one writer each, so no context overwrites another's work:
 * the extension pages write the state, call tabs write the usage counts.
 * Image bytes live in IndexedDB (see `media-store.ts`).
 */
import { bumpUsage, type Usage } from '../domain/library';
import { parseState, parseUsage, type PersistedState } from '../domain/state';

const STATE_KEY = 'memecam.state';
const USAGE_KEY = 'memecam.usage';

export async function readState(): Promise<PersistedState> {
  const stored = await chrome.storage.local.get(STATE_KEY);
  return parseState(stored[STATE_KEY]);
}

/**
 * Reads, changes and writes the state while holding a lock shared by every
 * extension page and the service worker. Without it two updates in flight
 * both read the same list and the second write drops the first one's change:
 * images chosen while others were still being added vanished that way.
 */
export function updateState(
  change: (state: PersistedState) => PersistedState,
): Promise<PersistedState> {
  return navigator.locks.request(STATE_KEY, async () => {
    const next = change(await readState());
    await chrome.storage.local.set({ [STATE_KEY]: next });
    return next;
  });
}

/** Calls `listener` with every new state, from any context. Returns the unsubscribe function. */
export function onStateChange(listener: (state: PersistedState) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
    const change = changes[STATE_KEY];
    if (area === 'local' && change !== undefined) listener(parseState(change.newValue));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => {
    chrome.storage.onChanged.removeListener(handler);
  };
}

export async function readUsage(): Promise<Usage> {
  const stored = await chrome.storage.local.get(USAGE_KEY);
  return parseUsage(stored[USAGE_KEY]);
}

export async function recordUse(id: string): Promise<Usage> {
  const next = bumpUsage(await readUsage(), id);
  await chrome.storage.local.set({ [USAGE_KEY]: next });
  return next;
}
