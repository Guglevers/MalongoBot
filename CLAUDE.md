# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

MalongoBot is a **Wails v2** desktop app (Windows only): a Go backend (repo root) plus a React 19 + TypeScript + Vite frontend (`frontend/`), rendered in a WebView2 window. Friends join a room by invite code and share an episode timer over peer-to-peer WebRTC (no server); when an episode ends everyone hears the same sound and the room's logo pops up over the game. The product spec and the decisions behind it are in `docs/SPEC.md`. The UI is in Portuguese and English (`frontend/src/lib/i18n.ts`).

## Commands

Run from the repo root unless noted:

- `wails dev`: live development. Starts the Vite dev server with hot reload and rebuilds the Go side when it changes. A browser-accessible dev server with access to the Go bindings runs at http://localhost:34115.
- `wails build`: production build. Runs `npm run build` in `frontend/` (and `npm install` when `package.json` changed, tracked through `package.json.md5`; both are configured in `wails.json`), then compiles the Go binary to `build/bin/malongoBot.exe`.
- `cd frontend && npm run build`: runs `tsc && vite build`. This is the only type-check in the project.
- `go vet ./...`: Go checks (needs `frontend/dist` to exist, see below).
- `wails generate module`: regenerates the TypeScript bindings for Go methods without running the app.
- `MALONGOBOT_PROFILE=<name>` (env var): runs the app with its own data folder (`%APPDATA%\MalongoBot-<name>`, WebView2 data included) and window title, so two instances on one PC can join the same room for testing.

There is no test suite and no linter configured (no Go tests, no ESLint/Prettier). CI (`.github/workflows/ci.yml`) runs the frontend build and `go vet`/`go build`. Pushing a `v*` tag runs `.github/workflows/release.yml`, which builds the portable exe and the NSIS installer and publishes them on GitHub Releases with a `SHA256SUMS.txt` and the notes from `.github/release-notes.md`, injecting the version with `-ldflags "-X main.Version=..."`. A tag with a suffix (`v0.2.0-beta.1`) becomes a pre-release, and `wails.json`'s `productVersion` gets only the numeric part (the NSIS installer and the Windows version resource reject anything else). Code signing through SignPath is wired in but skipped until the repository variable `SIGNPATH_ORGANIZATION_ID` exists (`docs/SIGNING.md`).

## Architecture

### Go ↔ frontend bridge
- `main.go` opens the data store, creates the window and binds the `App` struct from `app.go`. Exported methods on `App` are code-generated into `frontend/wailsjs/go/main/App.{js,d.ts}` and `models.ts` (by `wails dev`/`wails build`/`wails generate module`). Do not edit those files by hand; change the Go method and regenerate. They are committed so the frontend type-checks in CI.
- `frontend/wailsjs/runtime/` is the Wails JS runtime (events, window, clipboard) and is likewise generated.
- `main.go` embeds `frontend/dist` with `//go:embed all:frontend/dist`, so a plain `go build` fails until the frontend has been built at least once.
- `BackgroundColour` in `main.go` is set to match `--background` in the `.dark` block of `frontend/src/index.css` (to avoid a white flash on load). Keep the two in sync if the theme changes.
- The asset server has a middleware (`App.mediaMiddleware`) that serves stored files at `/media/<sha256>` and the default logo at `/media/default-logo`, so `<img>`/`fetch` load them directly. Uploads go the other way as base64 through bound methods.
- The Go WebView2 loader clears `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`, so Chromium flags set through that variable have no effect.

### Go packages (`internal/`)
- `store`: `%APPDATA%\MalongoBot` holds `settings.json`, `library.json` (the user's sounds and logos, plus the mime type of every stored file) and `media/<sha256>` (content-addressed files, both the user's own and those received from peers). Files are identified by the SHA-256 of their content everywhere, including on the wire.
- `overlay`: the end-of-episode alert, a native Win32 layered window (`WS_EX_LAYERED|TRANSPARENT|NOACTIVATE|TOPMOST`) drawn in Go: logo frames (PNG/JPEG/WebP, or animated GIF) plus a speech bubble rendered with Segoe UI. It never takes focus and shows on the monitor of the foreground window. There is no second WebView.
- `obs`: an HTTP server on `127.0.0.1:<obsPort>` (default 7417, or the next free port of the 10 after it) with OBS Browser Source pages (`/obs/timer`, `/obs/alert`, embedded HTML) fed by Server-Sent Events.
- `assets`: the embedded default logo (the Malongo cat).
- The **alarm** lives in Go (`App.ArmAlarm`): the frontend arms it with the time left; when it fires, Go shows the overlay, notifies OBS and emits `alarm:fired`, which makes the frontend play the sound. It sits in Go because the WebView throttles timers while the app is minimized behind a game.

