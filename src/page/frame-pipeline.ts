/**
 * The frame-swapping core shared by both places MemeCam can insert a meme:
 *
 *   source track -> MediaStreamTrackProcessor -> transform -> MediaStreamTrackGenerator
 *
 * Frames are pulled as the source delivers them, with no timer or
 * requestAnimationFrame involved, so it keeps running in a background tab.
 */

export interface FramePipeline {
  /** The track carrying the source's frames, or their replacements. */
  readonly output: MediaStreamTrackGenerator;
  /** Settles when frames have stopped for good, whatever the reason. Never rejects. */
  readonly finished: Promise<void>;
  /** Stops reading the source and ends the output, firing its native `ended` if it was live. */
  abort(): void;
}

/**
 * @param replace A frame to send instead of the given one, or `null` to send it as it is.
 */
export function pipeFrames(
  source: MediaStreamTrack,
  replace: (frame: VideoFrame) => VideoFrame | null,
): FramePipeline {
  const processor = new MediaStreamTrackProcessor({ track: source });
  const output = new MediaStreamTrackGenerator({ kind: 'video' });
  const abortion = new AbortController();
  let replaceFailed = false;

  const transform = new TransformStream<VideoFrame, VideoFrame>({
    transform(frame, controller) {
      let replacement: VideoFrame | null = null;
      try {
        replacement = replace(frame);
      } catch (error) {
        // Never let a rendering problem interrupt the call: fall back to the source.
        if (!replaceFailed) console.warn('[MemeCam] frame replacement failed', error);
        replaceFailed = true;
      }
      if (replacement === null) {
        controller.enqueue(frame);
        return;
      }
      frame.close();
      controller.enqueue(replacement);
    },
  });

  // Ends by itself when the source ends, or when the output and all its clones
  // have been stopped and refuse further frames.
  const finished = processor.readable
    .pipeThrough(transform)
    .pipeTo(output.writable, { signal: abortion.signal })
    .then(
      () => undefined,
      () => undefined,
    );

  return {
    output,
    finished,
    abort: () => {
      abortion.abort();
    },
  };
}
