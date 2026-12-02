/**
 * Remembers which track each copy was cloned from.
 *
 * A call page may preview one copy of its processed video and send another
 * (Google Meet's self-view plays a different MediaStreamTrack object of the
 * same kind and size as the one it sends, per the diagnostic line of
 * 2026-12-01). Copies made with `clone()` share a root, which is how a preview
 * of a sent track is recognised. Copies made any other way (in a worker, or by
 * a second processing pipeline) cannot be linked.
 *
 * @returns the track's original: following clone() back as far as it goes.
 */
export function installCloneLineage(): (track: MediaStreamTrack) => MediaStreamTrack {
  const sources = new WeakMap<MediaStreamTrack, MediaStreamTrack>();
  const nativeClone = MediaStreamTrack.prototype.clone;

  MediaStreamTrack.prototype.clone = function clone(this: MediaStreamTrack): MediaStreamTrack {
    const copy = Reflect.apply(nativeClone, this, []) as MediaStreamTrack;
    sources.set(copy, this);
    return copy;
  };

  return (track) => {
    let root = track;
    for (let source = sources.get(root); source !== undefined; source = sources.get(root)) {
      root = source;
    }
    return root;
  };
}
