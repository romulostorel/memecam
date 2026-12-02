import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_NAME_LENGTH } from '../domain/library';
import { EXAMPLES } from './examples';

const publicDir = join(import.meta.dirname, '../../public');
const credits = readFileSync(join(import.meta.dirname, '../../docs/CREDITS.md'), 'utf8');
const locales = ['en', 'pt_BR'].map(
  (locale) =>
    [
      locale,
      JSON.parse(
        readFileSync(join(publicDir, '_locales', locale, 'messages.json'), 'utf8'),
      ) as Record<string, { message: string } | undefined>,
    ] as const,
);

describe.each(EXAMPLES)('the example $file', ({ file, nameKey }) => {
  it('is packaged with the extension', () => {
    expect(existsSync(join(publicDir, file))).toBe(true);
  });

  it('is credited', () => {
    expect(credits).toContain(file);
  });

  it.each(locales)('has a name that fits a meme name in %s', (_locale, messages) => {
    expect(messages[nameKey]?.message.length).toBeGreaterThan(0);
    expect(messages[nameKey]?.message.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
  });
});
