# ego-browser (vendored)

The TypeScript source of the ego-browser SDK of [ego-lite](https://github.com/citrolabs/ego-lite), MIT License, Copyright (c) 2026 CitroLabs (see `LICENSE`).

- Taken from commit `98d33c9de9d3a3d5dcfe1fe9cea64c8cf0feb29f` (2026-12-24), folder `package/ego-browser`: `src/` without its tests, and `skill-body/SKILL.md`.
- Changed: `src/env.ts` (no `.env` files and no skill folder: only the state folder), `src/clipboard.ts` (the user's clipboard is not touched, so every call throws).
- Added: `index.js` and `index.d.ts` (the entry AceDeck uses, with its types), `acorn.js` (stands in for the `acorn` package, which the SDK needs only to show where a syntax error is), `guide.md` (`SKILL.md` without what AceDeck does not have, and with a preface).
- AceDeck runs it in a worker thread (`src/main/infra/webpageAi/egoWorker.ts`) over its own replacement of the browser part (`src/main/infra/webpageAi/egoBridge.ts`).

To update: copy the files again, repeat the two changes, and run the checks in `docs/dev/procedures.md`.
