# Architecture

How MemeCam is put together. The reasons behind each choice are in
[TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md), referenced here as TD-nnn.

## The idea in one paragraph

A call app gets its camera from `getUserMedia`. MemeCam patches that function
inside the page and hands the app a stand-in video track instead of the real
one. Camera frames flow through the stand-in untouched until the user fires a
meme; from the next frame on, each camera frame is swapped for a frame of the
image. If the app processes the camera before sending it (a virtual
background, for instance), the swap happens later instead, on a relay of the
track the app hands to WebRTC, so the app's effect never sees the meme. Either
way the app, its `RTCPeerConnection` and the other participants only ever see
one continuous track.

## Execution contexts

A Manifest V3 extension is several isolated programs. MemeCam uses four.

```
┌─ call tab (https://meet.google.com/*) ──────────────────────────────────────┐
│                                                                             │
│  MAIN world: page.js                    ISOLATED world: content.js          │
│  ┌───────────────────────────────┐      ┌───────────────────────────────┐   │
│  │ getUserMedia patch            │      │ reads settings and meme list  │   │
│  │ virtual track (pipeline)      │◄────►│ decides what to preload       │   │
│  │ decoded images, playback      │ post │ relays commands and status    │   │
│  │ no extension APIs             │ Msg  │ no media                      │   │
│  └───────────────────────────────┘      └───────────────┬───────────────┘   │
└─────────────────────────────────────────────────────────┼───────────────────┘
                                             chrome.runtime / chrome.tabs
                    ┌─────────────────────────────────────┼──────────────────┐
                    │                                     │                  │
        ┌───────────┴───────────┐           ┌─────────────┴─────────┐        │
        │ service-worker.js     │           │ popup.html            │        │
        │ keyboard commands     │           │ library.html          │        │
        │ serves image bytes    │           │ React interface       │        │
        │ examples on install   │           │                       │        │
        │ stateless             │           │                       │        │
        └───────────┬───────────┘           └─────────────┬─────────┘        │
                    │                                     │                  │
                    └──────────► IndexedDB (image bytes) ◄┘                  │
                                 chrome.storage.local (settings, meme list) ◄┘
```

| Context               | Source            | Can                                    | Cannot                               |
| --------------------- | ----------------- | -------------------------------------- | ------------------------------------ |
| Page script (MAIN)    | `src/page/`       | patch `getUserMedia`, process video    | call any `chrome.*` API              |
| Content script        | `src/content/`    | use `chrome.storage`, `chrome.runtime` | touch the page's JavaScript objects  |
| Service worker        | `src/background/` | receive commands, use IndexedDB        | keep state (Chrome stops it at will) |
| Popup / library pages | `src/ui/`         | everything an extension page can       | —                                    |

The page script runs under the host page's Content Security Policy, so it uses
no `eval`, no DOM string sinks, no workers and no network (TD-001).

## The video pipeline

The frame-swapping core is `src/page/frame-pipeline.ts`. It is used in two
places (TD-015, TD-017):

| Stage      | Where                                               | Built by                    | Inserts the meme                                   |
| ---------- | --------------------------------------------------- | --------------------------- | -------------------------------------------------- |
| `source`   | on the camera, as it comes out of `getUserMedia`    | `src/page/virtual-track.ts` | always, so the page's own tile shows it            |
| `outgoing` | on the track the page attaches to an `RTCRtpSender` | `src/page/outgoing.ts`      | when the page sends a processed copy of the camera |

```
                 ┌─ source stage ─┐      page's own effect       ┌─ outgoing stage ─┐
real camera ───► │ camera stand-in│ ───► (background, blur…) ───►│ relay            │───► RTCRtpSender
                 └────────────────┘         optional             └──────────────────┘
                   meme goes here                                   and here again,
                   always                                           over whatever the
                                                                    effect made of it
```

