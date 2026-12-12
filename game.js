'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#7e57c2', // J - deep purple
  '#ffb74d', // L - orange
  '#cfd8dc', // 8 - wildcard (tinted blocks)
  '#f06292', // 9 - plus pentomino
  '#4db6ac', // 10 - U pentomino
  '#aed581', // 11 - Y pentomino
  '#fff176', // 12 - single block (Tetris reward)
  '#ff8a65', // 13 - hollow 3x3 ring (challenge)
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

// Special pieces (indices 9-13 in COLORS). Pentominoes/ring appear occasionally; the single is a Tetris reward.
const SPECIAL_PIECES = {
  9:  [[0,9,0],[9,9,9],[0,9,0]],                      // + (plus)
  10: [[10,0,10],[10,10,10],[0,0,0]],                 // U
  11: [[0,11,0,0],[11,11,11,11],[0,0,0,0],[0,0,0,0]], // Y
  12: [[12]],                                         // 1x1 single
  13: [[13,13,13],[13,0,13],[13,13,13]],              // hollow 3x3
};
const SINGLE = 12;
const RANDOM_SPECIALS = [9, 10, 11, 13];
const SPECIAL_CHANCE = 0.12;

const LINE_SCORES = [0, 100, 300, 500, 800];
const TSPIN_SCORES = [400, 800, 1200, 1600]; // T-spin with 0..3 lines
const B2B_MULT = 1.5;
const PERFECT_CLEAR_BONUS = 2000;
const EFFECT_MS = 1400;
const FLASH_MS = 250;

// Power-ups: a special single-block piece appears every POWERUP_EVERY lines.
const WILDCARD = 8;
const POWERUP_EVERY = 5;
const FREEZE_MS = 5000;
const POWERUPS = {
  bomb:      { name: 'Bomba',    icon: '💣', color: '#ef5350' },
  lightning: { name: 'Rayo',     icon: '⚡', color: '#fdd835' },
  tint:      { name: 'Tinte',    icon: '🎨', color: '#ab47bc' },
  gravity:   { name: 'Gravedad', icon: '⬇️', color: '#8d6e63' },
  freeze:    { name: 'Congelar', icon: '❄️', color: '#29b6f6' },
};
const POWERUP_KEYS = Object.keys(POWERUPS);

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const powerupEl = document.getElementById('powerup-status');
const comboEl = document.getElementById('combo-status');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeToggle = document.getElementById('theme-toggle');
const THEME_KEY = 'tetris-theme';
let gridColor = '#22222e';

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let pendingPower, pendingSingle, nextPowerAt, freezeLeft;
let combo, backToBack, lastWasRotate, effects, flashLeft, flashColor;
let maxCombo;
let atStart = true; // start screen visible: game not running yet

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function makePiece(type) {
  const shape = SPECIAL_PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function randomPiece() {
  if (Math.random() < SPECIAL_CHANCE)
    return makePiece(RANDOM_SPECIALS[Math.floor(Math.random() * RANDOM_SPECIALS.length)]);
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function powerPiece() {
  const power = POWERUP_KEYS[Math.floor(Math.random() * POWERUP_KEYS.length)];
  const axis = Math.random() < 0.5 ? 'row' : 'col'; // only used by lightning
  return { type: WILDCARD, power, axis, shape: [[WILDCARD]], x: Math.floor(COLS / 2), y: 0 };
}

function inBoard(r, c) {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

function destroyCell(r, c) {
  if (inBoard(r, c) && board[r][c]) {
    board[r][c] = 0;
    score += 10;
  }
}

function applyGravity() {
  for (let c = 0; c < COLS; c++) {
    let write = ROWS - 1;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r][c]) {
        const v = board[r][c];
        board[r][c] = 0;
        board[write][c] = v;
        write--;
      }
    }
  }
}

function applyPowerup(p) {
  const { x, y, power } = p;
  switch (power) {
    case 'bomb': // 3x3 area centered on the landing cell
      for (let r = y - 1; r <= y + 1; r++)
        for (let c = x - 1; c <= x + 1; c++) destroyCell(r, c);
      break;
    case 'lightning': // whole row or whole column
      if (p.axis === 'row') for (let c = 0; c < COLS; c++) destroyCell(y, c);
      else for (let r = 0; r < ROWS; r++) destroyCell(r, x);
      break;
    case 'tint': { // color under the piece (or most common) becomes wildcard
      let target = inBoard(y + 1, x) ? board[y + 1][x] : 0;
      if (!target || target === WILDCARD) {
        const counts = new Array(COLORS.length).fill(0);
        for (const row of board) for (const v of row) if (v && v !== WILDCARD) counts[v]++;
        const max = Math.max(...counts);
        target = max ? counts.indexOf(max) : 0;
      }
      if (target)
        for (let r = 0; r < ROWS; r++)
          for (let c = 0; c < COLS; c++)
            if (board[r][c] === target) board[r][c] = WILDCARD;
      break;
    }
    case 'gravity':
      applyGravity();
      break;
    case 'freeze':
      freezeLeft = FREEZE_MS;
      break;
  }
}

