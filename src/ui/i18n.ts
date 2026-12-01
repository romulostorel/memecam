import type en from '../../public/_locales/en/messages.json';

export type MessageKey = Extract<keyof typeof en, string>;

/** Every string the interface shows comes through here, from `public/_locales`. */
export function t(key: MessageKey, ...substitutions: readonly (string | number)[]): string {
  return chrome.i18n.getMessage(key, substitutions.map(String));
}
