/**
 * Keeps the page's own preview honest while a meme is inserted after the
 * page's video effects.
 *
 * A call page previews the track it sends, or a copy of it. When that track
 * is relayed (see outgoing.ts) the whole meme only exists on the relay; the
 * preview shows what the page's own effect made of it. For as long as a meme
 * is on air, every <video> element playing a relayed track or a clone of one
 * is pointed at the relay instead, and given its own stream back afterwards.
 *
 * Only the element is touched, and only temporarily; the page's MediaStream
 * objects are never modified, and `video.srcObject` keeps answering with the
 * page's own stream, so whatever the page does with it still reaches its own
 * tracks.
 */

export interface PreviewDeps {
  /** The live relay sent in place of one of the page's tracks, if there is one. */
  readonly relayOf: (track: MediaStreamTrack) => MediaStreamTrack | undefined;
  /** The track a copy was cloned from, as far back as it goes; the track itself if it is no copy. */
  readonly rootOf: (track: MediaStreamTrack) => MediaStreamTrack;
  /** The page's tracks currently being sent through a relay. */
  readonly relayed: () => readonly MediaStreamTrack[];
  /** For the diagnostic line only: which tracks are MemeCam's own. */
  readonly isRelay: (track: MediaStreamTrack) => boolean;
  readonly isStandIn: (track: MediaStreamTrack) => boolean;
}

export interface PreviewSwitcher {
  /**
   * With `active`, points every preview of a relayed track at its relay; without,
   * gives every element its own stream back. Safe to call repeatedly.
   *
   * @returns how many elements are showing a relay now.
   */
  sync(active: boolean): number;
}

interface Switched {
  /** The stream the page assigned. */
  readonly own: MediaStream;
  /** The stream the element is really playing. */
  readonly substitute: MediaStream;
}

const size = (width: number | undefined, height: number | undefined): string =>
  `${String(Math.round(width ?? 0))}x${String(Math.round(height ?? 0))}`;

/** Every element of a kind, including inside open shadow roots. */
function deepQuery<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K][] {
  const found = [...document.querySelectorAll(tag)];
  for (const host of document.querySelectorAll('*')) {
    if (host.shadowRoot !== null) found.push(...host.shadowRoot.querySelectorAll(tag));
  }
  return found;
}

/** A self-view is usually mirrored with a negative horizontal scale. */
function isMirrored(element: Element): boolean {
  return /^matrix\(-/.test(getComputedStyle(element).transform);
}

export function installPreviewSwitcher(deps: PreviewDeps): PreviewSwitcher {
  const property = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject');
  const nativeGet = property?.get;
  const nativeSet = property?.set;
  if (property === undefined || nativeGet === undefined || nativeSet === undefined) {
    return { sync: () => 0 };
  }

  /** Elements currently playing a substitute. Empty whenever no meme is on air. */
  const switched = new Map<HTMLMediaElement, Switched>();
  let wasActive = false;

  const playing = (element: HTMLMediaElement): MediaProvider | null =>
    nativeGet.call(element) as MediaProvider | null;

  const assign = (element: HTMLMediaElement, stream: MediaStream): void => {
    const wasPlaying = !element.paused;
    nativeSet.call(element, stream);
    // Assigning a stream resets playback; an element without `autoplay` would stay paused.
    if (wasPlaying) void element.play().catch(() => undefined);
  };

  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
    ...property,
    get(this: HTMLMediaElement): MediaProvider | null {
      const actual = playing(this);
      const entry = switched.get(this);
      return entry !== undefined && actual === entry.substitute ? entry.own : actual;
    },
    set(this: HTMLMediaElement, value: MediaProvider | null) {
      // The page takes the element back; the next sync looks at it afresh.
      switched.delete(this);
      nativeSet.call(this, value);
    },
  });

  const restoreAll = (): void => {
    for (const [element, entry] of switched) {
      if (playing(element) === entry.substitute) assign(element, entry.own);
    }
    switched.clear();
  };

  /** The relay carrying what `track` shows: its own, or that of a track it is a copy of. */
  const relayFor = (track: MediaStreamTrack): MediaStreamTrack | undefined => {
    const own = deps.relayOf(track);
    if (own !== undefined) return own;
    const root = deps.rootOf(track);
    for (const sent of deps.relayed()) {
      if (deps.rootOf(sent) === root) return deps.relayOf(sent);
    }
    return undefined;
  };

  const switchPreviews = (): void => {
    for (const [element, entry] of switched) {
      if (playing(element) !== entry.substitute) switched.delete(element);
    }
    for (const element of document.querySelectorAll('video')) {
      if (switched.has(element)) continue;
      const own = playing(element);
      if (!(own instanceof MediaStream)) continue;
      const tracks = own.getTracks();
      if (!tracks.some((track) => relayFor(track) !== undefined)) continue;
      const substitute = new MediaStream(tracks.map((track) => relayFor(track) ?? track));
      assign(element, substitute);
      switched.set(element, { own, substitute });
    }
  };

  const role = (track: MediaStreamTrack): string => {
    if (deps.isStandIn(track)) return 'camera';
    if (deps.relayOf(track) !== undefined) return 'sent';
    if (relayFor(track) !== undefined) return 'copy of sent';
    if (deps.isRelay(track)) return 'relay';
    return `other ${track.constructor.name} ${size(track.getSettings().width, track.getSettings().height)}`;
  };

  /**
   * Logged once each time a meme goes on air after the page's own effects. A
   * call page's internals cannot be inspected from here, and its self-view may
   * be a <video> playing some track, or a canvas the effect draws into; this
   * line, copied from a real call, says which.
   */
  const logSurfaces = (): void => {
    const visible = (element: Element): boolean => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const report = {
      previewSwitched: switched.size,
      sent: deps
        .relayed()
        .map(
          (track) =>
            `${track.constructor.name} ${size(track.getSettings().width, track.getSettings().height)}`,
        ),
      videos: deepQuery('video').map((element) => {
        const rect = element.getBoundingClientRect();
        const source = playing(element);
        return {
          shown: size(rect.width, rect.height),
          mirrored: isMirrored(element),
          paused: element.paused,
          plays:
            source instanceof MediaStream
              ? source.getVideoTracks().map(role)
              : source === null
                ? element.currentSrc === ''
                  ? 'nothing'
                  : 'url'
                : 'other',
        };
      }),
      canvases: deepQuery('canvas')
        .filter(visible)
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return `${size(rect.width, rect.height)}${isMirrored(element) ? ' mirrored' : ''}`;
        }),
    };
    console.info('[MemeCam] self-view diagnostic', JSON.stringify(report));
  };

  return {
    sync(active) {
      try {
        if (active) switchPreviews();
        else restoreAll();
        if (active && !wasActive) logSurfaces();
      } catch (error) {
        console.warn('[MemeCam] could not update the page preview', error);
      }
      wasActive = active;
      return switched.size;
    },
  };
}
