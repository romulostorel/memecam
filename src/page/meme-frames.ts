import { containRect } from '../domain/geometry';

/**
 * Decoded meme images, and the video frame built from the one on screen.
 *
 * Decoding happens ahead of time (`load`); showing a meme then only costs one
 * canvas draw for its first frame. Every later frame re-stamps that same
 * picture with the camera frame's timestamp, which shares the pixels instead
 * of copying them.
 */
export interface MemeFrames {
  load(id: string, image: Blob): void;
  evict(ids: readonly string[]): void;
  /** Resolves `true` once the image is decoded, `false` if it is unknown or unreadable. */
  whenReady(id: string): Promise<boolean>;
  /** A frame showing the meme, sized and timed like `like`; `null` if the image is not decoded. */
  frame(id: string, like: VideoFrame): VideoFrame | null;
  /** Frees the frame kept for the meme on screen. */
  releaseStill(): void;
}

function renderStill(bitmap: ImageBitmap, width: number, height: number): VideoFrame {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { alpha: false });
  if (context === null) throw new Error('2D canvas is unavailable');
  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  const rect = containRect({ width: bitmap.width, height: bitmap.height }, { width, height });
  context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height);
  return new VideoFrame(canvas, { timestamp: 0, alpha: 'discard' });
}

export function createMemeFrames(): MemeFrames {
  const decoding = new Map<string, Promise<boolean>>();
  const bitmaps = new Map<string, ImageBitmap>();
  let still: { readonly key: string; readonly frame: VideoFrame } | null = null;

  const releaseStill = (): void => {
    still?.frame.close();
    still = null;
  };

  return {
    load(id, image) {
      // An id never changes its image, so a second load is a no-op.
      if (decoding.has(id)) return;
      const decoded: Promise<boolean> = createImageBitmap(image).then(
        (bitmap) => {
          // Evicted while decoding: drop the result.
          if (decoding.get(id) !== decoded) {
            bitmap.close();
            return false;
          }
          bitmaps.set(id, bitmap);
          return true;
        },
        (error: unknown) => {
          console.warn('[MemeCam] could not decode image', id, error);
          if (decoding.get(id) === decoded) decoding.delete(id);
          return false;
        },
      );
      decoding.set(id, decoded);
    },

    evict(ids) {
      for (const id of ids) {
        decoding.delete(id);
        bitmaps.get(id)?.close();
        bitmaps.delete(id);
        if (still?.key.startsWith(`${id}@`) === true) releaseStill();
      }
    },

    whenReady(id) {
      return decoding.get(id) ?? Promise.resolve(false);
    },

    frame(id, like) {
      const bitmap = bitmaps.get(id);
      if (bitmap === undefined) return null;
      const width = like.displayWidth;
      const height = like.displayHeight;
      // Rebuilt when the meme changes or the camera changes resolution mid-call.
      const key = `${id}@${String(width)}x${String(height)}`;
      if (still?.key !== key) {
        releaseStill();
        still = { key, frame: renderStill(bitmap, width, height) };
      }
      return new VideoFrame(still.frame, {
        timestamp: like.timestamp,
        ...(like.duration === null ? {} : { duration: like.duration }),
      });
    },

    releaseStill,
  };
}
