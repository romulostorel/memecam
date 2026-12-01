import type { CallTabReply } from './call-tabs';

/** What the interface says is being transmitted, across every open call tab. */
export type Transmission =
  | { readonly kind: 'disabled' }
  | { readonly kind: 'no-call' }
  /** A call tab is open but predates the extension, so it has no content script. */
  | { readonly kind: 'reload-needed' }
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'camera-off' }
  | { readonly kind: 'camera' }
  | { readonly kind: 'meme'; readonly memeId: string };

/**
 * With several call tabs open, the most "live" one wins: a meme on air beats a
 * camera, a camera beats a tab that is merely open.
 */
export function summarise(enabled: boolean, tabs: readonly CallTabReply[]): Transmission {
  if (!enabled) return { kind: 'disabled' };
  if (tabs.length === 0) return { kind: 'no-call' };

  const reachable = tabs.filter((tab) => tab.reachable);
  if (reachable.length === 0) return { kind: 'reload-needed' };

  const statuses = reachable.flatMap((tab) => (tab.status === null ? [] : [tab.status]));
  const onAir = statuses.find((status) => status.showing !== null);
  if (onAir?.showing != null) return { kind: 'meme', memeId: onAir.showing };
  if (statuses.some((status) => status.liveTracks > 0)) return { kind: 'camera' };
  if (statuses.length > 0 && statuses.every((status) => !status.supported)) {
    return { kind: 'unsupported' };
  }
  return { kind: 'camera-off' };
}

/** Whether a meme can be put on air right now. */
export function canShow(transmission: Transmission): boolean {
  return transmission.kind === 'camera' || transmission.kind === 'meme';
}
