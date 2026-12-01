/** Seconds a meme stays on screen before the camera returns; `null` means until restored by hand. */
export const AUTO_RESTORE_CHOICES = [3, 5, 10, null] as const;

export type AutoRestoreSeconds = (typeof AUTO_RESTORE_CHOICES)[number];

export interface Settings {
  readonly enabled: boolean;
  readonly autoRestoreSeconds: AutoRestoreSeconds;
}

export const DEFAULT_SETTINGS: Settings = { enabled: true, autoRestoreSeconds: 5 };

export function isAutoRestoreSeconds(value: unknown): value is AutoRestoreSeconds {
  return AUTO_RESTORE_CHOICES.some((choice) => choice === value);
}

export function autoRestoreMs(settings: Settings): number | null {
  return settings.autoRestoreSeconds === null ? null : settings.autoRestoreSeconds * 1000;
}
