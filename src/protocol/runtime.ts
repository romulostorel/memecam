/**
 * Messages that cross extension contexts through `chrome.runtime` and
 * `chrome.tabs`. These are JSON-serialised by Chrome, which is why image
 * bytes travel as a data URL.
 */
import { isSlot, type Slot } from '../domain/library';
import { parsePageStatus, type PageStatus } from './bridge';

/** Sent to the content script of a call tab. Every command is answered with a `TabReply`. */
export type TabCommand =
  | { readonly type: 'memecam/show'; readonly memeId: string }
  | { readonly type: 'memecam/show-slot'; readonly slot: Slot }
  | { readonly type: 'memecam/restore' }
  | { readonly type: 'memecam/get-status' };

/** The tab's latest known status; `null` until its page script has reported once. */
export type TabReply = PageStatus | null;

/** Broadcast by a call tab whenever its status changes. */
export interface StatusBroadcast {
  readonly type: 'memecam/status';
  readonly status: PageStatus;
}

/** Sent by a call tab to the service worker, the only context that can read the media store. */
export interface MediaRequest {
  readonly type: 'memecam/get-media';
  readonly id: string;
}

export type MediaReply = { readonly dataUrl: string } | null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseTabCommand(raw: unknown): TabCommand | null {
  if (!isRecord(raw)) return null;
  switch (raw.type) {
    case 'memecam/show':
      return typeof raw.memeId === 'string' && raw.memeId !== ''
        ? { type: 'memecam/show', memeId: raw.memeId }
        : null;
    case 'memecam/show-slot':
      return isSlot(raw.slot) ? { type: 'memecam/show-slot', slot: raw.slot } : null;
    case 'memecam/restore':
      return { type: 'memecam/restore' };
    case 'memecam/get-status':
      return { type: 'memecam/get-status' };
    default:
      return null;
  }
}

export function parseTabReply(raw: unknown): TabReply {
  return parsePageStatus(raw);
}

export function parseStatusBroadcast(raw: unknown): StatusBroadcast | null {
  if (!isRecord(raw) || raw.type !== 'memecam/status') return null;
  const status = parsePageStatus(raw.status);
  return status === null ? null : { type: 'memecam/status', status };
}

export function parseMediaRequest(raw: unknown): MediaRequest | null {
  if (!isRecord(raw) || raw.type !== 'memecam/get-media') return null;
  return typeof raw.id === 'string' && raw.id !== ''
    ? { type: 'memecam/get-media', id: raw.id }
    : null;
}

export function parseMediaReply(raw: unknown): MediaReply {
  return isRecord(raw) && typeof raw.dataUrl === 'string' ? { dataUrl: raw.dataUrl } : null;
}
