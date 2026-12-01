/**
 * A stand-in for a camera track whose frames can be replaced on the fly.
 *
 *   camera track -> MediaStreamTrackProcessor -> transform -> MediaStreamTrackGenerator
 *
 * The page receives the generator track and keeps it for as long as the camera
 * is on, so swapping its content never touches the RTCPeerConnection: no
 * replaceTrack, no renegotiation. Frames are pulled as the camera delivers
 * them, with no timer or requestAnimationFrame involved.
 *
 * To the page the stand-in must behave like the camera it wraps: same label
 * and settings, constraints applied to the real device, and the real device
 * released when the page stops the track.
 */

export interface VirtualTrackHooks {
  /** A frame to send instead of `frame`, or `null` to send `frame` itself. */
  readonly replace: (frame: VideoFrame) => VideoFrame | null;
  /** The camera behind this track has been released. Called once. */
  readonly onRelease: () => void;
}

export function createVirtualTrack(
  camera: MediaStreamTrack,
  hooks: VirtualTrackHooks,
): MediaStreamTrack {
  const processor = new MediaStreamTrackProcessor({ track: camera });
  const generator = new MediaStreamTrackGenerator({ kind: 'video' });
  const pipeline = new AbortController();
  /** The generator and its clones that the page has not stopped yet. */
  const handles = new Set<MediaStreamTrack>();
  let released = false;
  let replaceFailed = false;

  const release = (): void => {
    if (released) return;
    released = true;
    // Aborting ends any handle still live and fires its native `ended` event,
    // which is what the page must see when the camera itself went away.
    pipeline.abort();
    camera.stop();
    hooks.onRelease();
  };

  const transform = new TransformStream<VideoFrame, VideoFrame>({
    transform(frame, controller) {
      let replacement: VideoFrame | null = null;
      try {
        replacement = hooks.replace(frame);
      } catch (error) {
        // Never let a rendering problem interrupt the call: fall back to the camera.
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

  // The pipeline also ends by itself when every handle was stopped behind our
  // back (e.g. through MediaStreamTrack.prototype.stop.call), because the
  // generator then refuses further frames.
  processor.readable
    .pipeThrough(transform)
    .pipeTo(generator.writable, { signal: pipeline.signal })
    .then(release, release);

  const adopt = (handle: MediaStreamTrack): MediaStreamTrack => {
    handles.add(handle);
    const nativeStop = handle.stop.bind(handle);
    const nativeClone = handle.clone.bind(handle);

    handle.stop = (): void => {
      // Stopped first, so that releasing does not fire `ended` on a track the
      // page stopped itself (a native track stays silent in that case).
      nativeStop();
      handles.delete(handle);
      if (handles.size === 0) release();
    };
    handle.clone = (): MediaStreamTrack => adopt(nativeClone());

    // A generator reports a random UUID as label and device id, which would
    // break the page's camera picker; answer with the real camera's values.
    handle.getSettings = (): MediaTrackSettings => camera.getSettings();
    handle.getCapabilities = (): MediaTrackCapabilities => camera.getCapabilities();
    handle.getConstraints = (): MediaTrackConstraints => camera.getConstraints();
    handle.applyConstraints = (constraints?: MediaTrackConstraints): Promise<void> =>
      camera.applyConstraints(constraints);
    Object.defineProperty(handle, 'label', { get: () => camera.label, configurable: true });
    Object.defineProperty(handle, 'muted', { get: () => camera.muted, configurable: true });
    return handle;
  };

  for (const type of ['mute', 'unmute'] as const) {
    camera.addEventListener(type, () => {
      for (const handle of handles) handle.dispatchEvent(new Event(type));
    });
  }
  // Unplugged, or permission revoked.
  camera.addEventListener('ended', release);

  return adopt(generator);
}
