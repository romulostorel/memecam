# Implementation plan

MemeCam is a Chrome extension that swaps the webcam feed for a meme during a
call. This plan is the phase ladder; `PROGRESS.md`, kept locally, tracks where
the work stands and [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md) records why
things are built the way they are.

Each phase ends with `npm run ci` green, the end-to-end suite passing and at
least one commit. Anything not listed in a phase is out of that phase.

## Version ladder

- **V1 — MVP (this plan):** still images on Google Meet, nine shortcut slots,
  popup soundboard, local library.
- **V2:** animated sources (GIF, short video), more call sites.
- **V3:** anything needing a network or an account (search, sync). Not planned.

## Phase 0 — Skeleton

Manifest V3 shell, strict TypeScript, Vite build producing ES-module pages and
self-contained content scripts, ESLint with the domain-purity rule, Prettier,
Vitest, Playwright.

**Done when:** `npm run ci` is green and the unpacked `dist/` loads.

## Phase 1 — Proof of concept: the virtual video pipeline

The one question that decides whether the product is possible.

- Feasibility probe of the candidate APIs in a real browser.
- MAIN-world `getUserMedia` patch returning a stand-in track.
- Camera shown through the stand-in; a still image shown on command; camera
  restored; all on one track.
- Stand-in behaves like the camera (label, settings, constraints, stop, clone,
  ended).
- Bridge protocol between page script and content script.

**Done when:** an automated test shows the far end of a WebRTC connection
receiving the image and then the camera again, on the same track, without
renegotiation, with the microphone untouched.

**Cut:** no interface, no library, no persistence beyond what the bridge needs.

## Phase 2 — Meme library

- Import local images: normalise to fit 1280×720, WebP, thumbnail.
- Persist bytes in IndexedDB and metadata in `chrome.storage.local`.
- Library page: grid with thumbnails, rename, delete, slot assignment, drag and
  drop.
- Service worker serves image bytes to call tabs; preload policy.

**Done when:** an image added on the library page survives a browser restart
and can be shown in a call tab.

**Cut:** no GIF animation (first frame only), no editing, no folders, no
import from URLs.

## Phase 3 — Reaction controls and popup

- Popup: transmission status, back-to-camera button, meme grid with shortcut
  indicators, duration selector (3 s, 5 s, 10 s, manual), on/off switch.
- Keyboard commands for nine slots and restore.
- Automatic restore; direct meme-to-meme switching.
- Graceful states: no call open, tab needs reload, camera off, unsupported
  browser, switched off.

**Done when:** an automated test adds an image, shows it from the popup and
from a (dispatched) command, and sees it at the far end; restore and
auto-restore work from the interface.

**Cut:** no side panel, no badge on the toolbar icon, no in-page key listener,
no toggle-on-repeat.

## Phase 4 — Hardening and documentation

- README with build, load-unpacked and manual Meet test instructions.
- Architecture document; decisions and risks up to date.
- Review of permissions, resource release and failure paths.

**Done when:** the documents match the code and the manual checklist is
written.

## Phase 5 — Validation on a real call (needs a person)

Run the manual checklist ([MEET_CHECKLIST.md](MEET_CHECKLIST.md)) on a real
Google Meet call with a second participant. This cannot be automated and nothing before it proves Meet
compatibility.

**Done when:** every checklist item is ticked, or each failure has an entry in
PROGRESS.md.

## Later (not in V1)

Kept here so the architecture leaves room for them; none is started.

- **Animated sources.** `MemeFrames.frame(id, like)` is the seam: a GIF source
  would decode with `ImageDecoder`, a video source with `VideoDecoder` or a
  `<video>` element, and pick the frame for the camera frame's timestamp. The
  pipeline, bridge and storage do not change shape; the media store gains a
  `kind`.
- **More call sites** (Teams, Zoom Web, Discord Web). Add the site's pattern to
  the manifest's `content_scripts` and `host_permissions` and to
  `CALL_URL_PATTERNS`; nothing else names Google Meet.
- **In-page key listener** for lower latency and free key choice (TD-007).
- **Watchdog clock** so a meme survives a stalled camera (TD-004).
- **Side panel** hosting the same interface next to the call.
- **Fit modes** (cover, blurred fill) besides the current letterbox.
