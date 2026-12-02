/**
 * The second place a meme can be inserted: the video track the page hands to
 * WebRTC for sending.
 *
 * Call apps often process the camera themselves (background replacement,
 * blur, framing) and send the processed track instead of the camera's. A meme
 * inserted at the camera would then go through that processing too: a virtual
 * background treats the meme as a person and cuts it out. So whenever the page
 * attaches a video track that is not one of MemeCam's own stand-ins to an
 * RTCRtpSender, the sender is given a relay of that track instead, and the
 * meme is swapped in there, after everything the page does.
 *
 * The page never sees the relay: `sender.track` keeps returning the page's own
 * track, and toggling `enabled` on it is mirrored to the relay.
 */
import { pipeFrames } from './frame-pipeline';

export interface OutgoingDeps {
  /** Whether MemeCam is switched on, at the moment a track is attached. */
  readonly isActive: () => boolean;
  /** Tracks MemeCam gave the page in place of a camera; they need no relay. */
  readonly isStandIn: (track: MediaStreamTrack) => boolean;
  /** A frame to send instead of `frame`, or `null` to send `frame` itself. */
  readonly replace: (frame: VideoFrame) => VideoFrame | null;
}

type TrackLike = Pick<MediaStreamTrack, 'kind' | 'readyState' | 'contentHint' | 'getSettings'>;

/**
 * Whether a track being sent could be the user's camera picture. Screen and
 * tab captures must never be replaced by a meme: they carry a display surface,
 * or, when the page has processed them, usually a detail/text content hint.
 */
export function isCameraLike(track: TrackLike): boolean {
  if (track.kind !== 'video' || track.readyState !== 'live') return false;
  if (track.contentHint === 'detail' || track.contentHint === 'text') return false;
  return !('displaySurface' in track.getSettings());
}

export interface OutgoingRelays {
  /** The live relay being sent in place of one of the page's tracks, if there is one. */
  relayOf(track: MediaStreamTrack): MediaStreamTrack | undefined;
  /** Whether this track is one of the relays MemeCam sends. */
  isRelay(track: MediaStreamTrack): boolean;
  /** The page's tracks currently being sent through a relay. */
  relayed(): readonly MediaStreamTrack[];
}

export function installOutgoingPatch(deps: OutgoingDeps): OutgoingRelays {
  /** The page's track -> the relay actually being sent. */
  const relays = new WeakMap<MediaStreamTrack, MediaStreamTrack>();
  /** The relay being sent -> the page's track. */
  const originals = new WeakMap<MediaStreamTrack, MediaStreamTrack>();
  /** The page's tracks with a running relay; only read for diagnostics. */
  const active = new Set<MediaStreamTrack>();

  /** What to really attach to a sender when the page asks to attach `track`. Fails open. */
  const outgoing = (track: MediaStreamTrack): MediaStreamTrack => {
    try {
      const existing = relays.get(track);
      if (existing !== undefined) return existing;
      if (originals.has(track) || deps.isStandIn(track)) return track;
      if (!deps.isActive() || !isCameraLike(track)) return track;

      const pipeline = pipeFrames(track, deps.replace);
      const relay = pipeline.output;
      relay.enabled = track.enabled;
      relay.contentHint = track.contentHint;
      relays.set(track, relay);
      originals.set(relay, track);
      active.add(track);
      // The relay ends with the page's track; forget it so a stale one is never reused.
      void pipeline.finished.then(() => {
        if (relays.get(track) !== relay) return;
        relays.delete(track);
        active.delete(track);
      });
      return relay;
    } catch (error) {
      console.warn('[MemeCam] could not relay an outgoing track, sending it directly', error);
      return track;
    }
  };

  const mapFirstArgument = (args: unknown[]): unknown[] => {
    if (args[0] instanceof MediaStreamTrack) args[0] = outgoing(args[0]);
    return args;
  };

  const connection = RTCPeerConnection.prototype;
  const sender = RTCRtpSender.prototype;
  const nativeAddTrack = connection.addTrack;
  const nativeAddTransceiver = connection.addTransceiver;
  const nativeGetStats = connection.getStats;
  const nativeReplaceTrack = sender.replaceTrack;

  // Arguments are forwarded exactly as given, so the browser's own argument
  // checks and legacy signatures keep working.
  connection.addTrack = function addTrack(this: RTCPeerConnection, ...args: unknown[]) {
    return Reflect.apply(nativeAddTrack, this, mapFirstArgument(args)) as RTCRtpSender;
  } as typeof connection.addTrack;

  connection.addTransceiver = function addTransceiver(this: RTCPeerConnection, ...args: unknown[]) {
    return Reflect.apply(nativeAddTransceiver, this, mapFirstArgument(args)) as RTCRtpTransceiver;
  } as typeof connection.addTransceiver;

  sender.replaceTrack = function replaceTrack(this: RTCRtpSender, ...args: unknown[]) {
    return Reflect.apply(nativeReplaceTrack, this, mapFirstArgument(args)) as Promise<void>;
  } as typeof sender.replaceTrack;

  // getStats(track) selects by the track that is really attached.
  connection.getStats = function getStats(this: RTCPeerConnection, ...args: unknown[]) {
    if (args[0] instanceof MediaStreamTrack) args[0] = relays.get(args[0]) ?? args[0];
    return Reflect.apply(nativeGetStats, this, args) as Promise<RTCStatsReport>;
  } as typeof connection.getStats;

  const trackProperty = Object.getOwnPropertyDescriptor(sender, 'track');
  const nativeTrack = trackProperty?.get;
  if (trackProperty !== undefined && nativeTrack !== undefined) {
    Object.defineProperty(sender, 'track', {
      ...trackProperty,
      get(this: RTCRtpSender): MediaStreamTrack | null {
        const attached = nativeTrack.call(this) as MediaStreamTrack | null;
        return attached === null ? null : (originals.get(attached) ?? attached);
      },
    });
  }

  // A page that "turns the camera off" by disabling its track expects black
  // frames to be sent. The relay is a separate track, so it must follow.
  const enabledProperty = Object.getOwnPropertyDescriptor(MediaStreamTrack.prototype, 'enabled');
  const nativeSetEnabled = enabledProperty?.set;
  if (enabledProperty !== undefined && nativeSetEnabled !== undefined) {
    Object.defineProperty(MediaStreamTrack.prototype, 'enabled', {
      ...enabledProperty,
      set(this: MediaStreamTrack, value: boolean) {
        nativeSetEnabled.call(this, value);
        const relay = relays.get(this);
        if (relay !== undefined) nativeSetEnabled.call(relay, value);
      },
    });
  }

  return {
    relayOf(track) {
      const relay = relays.get(track);
      return relay?.readyState === 'live' ? relay : undefined;
    },
    isRelay: (track) => originals.has(track),
    relayed: () => [...active],
  };
}
