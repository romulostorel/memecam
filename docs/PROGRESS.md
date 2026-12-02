# Progress

Phases are defined in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## Done

- **Phase 0 — Skeleton** (2026-12-01). Toolchain, manifest, build script,
  icons, locales.
- **Phase 1 — Proof of concept** (2026-12-01). Validated in Chrome for Testing
  159 through a WebRTC loopback: image and camera alternate on one track with
  no renegotiation; microphone untouched; camera released on stop; switch
  latency 8–48 ms at 20 fps.
- **Phase 2 — Meme library** (2026-12-01). Import with normalisation, IndexedDB
  storage, library page with rename, delete, slot assignment and drag and drop.
  Survives a browser restart (automated).
- **Phase 3 — Reaction controls and popup** (2026-12-01). Status, back to
  camera, grid with key indicators, duration selector, on/off switch, nine
  command slots. Full flow automated from library page to far end.
- **Phase 4 — Hardening and documentation** (2026-12-01). README with the
  manual Meet checklist, architecture, decisions TD-001 … TD-014, risks.
- **Phase 5 — Validation on a real Google Meet call** (2026-12-02). The README
  checklist was completed by the owner with a second participant; no failing
  step was reported. How it got there:
  - 2026-12-01, first run by the project owner: the extension loads, the camera
    is intercepted and a meme is shown. **Failed with a Meet virtual
    background:** Meet cut the meme out and composited it over the background.
  - 2026-12-01: fixed by inserting the meme after the page's own effects
    (TD-015), reproduced and covered in the end-to-end suite. **Not yet rerun
    on Meet.**
  - 2026-12-01: at the owner's request, an attempt to show the meme on the
    user's own tile in that case too, by pointing the page's preview at what
    is sent (TD-016).
  - 2026-12-01, second run on Meet by the owner: **others saw the whole meme;
    the user's own tile showed no meme** (TD-016 did not take effect).
  - 2026-12-01: the meme now also enters at the camera (TD-017), so the tile
    shows it as Meet's background draws it, while others keep getting the
    whole meme. Covered in the end-to-end suite.
  - 2026-12-01, owner: the diagnostic line shows Meet's tile is a mirrored
    `<video>` playing a different track object than the one sent, of the same
    kind and size. Copies made with `clone()` are now recognised (TD-018), so
    the tile should show the whole meme. **Not yet run on Meet.**
  - 2026-12-02, third run on Meet by the owner, background on: **the user's
    own tile shows the whole meme** (TD-018 confirmed).
  - 2026-12-02: checklist completed by the owner with a second participant.
- **Examples on install** (2026-12-02, owner's request). Three CC0 or
  public-domain memes, chosen by the owner from a researched shortlist of 22,
  are added once at install without slots (TD-019, `docs/CREDITS.md`).

## In progress

- **Publishing on the Chrome Web Store** (owner's request, 2026-12-02).
  - Developer account registered (owner).
  - English is the default locale (TD-020).
  - Privacy policy written in `PRIVACY.md` and public with the repository at
    <https://github.com/romulostorel/memecam/blob/main/PRIVACY.md>.
  - CI on GitHub Actions for every push and pull request; a version tag
    publishes a GitHub release with the store zip (TD-021).

## Next

- Store listing text in English and Portuguese, privacy-tab answers (single
  purpose, permission justifications), screenshots and the 440×280 promo tile.
  The owner uploads the zip and submits.

## Decisions

Recorded in [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md) (TD-001 … TD-021).

## Known gaps

- Google Meet behaviour is known only from manual runs (risk R1); rerun the
  [Meet checklist](MEET_CHECKLIST.md) before each release.
- The user's own tile shows the whole meme on Meet only because Meet copies
  its track with `clone()` (TD-018, risk R10). A Meet update could change that;
  the `[MemeCam] self-view diagnostic` line would show it.
- Real microphone capture, real key presses and background-tab throttling are
  outside what the automated tests can exercise (TD-011); the checklist run of
  2026-12-02 covered them by hand.
- Service-worker start-up latency on a key press is unmeasured (risk R5).
- The assumption that a file dialog closes the popup (TD-009) was not tested.

## Backlog

Ideas parked, not scheduled. See also "Later" in the plan.

- Pressing the shortcut of the meme already on screen restores the camera.
- Badge on the toolbar icon while a meme is on air: a confirmation that does
  not depend on the call page's preview.
- Countdown on the active meme tile.
- Clean up image blobs whose meme no longer exists.
- Keep a meme up across a camera switch.
