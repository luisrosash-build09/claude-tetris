# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running

Vanilla HTML/CSS/JS Tetris. No build, no dependencies, no package.json, no tests, no linter. Open `index.html` directly or serve statically (`python -m http.server 8000`) and visit `http://localhost:8000`.

## Architecture

Three files; all game logic lives in `game.js` (single script, no modules, `'use strict'`, global state).

- `index.html` hard-codes element IDs that `game.js` looks up at load (`board`, `next-canvas`, `score`, `lines`, `level`, `overlay`, `overlay-title`, `overlay-score`, `restart-btn`, `theme-toggle`, `pause-menu`, `pause-resume`, `pause-restart`, `pause-controls-btn`, `pause-controls`, `start-level`). Renaming any breaks the script.
- Canvas size is hard-coded in HTML (`300×600` = `COLS×BLOCK` × `ROWS×BLOCK`). Changing `COLS`, `ROWS` or `BLOCK` in `game.js` requires updating the `<canvas>` width/height in `index.html`. The next-piece canvas is `120×120` (4×4 cells at 30px, independent of `BLOCK`).
- Board is a `ROWS×COLS` matrix of `0` or a piece-type index 1–7; the same index is used in `PIECES` and `COLORS` (index 0 is `null` in both).
- Game state is module-level `let` variables, all reset in `init()`, which is also the restart handler.
- Flow: `loop` (requestAnimationFrame) accumulates time into `dropAccum` and gravity-drops or calls `lockPiece` → `merge` → `clearLines` (updates score/level/`dropInterval`) → `spawn` (calls `endGame` if the new piece collides). Input is handled in a single `keydown` listener.
- Pause/game-over cancel the animation frame (`cancelAnimationFrame(animId)`); unpausing restarts `loop` manually and resets `lastTime` to avoid a large dt.
- Rotation: `rotateCW` plus simple horizontal kicks `[0,-1,1,-2,2]` in `tryRotate` (not SRS). There is no counter-clockwise rotation.

- Scoring/combo lives in `clearLines(tspin)`: `combo` counts consecutive locks that cleared lines (multiplier = combo), `backToBack` tracks Tetris/T-spin chains (x1.5), perfect clear adds a flat bonus. T-spin = T piece + `lastWasRotate` + 3-corner rule, checked in `lockPiece` before `merge`. Floating text/flash are drawn by `drawEffects` inside `draw()`; sounds use WebAudio `beep` (no audio files).

- Pause menu: `P`/`Escape` call `togglePause`, which shows/hides the dedicated `#pause-menu` overlay (`#overlay` is game over only). While `paused`, the keydown handler routes keys to `handlePauseMenuKey` (Up/Down move focus, Enter clicks, Left/Right change the level select) and ignores game keys. Closing sets `inputLockUntil` (150 ms) and resets `dropAccum`/`lastTime`. Starting level lives in `startLevel` (localStorage `tetris-start-level`, 1-15); `init()` copies it into `gameStartLevel`, which `clearLines` uses as the minimum level.

## Conventions

- README and UI text are in Spanish; code identifiers are in English.
