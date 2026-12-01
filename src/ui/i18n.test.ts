import { describe, expect, it } from 'vitest';
import en from '../../public/_locales/en/messages.json';
import ptBR from '../../public/_locales/pt_BR/messages.json';
import manifest from '../../public/manifest.json';
import { SLOTS } from '../domain/library';

interface Message {
  readonly message: string;
  readonly placeholders?: Record<string, unknown>;
}

const locales: Record<string, Record<string, Message>> = { en, pt_BR: ptBR };

const placeholderNames = (message: Message | undefined): string[] =>
  Object.keys(message?.placeholders ?? {}).sort();

describe('locales', () => {
  it('define exactly the same messages', () => {
    expect(Object.keys(ptBR).sort()).toEqual(Object.keys(en).sort());
  });

  it.each(Object.keys(en))('use the same placeholders for "%s"', (key) => {
    expect(placeholderNames(locales.pt_BR?.[key])).toEqual(placeholderNames(locales.en?.[key]));
  });

  it.each(Object.keys(locales))('leave no message empty in %s', (locale) => {
    const empty = Object.entries(locales[locale] ?? {})
      .filter(([, entry]) => entry.message.trim() === '')
      .map(([key]) => key);

    expect(empty).toEqual([]);
  });
});

describe('manifest', () => {
  it('only references messages that exist', () => {
    const referenced = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map(
      (match) => match[1],
    );
    const missing = referenced.filter((key) => key === undefined || !(key in en));

    expect(missing).toEqual([]);
  });

  it('declares one command per shortcut slot, plus restore', () => {
    const expected = ['restore-camera', ...SLOTS.map((slot) => `meme-slot-${String(slot)}`)];

    expect(Object.keys(manifest.commands).sort()).toEqual(expected.sort());
  });

  it('uses a default locale that exists', () => {
    expect(Object.keys(locales)).toContain(manifest.default_locale);
  });
});