function updatePowerupStatus() {
  if (freezeLeft > 0) {
    powerupEl.textContent = `❄️ Congelado ${(freezeLeft / 1000).toFixed(1)}s`;
  } else if (next && next.power) {
    const info = POWERUPS[next.power];
    const extra = next.power === 'lightning' ? (next.axis === 'row' ? ' (fila)' : ' (columna)') : '';
    powerupEl.textContent = `Siguiente: ${info.icon} ${info.name}${extra}`;
  } else {
    powerupEl.textContent = `Power-up en ${Math.max(0, nextPowerAt - lines)} líneas`;
  }
}

// --- Combo feedback: sounds and floating text ---
let audioCtx = null;
function beep(freq, dur, delay = 0, type = 'square', vol = 0.06) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur);
  } catch (e) {}
}

function playClearSound(cleared, comboStep, special) {
  const base = 330 * Math.pow(1.0595, Math.min(comboStep, 12) * 2); // rises 2 semitones per combo step
  for (let i = 0; i < Math.min(cleared, 4); i++) beep(base * Math.pow(1.25, i), 0.12, i * 0.06);
  if (special) {
    [1, 1.25, 1.5, 2].forEach((m, i) => beep(base * m * 2, 0.18, 0.25 + i * 0.07, 'triangle', 0.08));
  }
}

function addEffect(text, color, size = 26) {
  effects.push({ text, color, size, life: EFFECT_MS });
}

function flash(color) {
  flashLeft = FLASH_MS;
  flashColor = color;
}

