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

## In progress

Nothing.

## Next

- **Phase 5 — Validation on a real Google Meet call.** Needs a person and a
  second participant: run the checklist in the README and record any failing
  step here. Until this is done, Meet compatibility is unproven.

## Decisions

Recorded in [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md) (TD-001 … TD-014).

## Known gaps

- Not run on a real Google Meet call (risk R1).
- Real microphone capture, real key presses and background-tab throttling are
  outside what the automated tests can exercise (TD-011).
- Service-worker start-up latency on a key press is unmeasured (risk R5).
- The assumption that a file dialog closes the popup (TD-009) was not tested.

## Backlog

Ideas parked, not scheduled. See also "Later" in the plan.

- Pressing the shortcut of the meme already on screen restores the camera.
- Badge on the toolbar icon while a meme is on air.
- Countdown on the active meme tile.
- Clean up image blobs whose meme no longer exists.
- Keep a meme up across a camera switch.
