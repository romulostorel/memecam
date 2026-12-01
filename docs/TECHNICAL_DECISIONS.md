# Technical decisions

Numbered records of decisions already made, each with its context, the
alternatives that were weighed and what follows from it. Append new records;
when a decision is replaced, mark the old one `Superseded by TD-xxx` instead of
editing it.

Facts labelled **measured** come from the feasibility probe and the end-to-end
suite, run on Chrome for Testing 159 (macOS, arm64). API presence was also
probed on Google Chrome 158. Nothing here has been verified on a real Google
Meet call yet; see [Open risks](#open-risks).

---

## TD-001 — Intercept `getUserMedia` from a MAIN-world content script

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** Other participants must see the meme without installing
  anything, so the change has to happen before the call app hands the camera
  track to WebRTC. The app obtains that track from
  `navigator.mediaDevices.getUserMedia()`. Content scripts normally run in an
  isolated JavaScript world and cannot replace functions the page calls.
- **Decision:** Declare a content script with `"world": "MAIN"` and
  `"run_at": "document_start"` in the manifest. It patches
  `MediaDevices.prototype.getUserMedia` synchronously, before any page script
  runs. The patch calls the native function with the page's constraints
  untouched, then swaps each camera track inside the returned `MediaStream` for
  a stand-in (TD-002). It fails open: on any error the page receives the
  original stream.
- **Alternatives:**
  - _Inject a `<script>` tag from an isolated content script._ Asynchronous,
    needs `web_accessible_resources`, and is blocked by a strict page CSP.
  - _`chrome.scripting.executeScript({ world: 'MAIN' })` from the service
    worker._ Asynchronous, so the page may already hold the native function.
  - _Hook `RTCPeerConnection` and call `replaceTrack`._ Works at the sender
    rather than the source, so local preview and the app's own processing would
    disagree with what is sent, and every app wires its connections differently.
  - _A virtual camera device (OBS-style)._ Needs a native application, which
    the brief excludes.
- **Consequences:** The page script has no extension APIs and lives under the
  host page's Content Security Policy: no `eval`, no DOM string sinks, no
  workers, no fetching extension URLs. Everything it needs arrives through
  `postMessage` (TD-005). **Measured:** it runs under
  `default-src 'none'; script-src 'nonce-…'; require-trusted-types-for 'script'`.

## TD-002 — Insertable streams as the video pipeline

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** The outgoing track must stay the same object for the whole time
  the camera is on, while its content switches between camera and image within
  one frame, in foreground and background tabs alike.
- **Decision:**
  `camera track → MediaStreamTrackProcessor → TransformStream → MediaStreamTrackGenerator`.
  The page gets the generator track. For each camera frame the transform either
  forwards it untouched or closes it and enqueues a frame of the meme carrying
  the camera frame's timestamp. The meme is rendered once to a `VideoFrame`;
  later frames are `new VideoFrame(still, { timestamp })`, which shares the
  pixels.
- **Alternatives:**
  - _`HTMLCanvasElement.captureStream()` with a draw loop._ Needs a clock.
    `requestAnimationFrame` stops in hidden tabs and timers are throttled, so
    the picture would freeze exactly when the user is looking at another tab.
    It also redraws and re-reads every camera frame even when nothing is being
    replaced.
  - _`captureStream(0)` + `requestFrame()` driven by a
    `MediaStreamTrackProcessor`._ Frame-clocked like the chosen design, but
    pays a canvas draw per camera frame. Kept in mind as the fallback if the
    generator is ever removed (it needs only the processor).
  - _`VideoTrackGenerator` (the standard successor)._ Worker-only by
    specification. **Measured:** not exposed on `Window` in Chrome 158/159, and
    a worker cannot be created under a strict host CSP.
  - _WebCodecs encoding._ Not applicable: WebRTC owns the encoder. WebCodecs is
    used only for its `VideoFrame` type.
- **Consequences:**
  - **Measured:** the far end of a WebRTC connection receives the image and then
    the camera again on the same track, with zero `negotiationneeded` events.
  - **Measured:** switch latency 8–48 ms with a 20 fps camera, i.e. at most one
    frame interval.
  - `MediaStreamTrackProcessor`/`Generator` on `Window` are Chrome-specific and
    non-standard. The extension detects them and leaves the camera untouched
    when they are missing. Only `src/page/virtual-track.ts` uses them (and the
    support check in `src/page/main.ts`).
  - The transform runs on the page's main thread; a long task in the page
    delays frames (camera frames too, by the same amount).
  - The output is clocked by the camera: if the camera delivers no frames,
    nothing is sent. See TD-004.

## TD-003 — The stand-in track impersonates the camera

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** **Measured:** a generator track reports a random UUID as its
  `label` and `deviceId`, has no capabilities, and `stop()` on it leaves the
  real camera running. A call app uses those to drive its camera picker, adapt
  resolution and turn the camera light off.
- **Decision:** Per-instance overrides on the generator track (and on every
  clone of it): `label`, `muted`, `getSettings`, `getCapabilities`,
  `getConstraints` and `applyConstraints` answer from, or act on, the real
  camera track. `stop()` and `clone()` are reference-counted: the real camera
  is released when the last copy is stopped. `mute`/`unmute` are forwarded as
  events; when the camera ends (unplugged) the pipeline is aborted, which makes
  the browser end the stand-in and fire its native `ended` event.
- **Alternatives:** Patching `MediaStreamTrack.prototype` globally (affects
  every track on the page, including ones MemeCam never touched); a JavaScript
  `Proxy` (not accepted where the platform expects a real `MediaStreamTrack`).
- **Consequences:**
  - **Measured:** label, device id and size match the camera; constraints
    reach the real camera; the camera is released only after the last clone
    stops; `ended` fires exactly once when the camera goes away.
  - A page calling `MediaStreamTrack.prototype.stop.call(track)` bypasses the
    override. The pipeline then ends by itself once the generator refuses
    frames, which also releases the camera, one frame later.
  - Whether clones receive `ended` when the camera is lost is unverified.

## TD-004 — Switching and auto-restore are clocked by camera frames

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** A call tab is often in the background while the user reads
  something else. Chrome throttles timers there and suspends
  `requestAnimationFrame`.
- **Decision:** The playback state machine (`src/domain/playback.ts`) is
  advanced by a `tick` for each camera frame while a meme is up. The restore
  deadline is therefore enforced to the frame, with no timer in the frame path.
  One coarse `setTimeout` exists only so the reported status returns to
  "camera" when no frames are flowing (camera muted by its hardware mid-meme).
- **Consequences:** **Measured:** a 1500 ms meme stays up 1400–1700 ms at
  20 fps. If the camera stalls, the meme cannot be transmitted; a watchdog
  clock is in the backlog. Background-tab behaviour follows from the design but
  is **not verified automatically**: Playwright disables background throttling
  and a hidden tab still reports `visible` in the harness.

## TD-005 — Two content scripts bridged by `window.postMessage`

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** The pipeline must live in the MAIN world (TD-001), which has no
  extension APIs; storage, commands and the popup are only reachable from the
  ISOLATED world.
- **Decision:** `page.js` (MAIN) owns media; `content.js` (ISOLATED) owns
  extension APIs. They exchange small validated messages
  (`src/protocol/bridge.ts`): `config`, `load`, `evict`, `show`, `restore` one
  way, `ready` and `status` the other. Either script may load first; `ready`
  makes the content script resend the configuration.
- **Trust:** The host page can read and forge these messages. It gains nothing
  it does not already control (it owns the stream it requested). The content
  script treats everything from the page as untrusted and only uses it for
  status display and cache bookkeeping.
- **Alternatives:** `CustomEvent`s on `document` (same trust level, no
  transferables); `externally_connectable` messaging from the page to the
  extension (would expose an extension endpoint to the site).

## TD-006 — Metadata in `chrome.storage.local`, image bytes in IndexedDB

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** Media must stay on the device and survive restarts. Content
  scripts cannot open the extension's IndexedDB (they see the host page's
  origin), and `chrome.runtime` messages are JSON-serialised.
