import { fitWithin, type Size } from '../domain/geometry';
import { addMeme, nameFromFileName } from '../domain/library';
import { putMedia } from '../storage/media-store';
import { updateState } from '../storage/state-store';

/**
 * Call apps send at most 720p from a webcam, so anything larger is wasted
 * bytes on disk and wasted memory in the call tab.
 */
const MAX_IMAGE_SIZE: Size = { width: 1280, height: 720 };
const THUMBNAIL_SIZE: Size = { width: 320, height: 180 };

/** The file is not an image this browser can decode. */
export class UnreadableImageError extends Error {
  constructor(readonly fileName: string) {
    super(`Could not read ${fileName} as an image`);
    this.name = 'UnreadableImageError';
  }
}

function encode(bitmap: ImageBitmap, size: Size, quality: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('2D canvas is unavailable');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  // WebP keeps transparency; transparent areas are transmitted as black.
  return canvas.convertToBlob({ type: 'image/webp', quality });
}

/** An image normalised the way every meme is stored, with its bytes already in the media store. */
export interface StoredImage {
  readonly id: string;
  readonly size: Size;
}

/**
 * Decodes an image, scales it down to what a call can use, and stores it with
 * its thumbnail. Animated files contribute their first frame only.
 *
 * @returns `null` if the bytes are not an image this browser can decode.
 */
export async function storeImage(source: Blob): Promise<StoredImage | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    return null;
  }
  try {
    const size = fitWithin({ width: bitmap.width, height: bitmap.height }, MAX_IMAGE_SIZE);
    const [image, thumbnail] = await Promise.all([
      encode(bitmap, size, 0.9),
      encode(bitmap, fitWithin(size, THUMBNAIL_SIZE), 0.8),
    ]);
    const id = crypto.randomUUID();
    await putMedia({ id, image, thumbnail });
    return { id, size };
  } finally {
    bitmap.close();
  }
}

/**
 * Adds a local image to the library.
 *
 * Call it for one file at a time: it updates the stored meme list, and two
 * concurrent updates would overwrite each other.
 */
export async function importMeme(file: File, fallbackName: string): Promise<void> {
  // Bytes before metadata: a failure in between leaves an unused blob,
  // never a meme without its image.
  const stored = await storeImage(file);
  if (stored === null) throw new UnreadableImageError(file.name);
  await updateState((state) => ({
    ...state,
    memes: addMeme(state.memes, {
      id: stored.id,
      name: nameFromFileName(file.name, fallbackName),
      createdAt: Date.now(),
      width: stored.size.width,
      height: stored.size.height,
    }),
  }));
}
