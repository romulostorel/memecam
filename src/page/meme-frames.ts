import { containRect } from '../domain/geometry';

/**
 * Decoded meme images, and the video frames built from the one on screen.
 *
 * Decoding happens ahead of time (`load`); showing a meme then only costs one
 * canvas draw for its first frame. Every later frame re-stamps that same
 * picture with the incoming frame's timestamp, which shares the pixels instead
 * of copying them.
 */
export interface MemeFrames {
  load(id: string, image: Blob): void;
  evict(ids: readonly string[]): void;
  /** Resolves `true` once the image is decoded, `false` if it is unknown or unreadable. */
  whenReady(id: string): Promise<boolean>;
  /** A frame showing the meme, sized and timed like `like`; `null` if the image is not decoded. */
  frame(id: string, like: VideoFrame): VideoFrame | null;
  /** Frees the frames kept for the meme on screen. */
  releaseStill(): void;
}

/**
 * Pictures kept for the meme on screen, one per frame size. Two is the normal
 * maximum (the camera's size and the size the page sends); more only appear
 * when a resolution changes mid-meme.
 */
const MAX_STILLS = 4;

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
  /** The meme the stills below belong to. */
  let stillsOf: string | null = null;
  /** Rendered pictures of that meme, by frame size. */
  const stills = new Map<string, VideoFrame>();

  const releaseStill = (): void => {
    for (const still of stills.values()) still.close();
    stills.clear();
    stillsOf = null;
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
        if (stillsOf === id) releaseStill();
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
      if (stillsOf !== id) releaseStill();
      // The camera and the track the page sends may differ in size, and both
      // can ask for frames of the same meme in turn.
      const size = `${String(width)}x${String(height)}`;
      let still = stills.get(size);
      if (still === undefined) {
        if (stills.size >= MAX_STILLS) releaseStill();
        still = renderStill(bitmap, width, height);
        stills.set(size, still);
      }
      stillsOf = id;
      return new VideoFrame(still, {
        timestamp: like.timestamp,
        ...(like.duration === null ? {} : { duration: like.duration }),
      });
    },

    releaseStill,
  };
}