- **Decision:**
  - `chrome.storage.local` holds one versioned state object (settings + meme
    list) written only by extension pages, and one usage-count object written
    only by call tabs. Every reader validates what it reads
    (`src/domain/state.ts`).
  - IndexedDB in the extension origin holds, per meme, the image and a
    thumbnail as `Blob`s.
  - At import the image is scaled down to fit 1280×720 and re-encoded as WebP,
    so what is stored is what gets transmitted and stays small.
  - A call tab asks the service worker for an image; it travels as a base64
    data URL, is decoded by hand (no `fetch`, which the page CSP could veto)
    and reaches the page script as a transferred `ArrayBuffer`.
- **Alternatives:** Everything in `chrome.storage.local` as data URLs (10 MB
  quota unless `unlimitedStorage` is requested); an extension-origin iframe
  inside the call page to read IndexedDB directly (more surface on the host
  page for no gain at these sizes).
- **Consequences:** Metadata and bytes can drift apart (a crash between the two
  writes). Import writes bytes first, delete removes metadata first, so the
  worst case is an orphaned blob, never a meme without its image.

## TD-007 — Keyboard shortcuts are nine fixed slots

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** The Commands API only knows commands declared in the manifest,
  suggests at most four default keys, and offers no way for an extension to set
  a key; the user does that at `chrome://extensions/shortcuts`.
