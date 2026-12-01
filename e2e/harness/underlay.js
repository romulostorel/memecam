// Runs in every page before anything else, including the extension's scripts,
// and sits *underneath* MemeCam's getUserMedia patch, standing in for the
// operating system's capture layer.
//
// 1. It keeps a reference to the real camera tracks, which the page never sees
//    once MemeCam wraps them, so a test can check they are released.
// 2. It supplies the microphone. Chrome's fake audio device never delivers a
//    stream on the machines these tests were written on (getUserMedia with
//    audio does not resolve, headless or not), so the microphone here is a
//    WebAudio tone. MemeCam cannot tell the difference: it gets an audio track
//    inside the stream "the browser" returned.
(() => {
  if (location.protocol !== 'https:') return;

  const native = MediaDevices.prototype.getUserMedia;
  /** @type {Window['__underlay']} */
  const underlay = { cameraTracks: [], micTracks: [], requests: [] };
  Object.defineProperty(window, '__underlay', { value: underlay });

  /**
   * @this {MediaDevices}
   * @param {MediaStreamConstraints} [constraints]
   */
  MediaDevices.prototype.getUserMedia = async function getUserMedia(constraints) {
    underlay.requests.push(structuredClone(constraints ?? null));
    const stream = constraints?.video
      ? await native.call(this, { video: constraints.video })
      : new MediaStream();
    underlay.cameraTracks.push(...stream.getVideoTracks());
    if (constraints?.audio) {
      const context = new AudioContext();
      const tone = context.createOscillator();
      const output = context.createMediaStreamDestination();
      tone.connect(output);
      tone.start();
      for (const mic of output.stream.getAudioTracks()) {
        underlay.micTracks.push(mic);
        stream.addTrack(mic);
      }
    }
    return stream;
  };
})();
