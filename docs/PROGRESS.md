# Progress

Phases are defined in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## Done

- **Phase 0 — Skeleton** (2026-12-01). Toolchain, manifest, build script,
  icons, locales.
- **Phase 1 — Proof of concept** (2026-12-01). Validated in Chrome for Testing
  159 through a WebRTC loopback: image and camera alternate on one track with
  no renegotiation; microphone untouched; camera released on stop; switch
  latency 8–48 ms at 20 fps.

## In progress

- **Phase 2 — Meme library.**

## Next

- Phase 3 — Reaction controls and popup.
- Phase 4 — Hardening and documentation.
- Phase 5 — Validation on a real Google Meet call (needs a person).

## Decisions

Recorded in [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md) (TD-001 … TD-013).

## Backlog

Ideas parked, not scheduled. See also "Later" in the plan.

- Pressing the shortcut of the meme already on screen restores the camera.
- Badge on the toolbar icon while a meme is on air.
- Countdown on the active meme tile.
- Clean up image blobs whose meme no longer exists.
