# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Docs: one place for each fact

Before you change code, open `docs/dev/README.md` (which doc to read for which task) and read the relevant part. Write a
fact in one place only; when unsure, in the file that a change to it must open.

- A constraint on one declaration: one or two lines in its docstring, with the decision number if there is one (D101).
- Why a decision was made, and the rejected alternatives: `docs/dev/decisions.md`.
- A flow across files, an outside fact, a trap: the feature's doc in `docs/dev/`.
- What the user sees change: `docs/CHANGES.md` (see "Change log maintenance").

When a task changes code, fix the docs it makes wrong in the same task, and run `yarn check:docs`: the paths, code names
and decision numbers in this file, `docs/dev/` and docstrings must exist. When a doc and the code disagree, the code wins.

## Do not harm

- Never touch the installed app or its data. Repo runs use their own folder (`freeter-swh-dev`).
- Never stop the app by process name: the installed app has the same name. Stop only the process you started, by its id.
- Never use a real account in a test.
- This repository is public: no PC paths, accounts or personal names in code, docs, tests or commit messages.
- Whether something irreversible may happen is decided in one gate that every path passes (the AI panel:
  `src/main/infra/webpageAi/gate.ts`). Do not add a path around it.

## Commands

Package manager: **Yarn 1 (Classic)** — do not use npm.

- `yarn dev` — full dev stack (renderer dev server + main watch + Electron + react-devtools). Renderer
  changes are not hot-reloaded (dev server `hot: false`, `liveReload: false`): reload the window (Dev menu → reload).
  Preload is built once at startup, so restart `yarn dev` after preload changes.
- `yarn dev:no-react-devtools` — same without the separate devtools window.
- `yarn prod` then `yarn prod:run` — production build + launch.
- `yarn package` — produce installers via electron-builder (output in `./dist`).
- `yarn test` — run all Jest projects (Main, Renderer, Common, Test Utils).
- `yarn test <path-or-pattern>` — run a subset; pass `-t "<test name>"` to filter by name.
- `yarn test:watch` — watch mode (clears cache first).
- `yarn test:coverage` — coverage via v8 provider.
- `yarn test:typecheck` — tsc --noEmit for all three surfaces in parallel; `:main`/`:renderer`/`:common` run one.
- `yarn lint` — ESLint across src + tests per surface; `yarn lint:<surface>[:fix]` to target one.
- `yarn check:docs` — what the docs name exists.

## Architecture

Electron app split into three TS surfaces, each with its own `tsconfig.json` and `eslint.config.mjs`:

- `src/main/` — Node/Electron main process. Entry: `src/main/index.ts`. Owns windows, menus, tray, global shortcuts,
  file-based data storage, dialogs, child processes.
- `src/renderer/` — browser-side React 19 UI. Entry: `src/renderer/index.tsx` → `init.ts`.
- `src/common/` — code shared by both (state store primitives, IPC channel names, data storage interfaces, helpers).
- `src/renderer/preload/` — built separately (`webpack.preload.config.js`); exposes a minimal `MainApi` to the renderer
  via `contextBridge`. The API is handed out **exactly once** via `getMainApiOnce()` so it cannot be read off `window`.

Path aliases (mirrored in every tsconfig and in `jest.config.js` `moduleNameMapper`):

- `@/*` → the current surface (`src/main/*` or `src/renderer/*`).
- `@common/*` → `src/common/*`.
- In tests: `@tests/*` → `tests/<surface>/*`, `@testscommon/*` → `tests/common/*`, `@utils/*` → `tests/utils/*`.

### Clean-architecture layering (both main and renderer)

Each surface is organized as:

- `base/` — pure domain types/utilities (entities, state shapes, helpers). No I/O.
- `application/interfaces/` — ports (DataStorage, BrowserWindow, AppStore, Registry, …).
- `application/useCases/<feature>/<action>.ts` — each file exports `create<Name>UseCase(deps)` returning a function. Use
  cases are composed via constructor-style DI in `init.ts` (renderer) and `index.ts` (main). Sub-use-cases live under
  `useCases/<feature>/subs/`.
- `infra/` — adapters implementing the interfaces (Electron providers, file storage, IPC glue).
- `data/` — store wiring (renderer: `appStore.ts`, `appStateStorage.ts`; main: `windowStore.ts`).
- `ui/` (renderer only) — React components + hooks + view-model hooks. Components are factories
  (`create<Name>Component({deps})`) so presentation stays DI-friendly and testable.

The renderer `init.ts` is the composition root: it builds the store, instantiates providers and every use case, then
passes them into `createUI`, which wires view-model hooks into component factories.

Add a use case or a port only when it is needed: it decides or combines something, or the real thing cannot run in a test
(OS, network, time). Do not add one that only passes a call on (D94, D102). In main, only `infra/` and `index.ts` import
`electron` (ESLint checks it).

### Main ↔ renderer IPC

- All channels are prefixed `freeter:` (see `src/common/ipc/ipc.ts`).
- Main side: use cases are grouped into controllers under `src/main/controllers/`; `registerControllers` mounts them on
  an `ipcMain` wrapper (`createIpcMain`) that validates sender origin via `createIpcMainEventValidator`.
- Renderer side: infra code under `src/renderer/infra/` calls into the preload-exposed `MainApi`.

### State management

- Zustand (vanilla) wrapped by `src/common/data/store.ts`. The wrapper adds:
  - A `isLoading` flag while persisted state loads.
  - `prepareState` hook (renderer uses `initAppStateWidgets` to hydrate widget settings from the registry).
  - `mergeState` hook (`mergeAppStateWithPersistentAppState`) to combine disk state with defaults — persistent state is
    a *subset* of runtime state.
  - Auto-save via `stateStorage.saveState` on every `set` that changes the state.
