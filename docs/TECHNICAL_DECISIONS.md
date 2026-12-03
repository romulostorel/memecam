# Technical decisions

Numbered records of decisions already made, each with its context, the
alternatives that were weighed and what follows from it. Append new records;
when a decision is replaced, mark the old one `Superseded by TD-xxx` instead of
editing it.

Facts labelled **measured** come from the feasibility probe and the end-to-end
suite, run on Chrome for Testing 159 (macOS, arm64). API presence was also
probed on Google Chrome 158. Nothing labelled measured comes from Google Meet;
what was seen on real Meet calls is attributed and dated, and the README
checklist was completed on one (2026-12-02, see [Open risks](#open-risks)).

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

- **Status:** Accepted; its trust assessment is corrected by TD-022 · **Date:** 2026-12-01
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
- **Amended 2026-12-02:** every state update is a read, a change and a write
  of the whole object, so two in flight could drop each other's change; images
  chosen while others were still being added were lost that way (seen as an
  intermittent end-to-end failure on CI). Updates now hold a Web Lock
  (`navigator.locks`) named after the state key. Extension pages and the
  service worker share one origin, so the lock orders updates across all of
  them. Call tabs write only the usage counts and are not covered.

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
    manual checklist (`docs/MEET_CHECKLIST.md`, in the README until
    2026-12-02).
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

- **Status:** Accepted, amended by TD-020 (`en` is now the default locale) ·
  **Date:** 2026-12-01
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

## TD-015 — Insert the meme after the page's own video effects

- **Status:** Accepted, amended by TD-017 (the camera stand-in no longer lets
  the camera through while a relay is active) · **Date:** 2026-12-01
- **Context:** First run on a real Google Meet call (2026-12-01, by the
  project owner): the interception works, but with a Meet virtual background
  on, the meme was cut out as if it were a person and composited over the
  background. Meet processes the camera track it gets from `getUserMedia` and
  sends the processed track, so a meme inserted at the camera goes through the
  effect too. Risk R3 had anticipated this.
- **Decision:** Add a second insertion point, on the way out. The page script
  patches `RTCPeerConnection.addTrack` / `addTransceiver` and
  `RTCRtpSender.replaceTrack`: when the page attaches a live, camera-like video
  track that is not one of MemeCam's stand-ins, the sender receives a relay of
  it (`src/page/outgoing.ts`, same frame pipeline as TD-002) and the meme is
  swapped in there. While such a relay is carrying frames, the camera stand-in
  lets the camera through, so the page's effect keeps working on the real
  picture; when no relay is active, the meme goes in at the camera stand-in as
  before.
  - The page never sees the relay: `sender.track` returns the page's own
    track, `getStats(track)` is mapped, and `enabled` set on the page's track is
    mirrored, so "camera off by disabling the track" still sends black.
  - Screen and tab captures are never relayed (display surface, or a
    `detail`/`text` content hint).
- **Alternatives:**
  - _Insert at both points always._ Simpler, but feeds memes into the page's
    effect: its segmentation, framing and lighting would adapt to the meme and
    need time to recover on the real picture afterwards, and the preview would
    show a mangled meme.
  - _Replace the `writable` of the page's `MediaStreamTrackGenerator`._ Would
    fix the preview as well, but only for pages that build their effect that
    way, and frames written from a worker would be cloned across realms
    without their originals being closed.
  - _Swap the track inside the page's preview element._ Needs shadowing
    `srcObject` and `MediaStream` mutations; too invasive for a third-party
    page.
- **Consequences:**
  - **Measured (harness):** with a page-side effect, the far end receives the
    whole meme and, after restore, the effect on the camera again; the page's
    own track stays on the sender; no renegotiation. Without the outgoing
    relay the same test fails with the effect painted over the meme.
  - **Verified on Meet** (owner, 2026-12-01, background on): the other
    participants saw the whole meme, so Meet attaches its processed track
    through these methods in the page's top frame.
  - **The page's preview would not show the meme by itself** (it plays the
    page's processed track, upstream of the relay). TD-016 addresses that.
  - Four more prototypes are patched in a third-party page
    (`RTCPeerConnection`, `RTCRtpSender`, the `enabled` setter of
    `MediaStreamTrack`). Each wrapper forwards its arguments untouched and
    falls back to the page's track on any error.
  - The SDP carries the relay's track id, not the page's. A page that matches
    its own track ids against the local description would be confused.
    Unverified for Meet.
  - With an effect on, video crosses the page's main thread twice (stand-in,
    then relay).
  - Tracks attached through the legacy `addStream` are not relayed.

## TD-016 — Point the page's preview at the relay while a meme is up

- **Status:** Accepted, did not take effect on Meet (2026-12-01); kept for
  pages that preview the very track they send · **Date:** 2026-12-01
- **Context:** After TD-015, with a page effect on, others saw the meme but
  the user's own preview kept showing the camera. The owner asked to keep
  seeing the meme on their own tile, as before.
- **Decision:** While a meme is on air and is being inserted on a relay, every
  `<video>` element whose stream contains the relayed track is temporarily
  given a stream with the relay in its place (`src/page/preview.ts`); when the
  camera returns, the element gets its own stream back. `srcObject` is shimmed
  so the page, reading it, still receives the stream it assigned, and a new
  assignment by the page always wins. Elements are looked at again about twice
  a second while the meme is up.
- **Alternatives:**
  - _Also insert at the camera, so the page's effect draws the meme._ That is
    the behaviour first seen on Meet: the preview shows the meme cut out and
    composited, and the effect adapts to a picture that is not a person.
  - _Keep the preview permanently on the relay._ No flicker at show and
    restore, but any stream bookkeeping the page does would silently diverge
    from what its element plays for the whole call instead of a few seconds.
  - _Mutate the page's `MediaStream` in place._ No reload flicker either, but
    the page would find a track it does not know in its own stream and could
    stop the relay instead of its real track.
- **Consequences:**
  - **Measured (harness):** with a page effect on, the page's preview and the
    far end both show the whole meme; afterwards the preview is back on the
    page's processed track, and the page read its own stream from the element
    throughout.
  - **On Meet it did not take effect** (owner's test, 2026-12-01): others saw
    the whole meme, the user's tile kept showing the camera. Meet's tile is
    therefore not a `<video>` playing the very track it sends; how it is
    rendered is unknown. TD-017 makes the tile show the meme regardless.
  - The preview element reloads its stream at show and at restore: a brief
    flicker on the user's own tile, not on what is sent.
  - One more prototype accessor is patched in the page
    (`HTMLMediaElement.prototype.srcObject`).

## TD-017 — With a page effect on, insert the meme at both stages

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** Second run on Meet with TD-015 and TD-016 (owner, 2026-12-01):
  the other participants saw the whole meme, but the user's own tile showed no
  meme at all, so the user had no feedback. The owner wants to see the meme on
  their own tile, as with the very first version.
- **Decision:** While a meme is on air, the camera stand-in carries it too,
  whether or not a relay is active. Whatever Meet renders its tile from, the
  tile is downstream of the camera and shows the meme, drawn through Meet's
  effect (cut out over the background, as in the first version). The relay
  still replaces whatever leaves the effect, so the others get the whole meme.
  Where TD-016 can switch the tile, the user sees the whole meme as well.
- **Alternatives:**
  - _Keep the camera clean and find Meet's tile._ Needs knowledge of Meet's
    DOM or rendering, which this project avoids; also unverifiable from here.
  - _Overlay MemeCam's own element on the tile._ Same coupling to Meet's
    layout, and a new visible element inside a third-party page.
- **Consequences:**
  - **Measured (harness):** with a preview that plays a copy of the sent track
    (which TD-016 cannot recognise), the far end gets the whole meme and the
    preview shows the meme with the page's effect painted on it. With the
    TD-015 rule restored, the same test shows the camera on the preview, which
    is what the owner saw.
  - Meet's effect now processes meme frames, which TD-015 avoided. Its
    segmentation may take a moment to settle on the real picture after the
    camera returns. Not observed; to watch on the next Meet run.
  - Each time a meme goes on air with a relay active, the console logs one
    `[MemeCam] self-view diagnostic` line: the tracks being relayed, every
    `<video>` (size, mirrored, what it plays) and every visible `<canvas>`.
    One such line from Meet tells whether its tile could show the whole meme.

## TD-018 — Recognise clones of the sent track as the self-view

- **Status:** Accepted · **Date:** 2026-12-01
- **Context:** The TD-017 diagnostic line from a real Meet call
  (owner, 2026-12-01, background on):
  `{"previewSwitched":0,"sent":["MediaStreamTrack 1280x720"],"videos":[{"shown":"1027x579","mirrored":true,"paused":false,"plays":["other MediaStreamTrack 1280x720"]}],"canvases":[]}`.
  Meet's tile is a single mirrored `<video>` playing a track of the same kind
  and size as the one it sends, but a different object. TD-016 only
  recognised the exact track being sent, so it skipped the tile.
- **Decision:** Patch `MediaStreamTrack.prototype.clone` to remember each
  copy's source (`src/page/lineage.ts`). The preview switcher treats a track
  whose clone root is the root of a relayed track as a copy of the sent track,
  and points its element at that relay while a meme is up.
- **Alternatives:** _Switch any mirrored `<video>` playing an unknown track
  while a relay is active._ Would also catch copies made without `clone()`,
  but guesses from styling and could switch the wrong element. Not needed on
  Meet (2026-12-02).
- **Consequences:**
  - **Measured (harness):** a preview playing a `clone()` of the sent track
    shows the whole meme and returns to the page's effect afterwards; a
    preview fed by a separate run of the effect still shows the meme as the
    effect draws it (TD-017).
  - **Verified on Meet** (owner, 2026-12-02, background on): the user's own
    tile shows the whole meme, so Meet's tile plays a `clone()` of the sent
    track made on the main thread. If a Meet update changes that, the
    diagnostic line shows `"other …"` for the tile again and the tile falls
    back to the cut-out meme (TD-017).
  - One more prototype method is patched in the page. The wrapper calls the
    native `clone` and only records the pair.

## TD-019 — Ship three public-domain examples, added once at install

- **Status:** Accepted · **Date:** 2026-12-02
- **Context:** A fresh install had an empty library, so nothing could be tried
  before uploading. The owner asked for a few memes inside the extension, but
  wants uploading one's own to remain the way memes are added (owner,
  2026-12-02). Well-known memes belong to someone (a studio's character, an
  unknown photographer's picture), and shipping them means distributing them.
- **Decision:** Three CC0 or public-domain pictures ship in `public/examples/`
  (`src/app/examples.ts`): a llama photograph, Rodin's _The Thinker_ and
  Munch's _The Scream_, picked by the owner from a researched shortlist of 22.
  On `runtime.onInstalled` with reason `install`, the service worker runs them
  through the same normalisation as an upload (`storeImage`) and adds them in
  one state write (`installExamples`), named in the browser's language at that
  moment. They take no shortcut slot (`addExamples`). Sources and licences are
  in `docs/CREDITS.md`; a unit test fails if an example lacks its file, its
  name in either locale, or its credit.
- **Alternatives:**
  - _Give the examples slots 1–3._ The default keys would work at once, but
    the user's first upload would land on slot 4, which has no key.
  - _Ship nine, one per slot._ Same problem, for every slot.
  - _Pre-encode WebP files at build time._ Saves a decode at install, but adds
    a build step and a second path that could drift from the import pipeline.
  - _Add them the first time the popup opens, tracked by a flag in the state._
    Needs a state-shape change for nothing: `onInstalled` already fires once
    per install.
- **Consequences:**
  - **Measured (e2e):** a fresh install lists the three examples, in the
    browser's language and without slots; the first upload gets slot 1; an
    example can be shown on a call.
  - An update or a browser restart never adds them again, so a deleted example
    stays deleted. Reinstalling adds them again, as uninstalling wipes the
    library anyway.
  - The package grows by about 560 KB.
  - The install rewrites the stored state once, a moment after the extension
    starts; an upload made in that same moment could be lost. The end-to-end
    tests wait for the install for this reason.
  - Names are fixed at install, like any meme name: changing the browser's
    language later does not rename them.
  - _The Scream_ relies on PD-Art (a faithful photo of a public-domain
    painting), free in the US and the EU; Brazilian law has no specific rule.
    The other two were released as CC0 by the museum and the photographer.

## TD-020 — English as the default locale for the public release

- **Status:** Accepted · **Date:** 2026-12-02
- **Context:** TD-013 made `pt_BR` the default locale, following the house
  rule, and left the choice for a public release open until publishing. In
  Chrome the default locale is also the fallback: a browser in any language
  other than the two shipped (Spanish, French…) shows the default one.
- **Decision:** `default_locale` is `en` (owner, 2026-12-02), because the
  release is public. Both locales stay complete and in sync, so a browser in
  Portuguese still shows Portuguese.
- **Alternatives:** _Keep `pt_BR`._ Right for a release aimed at Brazil only;
  for a public one it shows Portuguese to everyone whose browser is in a third
  language.
- **Consequences:**
  - One line in the manifest. The unit test that checks the default locale
    has a messages file still holds.
  - Names given at install, the examples' included, still follow the browser's
    language at that moment.

## TD-021 — CI on GitHub Actions; releases built from version tags

- **Status:** Accepted · **Date:** 2026-12-02
- **Context:** The repository became public on GitHub (2026-12-02) and the
  extension is heading for the Chrome Web Store. Until then every check ran
  only on the developer's machine, and the zip for the store had no recipe.
- **Decision:** `.github/workflows/ci.yml` runs `npm run ci` and the end-to-end
  suite on every push to `main` and every pull request, on Ubuntu with Node 22.
  Pushing a `vX.Y.Z` tag runs the same workflow on that commit, checks the tag
  against the manifest version, and publishes a GitHub release carrying
  `memecam-X.Y.Z.zip` from `npm run package`. Uploading to the store stays a
  manual step in the Developer Dashboard. Only GitHub's own actions are used,
  pinned to commit SHAs; the release is made with the runner's `gh`.
- **Alternatives:**
  - _Upload and submit to the store from the workflow_ (Chrome Web Store API v2
    with a service account). Deferred: the listing and privacy answers are
    filled in the dashboard, so the first submission happens there anyway; it
    needs a Google Cloud service account whose key lives in a repository
    secret; and publishing stays an explicit act of the owner (AGENTS.md).
  - _Third-party release or store-upload actions._ More outside code running
    with write access to the repository, for what `gh` already does.
- **Consequences:**
  - The end-to-end suite now runs on Linux as well as macOS.
  - Pinned SHAs do not move by themselves: bump them when GitHub releases a
    new version of an action.
  - Every release needs a version bump in the manifest; a tag that disagrees
    with it fails before anything is published.

## TD-022 — The call page can read the images sent to it; only a tab in a call gets them

- **Status:** Accepted · **Date:** 2026-12-02
- **Context:** TD-005 held that the page gains nothing by reading the bridge,
  since it owns the stream it requested. A review on 2026-12-02 showed this is
  wrong for images. Once a camera is live, the content script sends the page
  script up to 12 images (TD-010), memes never put on air included, and
  `window.postMessage` delivers them to every listener on the page: the page's
  own scripts and the content scripts of any other extension allowed on the
  site. A page script that forges a `status` reporting a live camera gets the
  same images with no camera at all. **Measured** with a throwaway probe
  against the end-to-end harness: a listener in the page received the full
  bytes of the three example images after one forged status. Separately, a
  show request reached every call tab, so a Meet tab with no call was sent the
  image, kept it, and counted a use.
- **Decision:** Accept that the page can read what is sent to its page script:
  the page script has to decode an image in the page's world to draw it, and
  the page can reach anything there. Disclose it in `PRIVACY.md`, the README
  and the library page. Send images only to a tab in a call: the content
  script ignores a show request while its tab reports no live camera, as the
  page script already did (TD-014). Preloading stays as TD-010 decided.
- **Alternatives:**
  - _Preload only memes on a shortcut slot._ Fewer images exposed, but a click
    in the popup on any other meme waits for its image to be fetched and
    decoded. Not chosen for now.
  - _A private channel._ Hand a `MessagePort` between the two content scripts
    at `document_start`, before any page script runs, and keep the native
    `createImageBitmap`, `OffscreenCanvas` and `VideoFrame` from that moment.
    It would hide memes not on air from the page's scripts. Whether a port can
    be handed across worlds that way is untested, and it adds a handshake to a
    script that must stay synchronous. Not built.
- **Consequences:**
  - While a camera is live in a Meet tab, Google Meet's code and other
    extensions allowed on `meet.google.com` can read the images prepared in
    it. MemeCam sends them nowhere. Meme names, slots and usage counts never
    cross the bridge; of the settings, only the on/off switch and the display
    duration do.
  - A page can still forge a live camera and receive the preload, as a status
    from the page's world cannot be authenticated; it gets no more than it
    would with its camera on.
  - **Measured (e2e):** a show request leaves a Meet tab without a camera
    untouched and counts one use; that tab gets its images once its camera
    starts.

---

## Open risks

| #   | Risk                                                                                                                                                                                                                      | Status / mitigation                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | **Behaviour on Google Meet is known only from manual runs**, and a Meet update can change it. First run (2026-12-01): a virtual background mangled the meme (fixed in TD-015 to TD-018, confirmed on Meet by 2026-12-02). | Meet checklist (`docs/MEET_CHECKLIST.md`) completed by the owner with a second participant (2026-12-02), no failing step reported. Rerun it before each release. |
| R2  | Chrome removes main-thread `MediaStreamTrackGenerator`.                                                                                                                                                                   | Feature-detected; fails open. Fallback design noted in TD-002.                                                                                                   |
| R3  | The page's own effects apply to whatever enters at the camera. **Confirmed on Meet (2026-12-01).**                                                                                                                        | TD-015 inserts the meme after them. Depends on the page attaching its processed track through `addTrack`, `addTransceiver` or `replaceTrack`.                    |
| R4  | The user's own preview in Meet is mirrored, so text in a meme looks reversed to them while others see it correctly.                                                                                                       | Documented in the interface and README. To be confirmed on a real call.                                                                                          |
| R5  | Service-worker start-up adds latency to a key press after idle.                                                                                                                                                           | Unmeasured. An in-page key listener (TD-007) is the known remedy.                                                                                                |
| R6  | No frames from the camera (hardware mute, stall) means nothing is sent.                                                                                                                                                   | Backlog: watchdog clock.                                                                                                                                         |
| R7  | Background-tab behaviour is not verified automatically.                                                                                                                                                                   | Manual checklist item (step 11), covered by the run of 2026-12-02.                                                                                               |
| R8  | Main-thread jank in the call page delays frames.                                                                                                                                                                          | Per-frame work is a state check and, while a meme is up, one zero-copy frame construction.                                                                       |
| R9  | Image re-encoding at import uses the browser's WebP encoder at quality 0.9; fine detail in very large images is reduced to fit 1280×720.                                                                                  | Intentional (TD-006).                                                                                                                                            |
| R10 | With a page effect on, the user's tile shows the whole meme only if it plays a `clone()` of the sent track (TD-018); otherwise the cut-out version (TD-017). Confirmed as a clone on Meet (2026-12-02).                   | If a Meet update changes it, the diagnostic line says which (`copy of sent` or `other`).                                                                         |
| R11 | The relay changes the track id in the SDP and adds prototype patches to the page (TD-015).                                                                                                                                | Fail-open wrappers. No problem reported in the Meet runs so far (2026-12-01, 2026-12-02).                                                                        |
| R12 | Scripts of the call page, and other extensions allowed on `meet.google.com`, can read the images sent to a call tab, memes never put on air included (TD-022).                                                            | Accepted and disclosed in `PRIVACY.md`. Images go only to a tab with a live camera. A private channel is noted in TD-022, not built.                             |
