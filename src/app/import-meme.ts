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

/**
 * Adds a local image to the library. Animated files contribute their first
 * frame only.
 *
 * Call it for one file at a time: it updates the stored meme list, and two
 * concurrent updates would overwrite each other.
 */
export async function importMeme(file: File, fallbackName: string): Promise<void> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new UnreadableImageError(file.name);
  }
  try {
    const size = fitWithin({ width: bitmap.width, height: bitmap.height }, MAX_IMAGE_SIZE);
    const [image, thumbnail] = await Promise.all([
      encode(bitmap, size, 0.9),
      encode(bitmap, fitWithin(size, THUMBNAIL_SIZE), 0.8),
    ]);
    const id = crypto.randomUUID();
    // Bytes before metadata: a failure in between leaves an unused blob,
    // never a meme without its image.
    await putMedia({ id, image, thumbnail });
    await updateState((state) => ({
      ...state,
      memes: addMeme(state.memes, {
        id,
        name: nameFromFileName(file.name, fallbackName),
        createdAt: Date.now(),
        width: size.width,
        height: size.height,
      }),
    }));
  } finally {
    bitmap.close();
  }
}
