/**
 * The keyboard commands declared in the manifest: `restore-camera` and one
 * `meme-slot-N` per shortcut slot. A unit test keeps the manifest in step.
 */
import { isSlot, type Slot } from '../domain/library';
import type { TabCommand } from './runtime';

export const RESTORE_COMMAND = 'restore-camera';

export function slotCommand(slot: Slot): string {
  return `meme-slot-${String(slot)}`;
}

/** What a call tab should do when Chrome reports that a command's key was pressed. */
export function commandToTabCommand(name: string): TabCommand | null {
  if (name === RESTORE_COMMAND) return { type: 'memecam/restore' };
  const match = /^meme-slot-(\d)$/.exec(name);
  const slot = match === null ? null : Number(match[1]);
  return isSlot(slot) ? { type: 'memecam/show-slot', slot } : null;
}