- **Decision:** The manifest declares `restore-camera` and `meme-slot-1` …
  `meme-slot-9`. Defaults: `Alt+Shift+0` restores, `Alt+Shift+1…3` show slots
  1–3. "Assigning a shortcut" in the interface means placing a meme in a slot.
  A new meme takes the first free slot. The interface shows each slot's actual
  key from `chrome.commands.getAll()` and links to Chrome's shortcut page.
- **Alternatives:** A `keydown` listener in the call page (lower latency, free
  key choice, but only works while the call tab has focus and collides with the
  page's own shortcuts). Possible later as an addition, not a replacement.
- **Consequences:** Slots 4–9 have no key until the user sets one. A key press
  wakes the service worker if it was idle; that start-up time is **not
  measured** and is outside the 8–48 ms figure of TD-002.

## TD-008 — The enable switch applies at the next camera start

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** The switch must be a real kill switch for troubleshooting, but a
  track already handed to the page cannot be exchanged underneath it.
- **Decision:** Off means new camera requests are passed through untouched
  (**measured:** the page receives the browser's own track object) and any
  meme on screen is taken down at once. Tracks already routed through MemeCam
  keep passing the camera through. Turning it back on re-arms those tracks
  immediately; a camera started while off needs to be toggled in the call. A
  camera request waits up to one second to learn the setting and otherwise
  passes through.

## TD-009 — Images are added on a full-tab page, not in the popup

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** An action popup closes when it loses focus, and a native file
  dialog takes focus; the selection can be lost with the popup. This was not
  tested on this machine, it is a known hazard of popups.
- **Decision:** The popup is a soundboard (status, restore, grid, duration,
  on/off). Adding, renaming, deleting and slot assignment happen on
  `library.html`, opened in a tab, which also accepts drag and drop.

## TD-010 — Preload shortcut memes and favourites, only during a call

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** A key press must not wait for an image to be fetched and
  decoded, but a decoded 1280×720 image costs about 3.7 MB.
- **Decision:** Once a camera track is live, the content script sends the page
  up to 12 images: memes on a slot first, then the most used, then the newest
  (`selectPreloadIds`). Others are sent on first use and dropped again once off
  screen. Nothing is decoded on a call site's landing page.

## TD-011 — End-to-end tests run against a local page under the production URL pattern

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** A local preview does not prove what other participants receive,
  and tests must not touch the network or a real account.
- **Decision:** Playwright loads the built extension into Chrome for Testing
  and answers `https://meet.google.com/**` locally with a harness page, so the
  production manifest is tested unmodified. The harness sends the stream
  through a loopback `RTCPeerConnection` pair and samples decoded pixels at the
  receiving end.
- **Limits, stated plainly:**
  - It is not Google Meet. Meet-specific behaviour is covered only by the
    manual checklist in the README.
  - **Measured:** `getUserMedia({ audio: true })` with Chrome's fake devices
    never resolves on the development machine (headless and headed). The
    harness therefore supplies the microphone as a WebAudio tone beneath
    MemeCam's patch. The tests prove the audio track is passed through
    untouched and keeps flowing; they do not exercise real microphone capture.
  - Real key presses cannot be synthesised for the Commands API. The command
    path is tested by dispatching the command event in the service worker.

## TD-012 — Toolchain choices

- **Status:** Accepted · **Date:** 2026-12-01
- **Decision and reasons:**
  - **TypeScript 6.0**, not 7: `typescript-eslint` 8 requires `<6.1`.
  - **Plain Vite with a three-step build script** (`scripts/build.mjs`), no
    CRXJS: its content-script loader uses dynamic `import()`, which is
    asynchronous and blocked by the host CSP in the MAIN world.
  - **No `@vitejs/plugin-react`:** there is no dev server to hot-reload; Vite's
    built-in transform handles JSX.
  - **No zod:** the house rule ties it to an env module and there is no
    environment to read; storage and messages are validated with hand-written
    guards covered by unit tests.
  - **npm**, the house default for a new TypeScript project.

## TD-013 — `chrome.i18n` with `pt_BR` as default locale and `en` second

- **Status:** Accepted · **Date:** 2026-12-01
- **Decision:** All interface strings come from
  `public/_locales/{pt_BR,en}/messages.json`, kept key-for-key in sync by a
  unit test. `default_locale` is `pt_BR`, following the house rule; a browser
  in any other language than English therefore falls back to Portuguese.
  Changing the fallback is a one-line edit in the manifest.

## TD-014 — A meme needs a live camera

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** Keyboard commands work whether or not the camera is on. With
  the first implementation, a shortcut pressed while the camera was off left
  the meme pending, and it then appeared to everyone the moment the camera was
  turned on; with the **Manual** duration it would have stayed there.
- **Decision:** The page controller ignores a show request when no camera
  track is routed through MemeCam, and returns to "camera" when the last track
  ends. The popup disables its tiles in the same situation.
- **Consequences:** Switching cameras in the call while a meme is up may drop
  the meme (if the app stops the old track before starting the new one). A
  meme cannot be shown with the camera off; that would require presenting a
  camera the app has not asked for, which is out of scope.

---

## Open risks

| #   | Risk                                                                                                                                     | Status / mitigation                                                                        |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| R1  | **Not verified on a real Google Meet call.** Meet may request, clone or process the camera in ways the harness does not.                 | Manual checklist in the README. Must pass before the extension is considered working.      |
| R2  | Chrome removes main-thread `MediaStreamTrackGenerator`.                                                                                  | Feature-detected; fails open. Fallback design noted in TD-002.                             |
| R3  | Meet's own effects (blur, framing, touch-up) process whatever MemeCam outputs, so they also apply to the meme.                           | Expected behaviour; documented. Untested.                                                  |
| R4  | The user's own preview in Meet is mirrored, so text in a meme looks reversed to them while others see it correctly.                      | Documented in the interface and README. To be confirmed on a real call.                    |
| R5  | Service-worker start-up adds latency to a key press after idle.                                                                          | Unmeasured. An in-page key listener (TD-007) is the known remedy.                          |
| R6  | No frames from the camera (hardware mute, stall) means nothing is sent.                                                                  | Backlog: watchdog clock.                                                                   |
| R7  | Background-tab behaviour is not verified automatically.                                                                                  | Manual checklist item.                                                                     |
| R8  | Main-thread jank in the call page delays frames.                                                                                         | Per-frame work is a state check and, while a meme is up, one zero-copy frame construction. |
| R9  | Image re-encoding at import uses the browser's WebP encoder at quality 0.9; fine detail in very large images is reduced to fit 1280×720. | Intentional (TD-006).                                                                      |