### Frontend
- Entry point: `src/main.tsx` loads settings and the library, then renders `src/Routes.tsx` (`WelcomeScreen` until a nickname exists, then `ConnectScreen` `/`, `Room` `/Room`, `SoundsScreen` `/Sounds`, `SettingsScreen` `/Settings`). Room panels are in `src/components/room/`.
- Routing uses react-router-dom v7 with **`HashRouter`**. Keep it hash-based: the Wails asset server serves embedded files and does not resolve history-API paths.
- State outside React uses `Observable` + `useValue` (`src/lib/store.ts`, a `useSyncExternalStore` wrapper): `settings$`, `library$`, `session$`, `playing$`.
- **Rooms** (`src/lib/room/`): `session.ts` wraps a Trystero room (`trystero`, Nostr signaling, `appId` `malongobot/v1`, the invite code is both room id and password). Shared state uses Trystero's `makeState` namespaces `timer`, `pool`, `logo`, `meta` (last writer wins, ordered by hybrid logical clock); each participant's nickname and pool sounds are a `makeUserState` `presence`. Files move over a `file` request action, clock samples over `clock`. Pure state transitions (timer phases, shuffle bag, order mode) are in `model.ts`.
- **Connection failures and TURN**: when Trystero reports `peer-connect-failed` (signaling found a peer but WebRTC couldn't connect), the session puts a `connectIssue` in its snapshot and the room shows a warning that leads to the TURN settings. `src/lib/turn.ts` parses the TURN field (several URLs allowed), tests a server by asking it for a relay candidate, and builds Trystero's `turnConfig`, which it leaves out when the username or password is missing (WebRTC throws on a `turn:` URL without credentials). A session keeps the TURN setup it joined with (`turnKey`); changes need a rejoin.
- **Room time** (`clock.ts`): timer deadlines (`endsAt`) are in room time, the local clock plus the median offset to all participants, so the episode ends at the same moment on every PC. Read the timer with `session.now()`, never `Date.now()`.
- **Audio** (`src/lib/audio.ts`) uses Web Audio, not `<audio>` elements: Chromium defers media elements in hidden pages, and the app is minimized when the end sound has to play.
- Path alias `@/` → `frontend/src` (defined in both `vite.config.ts` and `tsconfig.json`). TypeScript uses `moduleResolution: "Bundler"` (Trystero's types rely on package `exports`).
- **Styling**: Tailwind CSS v4 through the `@tailwindcss/vite` plugin. There is no `tailwind.config.*`: theme tokens are CSS variables in `src/index.css` (`:root`, `.dark`, `@theme inline`), including `--brand` (the cat's orange). Dark mode is forced by `class="dark"` on `<html>` in `index.html`.
- **UI components**: shadcn using the `base-nova` style (`components.json`). Components in `src/components/ui/` are built on **`@base-ui/react`**, not Radix, so check Base UI's API for props (e.g. `render` instead of `asChild`; `Slider` takes `value` as an array). Add new components with `npx shadcn add <name>` from `frontend/`. Class merging uses the `cn` npm package (shadcn's drop-in replacement for clsx + tailwind-merge); generated components import it directly from `"cn"`, and `@/lib/utils` re-exports it.
- Icons: `lucide-react`.
- **Outbound connections** are listed in the README's privacy section (PT and EN): Nostr relays, peers, an optional TURN server and the GitHub API for the update check (`src/lib/update.ts`, off when `skipUpdateCheck` is set). Keep that table in sync when adding a connection.
- All user-facing text goes through `t()`/`useT()` with keys in both the `pt` and `en` dictionaries of `src/lib/i18n.ts` (the `en` object is typed against `pt`, so a missing key fails the type-check).
