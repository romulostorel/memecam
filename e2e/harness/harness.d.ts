// What call.html and underlay.js put on `window`, for the tests that reach in through page.evaluate.

interface HarnessStatus {
  supported: boolean;
  enabled: boolean;
  liveTracks: number;
  showing: string | null;
  lastSwitchMs: number | null;
  /** performance.now() when the page received this status. */
  at: number;
}

interface Harness {
  /** Populated by start(). */
  call: {
    stream: MediaStream;
    videoTrack: MediaStreamTrack;
    audioTrack: MediaStreamTrack;
    sender: RTCRtpSender;
    local: RTCPeerConnection;
    remote: RTCPeerConnection;
    renegotiations: number;
  };
  statuses: HarnessStatus[];
  start(options?: { audio?: boolean; video?: MediaTrackConstraints | boolean }): Promise<void>;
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
