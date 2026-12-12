# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running

Vanilla HTML/CSS/JS Tetris. No build, no dependencies, no package.json, no tests, no linter. Open `index.html` directly or serve statically (`python -m http.server 8000`) and visit `http://localhost:8000`.

## Architecture

Three files; all game logic lives in `game.js` (single script, no modules, `'use strict'`, global state).

- `index.html` hard-codes element IDs that `game.js` looks up at load (`board`, `next-canvas`, `score`, `lines`, `level`, `overlay`, `overlay-title`, `overlay-score`, `restart-btn`, `theme-toggle`). Renaming any breaks the script.
- Canvas size is hard-coded in HTML (`300×600` = `COLS×BLOCK` × `ROWS×BLOCK`). Changing `COLS`, `ROWS` or `BLOCK` in `game.js` requires updating the `<canvas>` width/height in `index.html`. The next-piece canvas is `120×120` (4×4 cells at 30px, independent of `BLOCK`).
- Board is a `ROWS×COLS` matrix of `0` or a piece-type index 1–7; the same index is used in `PIECES` and `COLORS` (index 0 is `null` in both).
- Game state is module-level `let` variables, all reset in `init()`, which is also the restart handler.
- Flow: `loop` (requestAnimationFrame) accumulates time into `dropAccum` and gravity-drops or calls `lockPiece` → `merge` → `clearLines` (updates score/level/`dropInterval`) → `spawn` (calls `endGame` if the new piece collides). Input is handled in a single `keydown` listener.
- Pause/game-over cancel the animation frame (`cancelAnimationFrame(animId)`); unpausing restarts `loop` manually and resets `lastTime` to avoid a large dt.
- Rotation: `rotateCW` plus simple horizontal kicks `[0,-1,1,-2,2]` in `tryRotate` (not SRS). There is no counter-clockwise rotation.

- Scoring/combo lives in `clearLines(tspin)`: `combo` counts consecutive locks that cleared lines (multiplier = combo), `backToBack` tracks Tetris/T-spin chains (x1.5), perfect clear adds a flat bonus. T-spin = T piece + `lastWasRotate` + 3-corner rule, checked in `lockPiece` before `merge`. Floating text/flash are drawn by `drawEffects` inside `draw()`; sounds use WebAudio `beep` (no audio files).

- Records: `localStorage` key `tetris-records` = `{ top: [{name, score, lines, level, date}] (max 5), bestCombo, maxLines }`; `loadRecords`/`saveRecords` wrap all access in try/catch and sanitize corrupt data. `maxCombo` is per-game state (reset in `init()`, updated where `combo++`). The game does NOT auto-start: at load `init()` runs, the loop is cancelled, `atStart = true` and `#start-screen` is shown; `init()` (Jugar button / Enter / Restart) hides it. `endGame()` calls `showGameOverRecords()`, which fills the extra `#records-box` inside `#overlay` (name form if the score makes the top 5). The `keydown` listener ignores INPUT/TEXTAREA targets. User names are rendered only via `textContent`. IDs added: `start-screen`, `start-records`, `start-btn`, `start-reset-btn`, `records-box`, `name-form`, `name-input`, `save-record-btn`, `game-records`, `reset-records-btn`.

## Conventions

- README and UI text are in Spanish; code identifiers are in English.
