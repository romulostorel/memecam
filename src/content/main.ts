/**
 * Entry point of the ISOLATED world content script: the bridge between the
 * extension (storage, popup, keyboard commands) and the page script that owns
 * the video pipeline. It holds no media itself.
 */
import { planPreload, selectPreloadIds, memeInSlot, type Usage } from '../domain/library';
import { autoRestoreMs } from '../domain/settings';
import { EMPTY_STATE, type PersistedState } from '../domain/state';
import { parseToExtension, toPage, type PageStatus, type ToPage } from '../protocol/bridge';
import { decodeDataUrl } from '../protocol/data-url';
import {
  parseMediaReply,
  parseTabCommand,
  type MediaRequest,
  type StatusBroadcast,
  type TabCommand,
} from '../protocol/runtime';
import { onStateChange, readState, readUsage, recordUse } from '../storage/state-store';

/**
 * Decoded images kept ready in the tab. A 1280×720 image is about 3.7 MB
 * decoded, so this caps the cost near 45 MB while covering all nine shortcut
 * slots plus a few favourites. Anything else is decoded when first shown.
 */
const PRELOAD_LIMIT = 12;

let state: PersistedState = EMPTY_STATE;
let usage: Usage = {};
let status: PageStatus | null = null;
/** The meme last asked for, kept decoded until the page confirms it went off screen. */
let requested: string | null = null;
/** Images sent (or being sent) to the page, by meme id. */
const sent = new Map<string, Promise<boolean>>();

function post(message: ToPage, transfer: Transferable[] = []): void {
  window.postMessage(toPage(message), window.location.origin, transfer);
}

/**
 * After the extension is reloaded or updated this script keeps running but
 * every extension API throws. The page then simply stops receiving commands
 * until the tab is reloaded; nothing here may throw into the page.
 */
async function quietly<T>(call: () => Promise<T>): Promise<T | null> {
  try {
    return await call();
  } catch {
    return null;
  }
}

async function sendImage(id: string): Promise<boolean> {
  const request: MediaRequest = { type: 'memecam/get-media', id };
  const reply = parseMediaReply(
    await quietly(() => chrome.runtime.sendMessage<MediaRequest, unknown>(request)),
  );
  const decoded = reply === null ? null : decodeDataUrl(reply.dataUrl);
  if (decoded === null) return false;
  post({ type: 'load', id, bytes: decoded.bytes.buffer, mimeType: decoded.mimeType }, [
    decoded.bytes.buffer,
  ]);
  return true;
}

function ensureSent(id: string): Promise<boolean> {
  const existing = sent.get(id);
  if (existing !== undefined) return existing;
  const sending = sendImage(id).then((ok) => {
    if (!ok && sent.get(id) === sending) sent.delete(id);
    return ok;
  });
  sent.set(id, sending);
  return sending;
}

/** Brings the page's decoded images in line with the library, without waiting for a key press. */
function syncImages(): void {
  const known = new Set(state.memes.map((meme) => meme.id));
  // Decoding only starts once a camera is actually live, so a Meet tab sitting
  // on its landing page costs nothing.
  const live = state.settings.enabled && status?.supported === true && status.liveTracks > 0;
  const desired = live
    ? selectPreloadIds(state.memes, usage, PRELOAD_LIMIT)
    : [...sent.keys()].filter((id) => known.has(id));
  const keep = [status?.showing, requested].find((id) => typeof id === 'string' && known.has(id));
  const plan = planPreload(desired, new Set(sent.keys()), keep ?? null);
  for (const id of plan.load) void ensureSent(id);
  if (plan.evict.length > 0) {
    for (const id of plan.evict) sent.delete(id);
    post({ type: 'evict', ids: plan.evict });
  }
}

function applyState(next: PersistedState): void {
  state = next;
  post({ type: 'config', enabled: state.settings.enabled });
  syncImages();
}

async function show(memeId: string): Promise<void> {
  if (!state.settings.enabled || !state.memes.some((meme) => meme.id === memeId)) return;
  // Every call tab gets the request. Without a live camera the page script
  // would ignore it (TD-014), and the image sent for it would stay in a tab
  // that is not in a call, readable by the page (TD-022).
  if (status === null || status.liveTracks === 0) return;
  requested = memeId;
  if (!(await ensureSent(memeId))) return;
  post({ type: 'show', id: memeId, durationMs: autoRestoreMs(state.settings) });
  usage = (await quietly(() => recordUse(memeId))) ?? usage;
}

async function run(command: TabCommand): Promise<void> {
  switch (command.type) {
    case 'memecam/show':
      await show(command.memeId);
      break;
    case 'memecam/show-slot': {
      const meme = memeInSlot(state.memes, command.slot);
      if (meme !== undefined) await show(meme.id);
      break;
    }
    case 'memecam/restore':
      requested = null;
      post({ type: 'restore' });
      break;
    case 'memecam/get-status':
      break;
  }
}

window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const message = parseToExtension(event.data);
  if (message === null) return;
  if (message.type === 'ready') {
    post({ type: 'config', enabled: state.settings.enabled });
    return;
  }
  if (status?.showing != null && message.status.showing === null) requested = null;
  status = message.status;
  syncImages();
  const broadcast: StatusBroadcast = { type: 'memecam/status', status };
  void quietly(() => chrome.runtime.sendMessage(broadcast));
});

chrome.runtime.onMessage.addListener((raw: unknown, sender, sendResponse) => {
  const command = parseTabCommand(raw);
  if (command === null || sender.id !== chrome.runtime.id) return false;
  void run(command).then(() => {
    sendResponse(status);
  });
  return true;
});

onStateChange(applyState);

void Promise.all([readState(), readUsage()]).then(([initialState, initialUsage]) => {
  usage = initialUsage;
  applyState(initialState);
});
