/**
 * A stand-in for a camera track whose frames can be replaced on the fly.
 *
 * The page receives the stand-in and keeps it for as long as the camera is on,
 * so swapping its content never touches the RTCPeerConnection: no
 * replaceTrack, no renegotiation.
 *
 * To the page the stand-in must behave like the camera it wraps: same label
 * and settings, constraints applied to the real device, and the real device
 * released when the page stops the track.
 */
import { pipeFrames } from './frame-pipeline';

export interface VirtualTrackHooks {
  /** A frame to send instead of `frame`, or `null` to send `frame` itself. */
  readonly replace: (frame: VideoFrame) => VideoFrame | null;
  /** The camera behind this track has been released. Called once. */
  readonly onRelease: () => void;
}

/** Every stand-in handed to the page, clones included. */
const standIns = new WeakSet<MediaStreamTrack>();

/** Whether MemeCam itself gave this track to the page in place of a camera. */
export function isStandIn(track: MediaStreamTrack): boolean {
  return standIns.has(track);
}

export function createVirtualTrack(
  camera: MediaStreamTrack,
  hooks: VirtualTrackHooks,
): MediaStreamTrack {
  const pipeline = pipeFrames(camera, hooks.replace);
  /** The generator and its clones that the page has not stopped yet. */
  const handles = new Set<MediaStreamTrack>();
  let released = false;

  const release = (): void => {
    if (released) return;
    released = true;
    // Aborting ends any handle still live and fires its native `ended` event,
    // which is what the page must see when the camera itself went away.
    pipeline.abort();
    camera.stop();
    hooks.onRelease();
  };

  // The pipeline also ends by itself when every handle was stopped behind our
  // back (e.g. through MediaStreamTrack.prototype.stop.call), because the
  // generator then refuses further frames.
  void pipeline.finished.then(release);

  const adopt = (handle: MediaStreamTrack): MediaStreamTrack => {
    handles.add(handle);
    standIns.add(handle);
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

  return adopt(pipeline.output);
}