- Entity collections/lists live in `src/renderer/base/state/entities.ts` with typed actions in `base/state/actions/`.
- The product is named **AceDeck** (formerly Freeter-SWH, forked from Freeter). Internal identifiers keep the old name
  on purpose (`freeter-swh` data folder, `--freeter-*` CSS variables, `freeter:` IPC prefix, `appId`): see
  `docs/dev/decisions.md` D86 before renaming any of them.
- App data is persisted under `<appData>/freeter-swh/freeter-data` for the installed app and
  `<appData>/freeter-swh-dev/freeter-data` for repo runs (`yarn dev`, `yarn prod:run`); per-widget data under
  `<that folder>/widgets/<widgetId>` (see `userDataDirName` in `src/main/base/userDataDir.ts`).

### Widgets

Widgets are the user-visible units placed into workflows.

- Each widget lives in `src/renderer/widgets/<name>/` with (at minimum) `index.ts`, `widget.tsx`, `settings.tsx`,
  `icons/`. Optional: `actionBar.ts`, `actions.ts`, `contextMenu.ts`, `widget.module.scss`.
- `src/renderer/widgets/_template/` is the reference scaffold — copy it when creating a new widget type.
- Registration: add the default export to the list in `src/renderer/widgets/index.ts`. The `registry`
  (`src/renderer/registry/registry.ts`) feeds these types into the store at startup via
  `entityStateActions.widgetTypes.setAll`. Also add the type id to `palette.widgetTypeIds` in `createUiState`
  (`src/renderer/base/state/ui.ts`), or the widget never shows in Add Widget; `tests/renderer/widgets/registry.spec.ts`
  catches a missing id. Full steps: `docs/dev/procedures.md`.
- A `WidgetType` declares `id`, `name`, `icon`, `minSize`, `description`, `createSettingsState`, `settingsEditorComp`,
  `widgetComp`, and `requiresApi` (capabilities the main process must grant, e.g. clipboard/shell/terminal). The runtime
  `WidgetApi` is built per-widget by `getWidgetApiUseCase` based on `requiresApi`.

## Testing conventions

- Jest with `@swc/jest`; tests match `**/*.spec.(ts|tsx)`. Four projects run in parallel (Main=node, Renderer=jsdom,
  Common=node, Test Utils=node) — see `jest.config.js`.
- Renderer tests use `@testing-library/react` + `jest-dom` (setup in `tests/renderer/setupTests.ts`).
- The generic fixture factory `makeFixture` lives in `tests/utils/` (aliased as `@utils/*`); domain fixtures live in
  `tests/<surface>/**/fixtures/` (e.g. `tests/renderer/base/fixtures/widget.ts`). Prefer these over ad-hoc object literals.
- Put specs under `tests/<surface>/`, mostly mirroring the source path (`src/renderer/<path>.ts` → `tests/renderer/<path>.spec.ts`);
  UI component specs sit one folder up (`tests/renderer/ui/components/palette.spec.tsx`). Surface-specific helpers go
  there too.

## Verification

A change that touches the screen, focus, a webview or storage is done only when the tests in the real app pass too
(`docs/dev/procedures.md`). Run tests that send keys only on a separate Windows desktop: on the user's desktop they take
the focus. A test deletes the folder it made, and no other.

Run heavy work (the full test suite, a build, the tests in the real app) one at a time, through the machine's shared lock
if it has one, and leave cores free. A timeout while the CPU is full is neither a failure nor a pass.

## Style

TypeScript with strict types, no `any`. ESLint enforces the rest (single quotes, `max-len: 160`, unused args start with
`_`): run `yarn lint:<surface>:fix`. Mark a `catch` left empty on purpose with `// eslint-disable-next-line no-empty`.

## Change log maintenance

This fork tracks user-visible changes (features, behavior shifts, UX-affecting refactors) in `docs/CHANGES.md` — it's
the single source of truth for "what differs from upstream". `README.ko.md` (the Korean README) carries a **one-liner
mirror** of the same list so visitors see the fork's value at a glance. `README.md` is the English README that GitHub
shows first; its "Highlights" list groups the main features and is not a per-entry mirror.

**When a feature addition or behavior change completes**, update **both** files before reporting the task done:

### `docs/CHANGES.md` — full entry

Append a new numbered section:

- Header: `## N. <짧은 제목> *(YYYY-MM-DD)*` — continue the running number from the last entry. Date is the
  first-introduction date (commit that brought the feature in); follow-up tweaks don't update it.
- Write only what the user sees: what changed, when it kicks in, and why. No architecture and no list of changed files:
  those, and the traps, go to `docs/dev/`. Older entries still hold both: do not rewrite them for this.
- Write in Korean, matching the surrounding narrative tone. Tables are fine where they clarify.
- Skip this only for pure bug fixes, refactors with no behavior change, or trivial cleanups. When in doubt, add an
  entry — it's easier to skim later than to reconstruct.

Small tweaks to an existing entry's feature (e.g. format adjustments, follow-up fixes) can be merged into that section
rather than creating a new one.

### `README.ko.md` — one-liner in "이 포크에서 추가한 기능"

Append a single numbered line that matches the CHANGES.md section number 1:1. Keep it to one sentence that lands the
user-visible value, ending with ` *(YYYY-MM-DD)*` to mirror the CHANGES.md date. If you merged into an existing
CHANGES.md entry (follow-up tweak), also update that entry's line in README.ko.md instead of adding a new one (don't bump
the date).

### `README.md` — English "Highlights"

Update the English README only when a change adds or removes something a Highlights bullet names, or a new major
feature deserves its own bullet. Keep the other English sections (OS, installers, build, license) in step with the
Korean README.
