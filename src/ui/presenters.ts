/**
 * Display decisions, kept out of the components and free of browser APIs so
 * they can be unit tested. Text is returned as message keys, not strings.
 */
import type { Transmission } from '../app/overview';
import { SLOTS, type Library, type Slot } from '../domain/library';
import { slotCommand } from '../protocol/commands';
import type { MessageKey } from './i18n';

export type Tone = 'idle' | 'attention' | 'camera' | 'on-air';

export interface StatusView {
  readonly tone: Tone;
  readonly title: MessageKey;
  /** Substitutions for the title's placeholders. */
  readonly titleValues: readonly string[];
  readonly hint: MessageKey;
}

export function describeTransmission(
  transmission: Transmission,
  memes: Library,
  fallbackName: string,
): StatusView {
  const plain = (tone: Tone, title: MessageKey, hint: MessageKey): StatusView => ({
    tone,
    title,
    titleValues: [],
    hint,
  });
  switch (transmission.kind) {
    case 'disabled':
      return plain('idle', 'statusDisabled', 'statusDisabledHint');
    case 'no-call':
      return plain('idle', 'statusNoCall', 'statusNoCallHint');
    case 'reload-needed':
      return plain('attention', 'statusReload', 'statusReloadHint');
    case 'unsupported':
      return plain('attention', 'statusUnsupported', 'statusUnsupportedHint');
    case 'camera-off':
      return plain('idle', 'statusCameraOff', 'statusCameraOffHint');
    case 'camera':
      return plain('camera', 'statusCamera', 'statusCameraHint');
    case 'meme': {
      const name = memes.find((meme) => meme.id === transmission.memeId)?.name ?? fallbackName;
      return { tone: 'on-air', title: 'statusMeme', titleValues: [name], hint: 'statusMemeHint' };
    }
  }
}

export interface SlotView {
  readonly slot: Slot;
  /** The key bound to the slot, as Chrome displays it; `null` when the user has set none. */
  readonly key: string | null;
}

export function describeSlot(slot: Slot, shortcuts: ReadonlyMap<string, string>): SlotView {
  return { slot, key: shortcuts.get(slotCommand(slot)) ?? null };
}

export function describeSlots(shortcuts: ReadonlyMap<string, string>): readonly SlotView[] {
  return SLOTS.map((slot) => describeSlot(slot, shortcuts));
}
