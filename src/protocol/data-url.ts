export interface DecodedDataUrl {
  readonly mimeType: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

/**
 * Decodes a base64 data URL by hand. `fetch(dataUrl)` would be shorter, but
 * this runs in a content script, where a fetch is at the mercy of the host
 * page's Content Security Policy.
 */
export function decodeDataUrl(dataUrl: string): DecodedDataUrl | null {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
  if (match === null) return null;
  const [, mimeType = '', payload = ''] = match;
  let binary: string;
  try {
    binary = atob(payload);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return { mimeType, bytes };
}
