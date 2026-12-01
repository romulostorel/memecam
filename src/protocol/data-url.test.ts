import { describe, expect, it } from 'vitest';
import { decodeDataUrl } from './data-url';

describe('decodeDataUrl', () => {
  it('decodes the bytes and the media type', () => {
    const decoded = decodeDataUrl('data:image/png;base64,AAECAwT/');

    expect(decoded).toEqual({
      mimeType: 'image/png',
      bytes: new Uint8Array([0, 1, 2, 3, 4, 255]),
    });
  });

  it.each([
    { name: 'a URL that is not a data URL', value: 'https://example.com/a.png' },
    { name: 'a data URL that is not base64', value: 'data:text/plain,hello' },
    { name: 'a payload that is not base64', value: 'data:image/png;base64,***' },
  ])('returns null for $name', ({ value }) => {
    expect(decodeDataUrl(value)).toBeNull();
  });
});
