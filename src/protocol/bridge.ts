/**
 * Messages between the two content scripts of a call tab.
 *
 * The page script (MAIN world) owns the video pipeline but has no extension
 * APIs; the content script (ISOLATED world) has the extension APIs but cannot
 * touch the page's getUserMedia. They share only `window.postMessage`.
 *
 * Trust: the page itself can read and forge these messages, and so can the
 * content scripts of other extensions running on it. Reading them gives it the
 * images sent to the page script, memes never put on air included (TD-022);
 * the rest it already controls, as it owns the stream it asked for. The
 * content script must treat everything it receives here as untrusted input.
 */

export interface PageStatus {
  /** The browser has the APIs needed to replace video. */
  readonly supported: boolean;
  /** As last told by the extension; `false` until the first `config` arrives. */
  readonly enabled: boolean;
  /** Camera tracks currently routed through MemeCam. Zero means the camera is off. */
  readonly liveTracks: number;
  /** Id of the meme being transmitted, or `null` while the camera is shown. */
  readonly showing: string | null;
  /**
   * The page sends a processed version of the camera (a background effect,
   * for instance) and memes are inserted after that processing.
   */
  readonly downstream: boolean;
  /**
   * The page's own preview is pointed at the track being sent, so it shows the
   * meme too. Only ever true while a meme is on air and `downstream` is true;
   * when it is false then, the preview keeps showing the camera.
   */
  readonly previewSwitched: boolean;
  /** Milliseconds between the last show request and its first replaced frame. */
  readonly lastSwitchMs: number | null;
}

export type ToPage =
  | { readonly type: 'config'; readonly enabled: boolean }
  | {
      readonly type: 'load';
      readonly id: string;
      readonly bytes: ArrayBuffer;
      readonly mimeType: string;
    }
  | { readonly type: 'evict'; readonly ids: readonly string[] }
  | { readonly type: 'show'; readonly id: string; readonly durationMs: number | null }
  | { readonly type: 'restore' };

export type ToExtension =
  { readonly type: 'ready' } | { readonly type: 'status'; readonly status: PageStatus };

const TO_PAGE = 'memecam:to-page';
const TO_EXTENSION = 'memecam:to-extension';

interface Envelope<Channel extends string, Message> {
  readonly channel: Channel;
  readonly message: Message;
}

export function toPage(message: ToPage): Envelope<typeof TO_PAGE, ToPage> {
  return { channel: TO_PAGE, message };
}

export function toExtension(message: ToExtension): Envelope<typeof TO_EXTENSION, ToExtension> {
  return { channel: TO_EXTENSION, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function unwrap(data: unknown, channel: string): Record<string, unknown> | null {
  if (!isRecord(data) || data.channel !== channel || !isRecord(data.message)) return null;
  return data.message;
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function isDuration(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0);
}

export function parseToPage(data: unknown): ToPage | null {
  const message = unwrap(data, TO_PAGE);
  if (message === null) return null;
  switch (message.type) {
    case 'config':
      return typeof message.enabled === 'boolean'
        ? { type: 'config', enabled: message.enabled }
        : null;
    case 'load':
      return isId(message.id) &&
        message.bytes instanceof ArrayBuffer &&
        typeof message.mimeType === 'string'
        ? { type: 'load', id: message.id, bytes: message.bytes, mimeType: message.mimeType }
        : null;
    case 'evict':
      return Array.isArray(message.ids) && message.ids.every(isId)
        ? { type: 'evict', ids: message.ids }
        : null;
    case 'show':
      return isId(message.id) && isDuration(message.durationMs)
        ? { type: 'show', id: message.id, durationMs: message.durationMs }
        : null;
    case 'restore':
      return { type: 'restore' };
    default:
      return null;
  }
}

export function parsePageStatus(raw: unknown): PageStatus | null {
  if (!isRecord(raw)) return null;
  const { supported, enabled, liveTracks, showing, downstream, previewSwitched } = raw;
  const { lastSwitchMs } = raw;
  if (typeof supported !== 'boolean' || typeof enabled !== 'boolean') return null;
  if (typeof downstream !== 'boolean' || typeof previewSwitched !== 'boolean') return null;
  if (typeof liveTracks !== 'number' || !Number.isInteger(liveTracks) || liveTracks < 0) {
    return null;
  }
  if (showing !== null && !isId(showing)) return null;
  if (lastSwitchMs !== null && (typeof lastSwitchMs !== 'number' || !(lastSwitchMs >= 0))) {
    return null;
  }
  return { supported, enabled, liveTracks, showing, downstream, previewSwitched, lastSwitchMs };
}

export function parseToExtension(data: unknown): ToExtension | null {
  const message = unwrap(data, TO_EXTENSION);
  if (message === null) return null;
  switch (message.type) {
    case 'ready':
      return { type: 'ready' };
    case 'status': {
      const status = parsePageStatus(message.status);
      return status === null ? null : { type: 'status', status };
    }
    default:
      return null;
  }
}
