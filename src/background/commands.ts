import { isSlot } from '../domain/library';
import type { TabCommand } from '../protocol/runtime';

/**
 * Maps a keyboard command declared in the manifest to what a call tab should
 * do. Command names are `restore-camera` and `meme-slot-1` … `meme-slot-9`.
 */
export function commandToTabCommand(name: string): TabCommand | null {
  if (name === 'restore-camera') return { type: 'memecam/restore' };
  const match = /^meme-slot-(\d)$/.exec(name);
  const slot = match === null ? null : Number(match[1]);
  return isSlot(slot) ? { type: 'memecam/show-slot', slot } : null;
}
