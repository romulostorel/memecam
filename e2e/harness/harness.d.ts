// What call.html and underlay.js put on `window`, for the tests that reach in through page.evaluate.

interface HarnessStatus {
  supported: boolean;
  enabled: boolean;
  liveTracks: number;
  showing: string | null;
  downstream: boolean;
  previewSwitched: boolean;
  lastSwitchMs: number | null;
  /** performance.now() when the page received this status. */
  at: number;
}

interface Harness {
  /** Populated by start(). */
  call: {
    stream: MediaStream;
    /** The camera as the page received it from getUserMedia. */
    videoTrack: MediaStreamTrack;
    /** What the page sends: the camera, or the camera with the page's effect. */
    sentTrack: MediaStreamTrack;
    /** The stream the page gave its preview element. */
    previewStream: MediaStream;
    audioTrack: MediaStreamTrack;
    sender: RTCRtpSender;
    local: RTCPeerConnection;
    remote: RTCPeerConnection;
    renegotiations: number;
  };
  statuses: HarnessStatus[];
  /** Ids of the images posted to the page script, as a script of the page itself sees them. */
  imagesReceived: string[];
  start(options?: {
    audio?: boolean;
    video?: MediaTrackConstraints | boolean;
    /** Send the camera through the page's own "virtual background" (left third painted cyan). */
    effect?: boolean;
    /**
     * What the preview element plays: the track that is sent (default), a
     * clone() of it, a second run of the effect that MemeCam cannot link to
     * what is sent, or the camera before the effect.
     */
    previewOf?: 'sent' | 'clone' | 'separate' | 'camera';
  }): Promise<void>;
  /** Turns the page's effect on or off mid-call, with replaceTrack. */
  setEffect(on: boolean): Promise<void>;
  /** [r, g, b] at a position given as fractions of the video size; null before the first frame. */
  pixel(id: 'local' | 'remote', fx: number, fy: number): number[] | null;
  /** Audio packets received by the far end, and sound energy captured at the microphone. */
  audioFlow(): Promise<{ packets: number; energy: number }>;
  /** Posts a bridge message to the page script, as the content script would. */
  send(message: unknown, transfer?: Transferable[]): void;
  /** Sends a solid-colour image to the page script under the given id. */
  load(id: string, color: string, width: number, height: number): Promise<void>;
}

interface Window {
  harness: Harness;
  __underlay: {
    cameraTracks: MediaStreamTrack[];
    micTracks: MediaStreamTrack[];
    requests: unknown[];
  };
}