function drawEffects() {
  if (flashLeft > 0) {
    ctx.globalAlpha = (flashLeft / FLASH_MS) * 0.35;
    ctx.fillStyle = flashColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  effects.forEach((ef, i) => {
    const t = 1 - ef.life / EFFECT_MS; // 0 -> 1
    const pop = t < 0.15 ? 0.6 + (t / 0.15) * 0.5 : 1.1 - Math.min(0.1, t - 0.15);
    ctx.globalAlpha = Math.min(1, ef.life / 400);
    ctx.font = `bold ${Math.round(ef.size * pop)}px sans-serif`;
    const y = canvas.height * 0.35 + i * 34 - t * 40;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(ef.text, canvas.width / 2, y);
    ctx.fillStyle = ef.color;
    ctx.fillText(ef.text, canvas.width / 2, y);
  });
  ctx.globalAlpha = 1;
}

function updateEffects(dt) {
  if (flashLeft > 0) flashLeft = Math.max(0, flashLeft - dt);
  for (const ef of effects) ef.life -= dt;
  effects = effects.filter(ef => ef.life > 0);
}

function updateComboStatus() {
  const parts = [];
  if (combo >= 2) parts.push(`Combo x${combo}`);
  if (backToBack) parts.push('B2B');
  comboEl.textContent = parts.join(' · ');
}

// T-spin: T piece, last action was a rotation, and at least 3 of the 4 diagonal corners are blocked.
function isTSpin() {
  if (current.type !== 3 || current.power || !lastWasRotate) return false;
  const cx = current.x + 1, cy = current.y + 1;
  let filled = 0;
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const r = cy + dr, c = cx + dc;
    if (c < 0 || c >= COLS || r >= ROWS || (r >= 0 && board[r][c])) filled++;
  }
  return filled >= 3;
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      lastWasRotate = true;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines(tspin) {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      score += board[r].filter(v => v === WILDCARD).length * 50 * level; // wildcard bonus
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (!cleared) {
    if (tspin) { // T-spin with no lines: bonus only, combo chain untouched
      score += TSPIN_SCORES[0] * level;
      addEffect('T-SPIN', '#ba68c8');
      flash('#ba68c8');
      playClearSound(0, combo, true);
      updateHUD();
    } else {
      combo = 0; // chain broken
      updateComboStatus();
    }
    return;
  }

  combo++;
  if (combo > maxCombo) maxCombo = combo;
  const difficult = tspin || cleared >= 4;
  let points = (tspin ? TSPIN_SCORES[Math.min(cleared, 3)] : (LINE_SCORES[cleared] || 0)) * level;
  const b2b = difficult && backToBack;
  if (b2b) points = Math.round(points * B2B_MULT);
  if (difficult) backToBack = true;
  else backToBack = false;
  points *= combo; // consecutive clears: x1, x2, x3...
  score += points;

  lines += cleared;
  level = Math.floor(lines / 10) + 1;
  dropInterval = Math.max(100, 1000 - (level - 1) * 90);
  if (cleared >= 4) pendingSingle = true; // Tetris reward
  if (lines >= nextPowerAt) {
    pendingPower = true;
    nextPowerAt = (Math.floor(lines / POWERUP_EVERY) + 1) * POWERUP_EVERY;
  }

  const perfect = board.every(row => row.every(v => v === 0));
  if (perfect) score += PERFECT_CLEAR_BONUS * level;

  const names = ['', 'SINGLE', 'DOUBLE', 'TRIPLE'];
  if (tspin) addEffect(`T-SPIN ${names[Math.min(cleared, 3)]}`, '#ba68c8');
  else if (cleared >= 4) addEffect('TETRIS!', '#4dd0e1', 32);
  if (b2b) addEffect('BACK-TO-BACK x1.5', '#ffd54f', 22);
  if (combo >= 2) addEffect(`COMBO x${combo}`, '#ff8a65', 22 + Math.min(combo, 8) * 2);
  if (perfect) addEffect(`PERFECT CLEAR! +${(PERFECT_CLEAR_BONUS * level).toLocaleString()}`, '#fff176', 24);
  flash(perfect ? '#fff176' : tspin ? '#ba68c8' : combo >= 2 ? '#ff8a65' : '#ffffff');
  playClearSound(cleared, combo - 1, tspin || b2b || perfect || combo >= 3);
  updateComboStatus();
  updateHUD();
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  if (gy !== current.y) lastWasRotate = false;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    lastWasRotate = false;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  let tspin = false;
  if (current.power) applyPowerup(current);
  else {
    tspin = isTSpin();
    merge();
  }
  lastWasRotate = false;
  clearLines(tspin);
  spawn();
}

function spawn() {
  current = next;
  if (pendingPower) {
    next = powerPiece();
    pendingPower = false;
  } else if (pendingSingle) {
    next = makePiece(SINGLE);
    pendingSingle = false;
  } else {
    next = randomPiece();
  }
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
  updatePowerupStatus();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawPowerBlock(context, x, y, piece, size, alpha) {
  const info = POWERUPS[piece.power];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = info.color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  context.font = `${Math.floor(size * 0.6)}px sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#fff';
  const icon = piece.power === 'lightning' ? (piece.axis === 'row' ? '↔' : '↕') : info.icon;
  context.fillText(icon, x * size + size / 2, y * size + size / 2 + 1);
  context.globalAlpha = 1;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c]) {
        if (current.power) drawPowerBlock(ctx, current.x + c, gy + r, current, BLOCK, 0.3);
        else drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);
      }

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c]) {
        if (current.power) drawPowerBlock(ctx, current.x + c, current.y + r, current, BLOCK);
        else drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
      }

  drawEffects();
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      if (shape[r][c]) {
        if (next.power) drawPowerBlock(nextCtx, offX + c, offY + r, next, NB);
        else drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
      }
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
  showGameOverRecords();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  if (gameOver || paused) return;
  const dt = ts - lastTime;
  lastTime = ts;
  updateEffects(dt);
  if (freezeLeft > 0) {
    // Freeze power-up: gravity is suspended while the timer runs down.
    freezeLeft = Math.max(0, freezeLeft - dt);
    dropAccum = 0;
    updatePowerupStatus();
  } else {
    dropAccum += dt;
  }
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
      lastWasRotate = false;
    } else {
      lockPiece();
      // endGame() ran inside this frame, so cancelAnimationFrame couldn't stop it: don't reschedule.
      if (gameOver) {
        draw();
        return;
      }
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  pendingPower = false;
  pendingSingle = false;
  nextPowerAt = POWERUP_EVERY;
  freezeLeft = 0;
  combo = 0;
  maxCombo = 0;
  backToBack = false;
  lastWasRotate = false;
  effects = [];
  flashLeft = 0;
  flashColor = '#fff';
  updateComboStatus();
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  recordsBox.classList.add('hidden');
  startScreen.classList.add('hidden');
  atStart = false;
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (atStart) {
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); init(); }
    return;
  }
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) { current.x--; lastWasRotate = false; }
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) { current.x++; lastWasRotate = false; }
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  themeToggle.setAttribute('aria-checked', String(theme === 'dark'));
  gridColor = getComputedStyle(document.documentElement).getPropertyValue('--grid').trim() || gridColor;
  if (current) draw();
}

function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (e) {}
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved === 'light' || saved === 'dark' ? saved : (systemDark ? 'dark' : 'light'));
}

themeToggle.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  themeToggle.blur(); // evita que Space/Enter vuelvan a activar el interruptor durante el juego
});

initTheme();

// --- Local records (top 5, best combo, max lines) ---
const RECORDS_KEY = 'tetris-records';
const NAME_KEY = 'tetris-last-name';
const MAX_RECORDS = 5;
const startScreen = document.getElementById('start-screen');
const startTable = document.getElementById('start-records');
const startBtn = document.getElementById('start-btn');
const recordsBox = document.getElementById('records-box');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const saveRecordBtn = document.getElementById('save-record-btn');
const recordsTable = document.getElementById('game-records');
const resetRecordsBtn = document.getElementById('reset-records-btn');

function loadRecords() {
  const rec = { top: [], bestCombo: 0, maxLines: 0 };
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (data && typeof data === 'object') {
      if (Array.isArray(data.top)) {
        rec.top = data.top
          .filter(t => t && typeof t === 'object' && Number.isFinite(t.score))
          .map(t => ({
            name: String(t.name ?? '').slice(0, 12) || 'Anónimo',
            score: t.score,
            lines: Number.isFinite(t.lines) ? t.lines : 0,
            level: Number.isFinite(t.level) ? t.level : 1,
            date: typeof t.date === 'string' ? t.date : '',
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_RECORDS);
      }
      if (Number.isFinite(data.bestCombo)) rec.bestCombo = data.bestCombo;
      if (Number.isFinite(data.maxLines)) rec.maxLines = data.maxLines;
    }
  } catch (e) {}
  return rec;
}

function saveRecords(rec) {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(rec)); } catch (e) {}
}

function qualifies(rec, sc) {
  return sc > 0 && (rec.top.length < MAX_RECORDS || sc > rec.top[rec.top.length - 1].score);
}

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

// Renders the table + stats into container using textContent only (names are user input).
function renderRecords(container, rec, highlight) {
  container.replaceChildren();
  const table = el('table', undefined, 'records-table');
  const head = el('tr');
  ['#', 'Nombre', 'Puntos', 'Líneas'].forEach(h => head.appendChild(el('th', h)));
  table.appendChild(head);
  if (!rec.top.length) {
    const tr = el('tr');
    const td = el('td', 'Sin records todavía');
    td.colSpan = 4;
    tr.appendChild(td);
    table.appendChild(tr);
  }
  rec.top.forEach((t, i) => {
    const tr = el('tr', undefined, t === highlight ? 'record-new' : '');
    [String(i + 1), t.name, t.score.toLocaleString(), String(t.lines)].forEach(v => tr.appendChild(el('td', v)));
    table.appendChild(tr);
  });
  container.appendChild(table);
  container.appendChild(el('p', `Mejor combo: x${rec.bestCombo} · Máx. líneas: ${rec.maxLines}`, 'records-stats'));
}

function resetRecords(rerender) {
  if (!confirm('¿Borrar todos los records?')) return;
  try { localStorage.removeItem(RECORDS_KEY); } catch (e) {}
  rerender();
}

function showGameOverRecords() {
  const rec = loadRecords();
  // best combo / max lines are updated regardless of top-5 qualification
  if (maxCombo > rec.bestCombo) rec.bestCombo = maxCombo;
  if (lines > rec.maxLines) rec.maxLines = lines;
  saveRecords(rec);
  recordsBox.classList.remove('hidden');
  if (qualifies(rec, score)) {
    let last = '';
    try { last = localStorage.getItem(NAME_KEY) || ''; } catch (e) {}
    nameInput.value = last;
    nameForm.classList.remove('hidden');
    resetRecordsBtn.classList.add('hidden');
    recordsTable.replaceChildren();
    nameInput.focus();
  } else {
    nameForm.classList.add('hidden');
    resetRecordsBtn.classList.remove('hidden');
    renderRecords(recordsTable, rec);
  }
}

function submitRecord() {
  if (nameForm.classList.contains('hidden')) return;
  const rec = loadRecords();
  const name = nameInput.value.trim().slice(0, 12) || 'Anónimo';
  try { localStorage.setItem(NAME_KEY, name); } catch (e) {}
  const entry = { name, score, lines, level, date: new Date().toISOString() };
  rec.top.push(entry);
  rec.top.sort((a, b) => b.score - a.score);
  rec.top = rec.top.slice(0, MAX_RECORDS);
  saveRecords(rec);
  nameForm.classList.add('hidden');
  resetRecordsBtn.classList.remove('hidden');
  renderRecords(recordsTable, rec, entry);
}

saveRecordBtn.addEventListener('click', submitRecord);
nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) submitRecord(); } });
startBtn.addEventListener('click', () => { startBtn.blur(); init(); });
resetRecordsBtn.addEventListener('click', () =>
  resetRecords(() => renderRecords(recordsTable, loadRecords())));
document.getElementById('start-reset-btn').addEventListener('click', () =>
  resetRecords(() => renderRecords(startTable, loadRecords())));

// Idle board behind the start screen; the game begins on "Jugar" / Enter.
init();
cancelAnimationFrame(animId);
atStart = true;
overlay.classList.add('hidden');
draw();
renderRecords(startTable, loadRecords());
startScreen.classList.remove('hidden');
