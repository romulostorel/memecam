export interface InterceptDeps {
  /** Decided per request, so the enable switch applies to the next camera start. */
  readonly shouldIntercept: () => Promise<boolean>;
  readonly wrap: (camera: MediaStreamTrack) => MediaStreamTrack;
}

/** Screen and tab captures requested through legacy getUserMedia constraints are not cameras. */
function isCamera(track: MediaStreamTrack): boolean {
  return !('displaySurface' in track.getSettings());
}

/**
 * Replaces the camera tracks of every stream the page obtains with stand-ins.
 *
 * The request itself goes to the browser untouched (same constraints, same
 * permission prompt) and the returned MediaStream is the browser's own object,
 * with only its video tracks swapped. Audio tracks are never touched.
 *
 * Fails open: if anything goes wrong the page gets its original stream.
 */
export function installGetUserMediaPatch(deps: InterceptDeps): void {
  const native = MediaDevices.prototype.getUserMedia;

  MediaDevices.prototype.getUserMedia = async function getUserMedia(
    this: MediaDevices,
    constraints?: MediaStreamConstraints,
  ): Promise<MediaStream> {
    const stream = await native.call(this, constraints);
    try {
      if (stream.getVideoTracks().length > 0 && (await deps.shouldIntercept())) {
        for (const camera of stream.getVideoTracks().filter(isCamera)) {
          // Wrapped before the swap: if wrapping throws, the stream is still intact.
          const virtual = deps.wrap(camera);
          stream.removeTrack(camera);
          stream.addTrack(virtual);
        }
      }
    } catch (error) {
      console.warn('[MemeCam] interception failed, using the camera directly', error);
    }
    return stream;
  };
}