With no page effect the stand-in itself is what the page sends: there is no
relay, and the page's preview shows the meme. With an effect, the effect draws
the meme as it draws a person (on Meet: cut out over the background), the
page's own tile shows that version, and the relay replaces it with the whole
meme before it is sent. Where the page's tile is a `<video>` playing the track
it sends, or a `clone()` of it (`src/page/lineage.ts`), `src/page/preview.ts`
points it at the relay for as long as the meme is up, so the tile shows the
whole meme too (TD-016, TD-018).

Each stage is this pipeline, one instance per track:

```
input track (the camera, or the page's processed track)
      │
MediaStreamTrackProcessor.readable          one VideoFrame per input frame
      │
TransformStream ── controller.replace(frame, stage) ──► null: forward the frame
      │                                                 frame: close the input,
      │                                                        forward the meme
MediaStreamTrackGenerator.writable
      │
output track ──► source stage: returned to the page inside the original MediaStream
                 outgoing stage: attached to the sender in place of the page's track
```

- **No clock of its own.** Frames are pulled as the camera delivers them. No
  timer or `requestAnimationFrame` sits in the path, which is what keeps it
  running in a background tab (TD-002, TD-004).
- **Meme frames are cheap.** `src/page/meme-frames.ts` draws the decoded image
  letterboxed onto a canvas once per (meme, frame size) and keeps the resulting
  `VideoFrame`. Every later frame is that picture re-stamped with the camera
  frame's timestamp, which shares pixels instead of copying them.
- **The stand-in impersonates the camera.** Label, settings, capabilities and
  constraints are answered by the real track; `stop()` and `clone()` are
  reference-counted so the camera is released exactly when the page has stopped
  every copy (TD-003).
- **Audio is never touched.** The patch calls the native `getUserMedia` with
  the page's constraints and swaps only the video tracks inside the stream the
  browser returned.
- **The relay is invisible to the page.** `sender.track` still returns the
  page's own track, `enabled` set on that track is mirrored to the relay, and
  screen or tab captures are never relayed (TD-015).
- **It fails open.** Unsupported browser, switched off, or any error while
  wrapping: the page gets the browser's own stream.

`src/page/controller.ts` holds the single playback state shared by all tracks
of the tab and advances the pure state machine in `src/domain/playback.ts`:

```
          show(id, duration)                 restore · deadline reached
camera ─────────────────────► meme(id) ─────────────────────────────► camera
                                 │  ▲         · last camera track ended
                                 └──┘         · switched off · image removed
                             show(other)
```

A meme can only be on air while a camera track is live; a request with the
camera off is ignored rather than armed for later. The controller also decides,
per frame, which stage inserts the meme: the outgoing one while a relay has
carried a frame in the last half second, the source one otherwise.

## Flows

**Camera starts.** Page calls `getUserMedia` → patch calls the native function
→ waits (≤ 1 s) to know whether MemeCam is on → wraps each camera track → page
script reports `liveTracks: 1` → content script starts preloading images
(TD-010).

**Key press.** Chrome raises `commands.onCommand` in the service worker →
`commandToTabCommand` → `chrome.tabs.sendMessage` to every call tab → content
script resolves the slot to a meme, makes sure its image was sent, posts
`show` → page controller waits for the decode (already done if preloaded) and
flips the state → the next frame at the active stage is replaced → status is
reported back and broadcast to any open popup.

**Popup click.** Same as a key press from `chrome.tabs.sendMessage` onwards;
the popup talks to the tabs directly.

**Adding an image.** Library page → `importMeme`: decode, scale to fit
1280×720, encode WebP plus a thumbnail → bytes to IndexedDB → metadata to
`chrome.storage.local` → every context listening to storage sees the new meme
(TD-006).

**First install.** Chrome raises `runtime.onInstalled` (reason `install`) in
the service worker → `installExamples` fetches each picture from
`public/examples/`, normalises it like an upload (`storeImage`) and adds all of
them in one state write, without slots (TD-019). Updates and restarts skip
this.

## Code map and dependency rule

```
src/
  domain/      pure rules: playback state machine, library operations, geometry,
               settings, persisted-state parsing. No browser, no chrome, no clock.
  protocol/    message shapes and validators shared between contexts; command names.
  storage/     chrome.storage.local (state, usage) and IndexedDB (image bytes).
  app/         use cases for extension contexts: import, delete, install the
               examples, talk to call tabs, summarise what is on air.
  page/        MAIN world entry and the video pipeline.
  content/     ISOLATED world entry: the bridge.
  background/  service worker entry.
  ui/          React interface, presenters, i18n wrapper, styles.
e2e/           Playwright tests and the call-page harness.
scripts/       build, icon generation, store zip.
.github/       CI and release workflows (TD-021).
public/        manifest, locales, generated icons, example memes (docs/CREDITS.md).
```

Dependencies point inwards: `ui`, `page`, `content`, `background` → `app`,
`storage`, `protocol` → `domain`. ESLint enforces the two boundaries that would
otherwise only fail at runtime: `src/domain/` may import nothing outside itself
and may not touch browser globals, clocks or randomness; `src/page/` may not
reference `chrome`.

## State

| What                             | Where                            | Written by                                     |
| -------------------------------- | -------------------------------- | ---------------------------------------------- |
| Settings, meme list (versioned)  | `chrome.storage.local`           | popup, library page; service worker at install |
| Usage counts                     | `chrome.storage.local`           | content scripts                                |
| Image and thumbnail blobs        | IndexedDB, extension origin      | library page; service worker at install        |
| Playback, decoded images, tracks | memory of the page script        | page script                                    |
| Key bindings                     | Chrome (`chrome://extensions/…`) | the user, in Chrome                            |

Everything read from storage or from a message is validated before use
(`parseState`, `parseToPage`, `parseTabCommand`, …). The service worker keeps
nothing in memory.

## When things go wrong

| Situation                                       | Behaviour                                                      |
| ----------------------------------------------- | -------------------------------------------------------------- |
| Browser lacks the insertable-streams APIs       | Camera untouched; popup says video cannot be replaced          |
| MemeCam switched off                            | New camera requests untouched; meme on air taken down (TD-008) |
| Error while wrapping a track                    | Page gets the original stream; a warning is logged             |
| Error while building a meme frame               | That frame falls back to the camera; logged once per track     |
| Image missing or undecodable                    | The request is ignored; the camera stays                       |
| Camera turned off or unplugged                  | Stand-in ends like a real track; playback returns to camera    |
| Extension reloaded while a call tab is open     | The tab keeps its last state; popup asks for a tab reload      |
| Call tab opened before the extension was loaded | Popup asks for a tab reload                                    |
| Meme deleted while on air                       | Taken off air at once                                          |

## Room for what is not built

- **Animated sources (GIF, video).** `MemeFrames.frame(id, like)` already
  receives the camera frame whose timestamp it must match. A new source kind
  implements that method by picking the right decoded frame (`ImageDecoder` for
  GIF, `VideoDecoder` for video); the pipeline, controller, bridge and
  interface stay as they are. The media store gains a `kind` field and the
  state version is bumped.
- **Other call sites.** Site knowledge is three lists of URL patterns: the
  manifest's `content_scripts` and `host_permissions`, and
  `CALL_URL_PATTERNS` in `src/app/call-tabs.ts`. Nothing reads Google Meet's
  DOM or internals.

## Tests

| Level      | Tool       | Covers                                                                                      |
| ---------- | ---------- | ------------------------------------------------------------------------------------------- |
| Unit       | Vitest     | domain rules, message validators, presenters, the page controller, locale and manifest sync |
| End-to-end | Playwright | the built extension in Chrome for Testing: pipeline through a WebRTC loopback, full UI flow |
| Manual     | a person   | a real Google Meet call ([checklist](MEET_CHECKLIST.md))                                    |

What the end-to-end level can and cannot claim is spelled out in TD-011.
