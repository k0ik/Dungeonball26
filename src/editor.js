// Visual level editor (design doc: To-do, "Visual level editor"), step 1:
// a flat top-down grid you paint tiles onto, with the level's real rounded
// wall outline drawn live (the game's own wall geometry). Desktop only.
//
// The level is kept as the same text grid the game reads (src/level.js), one
// character per tile, with curviness held separately and written into the
// top-left corner. Press E in the game (or Close here) to go back and forth;
// Play loads the grid into the game as it stands. Saving comes later; until
// then, Copy text gives the grid to paste into src/levels/.

import { CONFIG } from './config.js';
import { parseLevel, SPECIES, LEVELLESS, THEME_IDS } from './level.js';
import { loopPolygons } from './wallGeometry.js';

const C = CONFIG.colors;
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

// The palette: a tool per tile character.
const TOOLS = [
  { ch: '#', name: 'Wall' },
  { ch: '.', name: 'Floor' },
  { ch: 'S', name: 'Start' },
  { ch: 'X', name: 'Exit' },
  { ch: '*', name: 'Coin' },
  { ch: 'O', name: 'Barrel' },
  { ch: 'E', name: 'Red barrel' },
  { ch: 'C', name: 'Chest' },
  { ch: '+', name: 'Potion' },
  { ch: '/', name: 'Sword' },
  { ch: ']', name: 'Shield' },
  // Enemies, one tool per species: click a placed one with its own tool to
  // raise its level (5 wraps round to 1).
  { ch: '1', name: 'Enemy' },
  { ch: 'i', name: 'Ice ball' },
  { ch: 'l', name: 'Sticky Icky' },
  { ch: 'p', name: 'Rubber' },
  { ch: 'm', name: 'Brute' },
  { ch: 'g', name: 'Golem' },
  { ch: 'j', name: 'Jekyll' },
  { ch: 'h', name: 'Ghost' },
  { ch: 't', name: 'Tarantula' },
  { ch: 'e', name: 'All-Seeing Eye' },
  { ch: 'L', name: 'Lava Golem' },
  { ch: 'd', name: 'Bomb' },
  { ch: 'D', name: 'Dummy' },
  { ch: '$', name: 'Gold ball' },
  { ch: 'r', name: 'Red key' },
  { ch: 'b', name: 'Blue key' },
  { ch: 'y', name: 'Yellow key' },
  { ch: 'R', name: 'Red door' },
  { ch: 'B', name: 'Blue door' },
  { ch: 'Y', name: 'Yellow door' },
  { ch: '=', name: 'Half wall' },
  { ch: '_', name: 'Pit' },
  { ch: '~', name: 'Lava' },
  { ch: 'u', name: 'Divot' },
  { ch: 'n', name: 'Bump' },
  { ch: '^', name: 'Arrow north' },
  { ch: 'v', name: 'Arrow south' },
  { ch: '<', name: 'Arrow west' },
  { ch: '>', name: 'Arrow east' },
  { ch: '@', name: 'Blue portal' },
  { ch: '&', name: 'Green portal' },
];

const SIZES = { small: [9, 12], medium: [13, 20], large: [17, 30], square: [15, 15] };
const MIN_SIZE = 5; // tiles, walls included
const MAX_SIZE = 60;
const DEFAULT_CURVE = 3;
const KEY_HEX = { r: C.keys.red, b: C.keys.blue, y: C.keys.yellow, R: C.keys.red, B: C.keys.blue, Y: C.keys.yellow };

/** A species letter whose enemy has a level (not a Golem or Bomb). */
const levelled = (ch) => SPECIES[ch] && !LEVELLESS.includes(SPECIES[ch]);
const isDigit = (ch) => ch >= '1' && ch <= '5';

/** Text grid -> { grid: rows of chars, curve, levels: "col,row" -> level of each species enemy above 1, theme }. */
function fromText(text) {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).filter((l) => l.length);
  let given = [];
  let theme = 'dungeon';
  for (;;) {
    const last = lines[lines.length - 1] ?? '';
    if (/^levels:/i.test(last)) given = lines.pop().slice(7).trim().split(/\s+/).map(Number);
    else if (/^theme:/i.test(last)) theme = lines.pop().slice(6).trim().toLowerCase();
    else break;
  }
  let curve = CONFIG.walls.defaultCurve;
  if (/^\d/.test(lines[0])) {
    curve = Number(lines[0][0]);
    lines[0] = '#' + lines[0].slice(1);
  }
  const grid = lines.map((l) => [...l]);
  const levels = new Map();
  grid.forEach((r, row) => r.forEach((ch, col) => {
    if (!levelled(ch)) return;
    const n = given.shift() ?? 1;
    if (n > 1) levels.set(`${col},${row}`, n);
  }));
  return { grid, curve, levels, theme };
}

/** The grid as level text, curviness in the corner, species levels on a line underneath (when any is above 1), then the theme (unless it's the dungeon). */
function toText(grid, curve, levels, theme = 'dungeon') {
  const rows = grid.map((r) => r.join(''));
  rows[0] = String(curve) + rows[0].slice(1);
  const list = [];
  grid.forEach((r, row) => r.forEach((ch, col) => levelled(ch) && list.push(levels.get(`${col},${row}`) ?? 1)));
  const tail = list.some((n) => n > 1) ? `levels: ${list.join(' ')}\n` : '';
  return rows.join('\n') + '\n' + tail + (theme !== 'dungeon' ? `theme: ${theme}\n` : '');
}

function blankGrid(w, h) {
  return Array.from({ length: h }, (_, row) =>
    Array.from({ length: w }, (_, col) => (row === 0 || col === 0 || row === h - 1 || col === w - 1 ? '#' : '.')),
  );
}

export function createEditor({ getLevel, onPlay }) {
  const root = document.createElement('div');
  root.className = 'editor';
  root.hidden = true;
  root.innerHTML = `
    <div class="ed-bar">
      <strong class="ed-title"></strong>
      <span class="ed-group">New: <button data-new="small">Small 9×12</button><button data-new="medium">Medium 13×20</button><button data-new="large">Large 17×30</button><button data-new="square">Square 15×15</button></span>
      <span class="ed-group ed-size" title="Width × height in tiles, outer walls included (${MIN_SIZE} to ${MAX_SIZE})"><input class="ed-w" type="number" min="${MIN_SIZE}" max="${MAX_SIZE}"> × <input class="ed-h" type="number" min="${MIN_SIZE}" max="${MAX_SIZE}"><button data-new="custom">New</button><button class="ed-resize" title="Resize this level, keeping what's on it (anchored at the top left)">Resize</button></span>
      <span class="ed-group">Roundness: <span class="ed-curves"></span></span>
      <span class="ed-group">Theme: <span class="ed-themes"></span></span>
      <span class="ed-spacer"></span>
      <button class="ed-copy">Copy text</button>
      <button class="ed-play primary">Play ▶</button>
      <button class="ed-close" title="Back to the game (E)">Close (E)</button>
    </div>
    <div class="ed-main">
      <div class="ed-palette"></div>
      <div class="ed-stage"><canvas></canvas></div>
    </div>
    <div class="ed-help">Click or drag to paint · click an enemy with its own tool to raise its level · click a tile with its own brush (or right-drag) to erase · the outer wall stays put · E to close (your edits are kept until you Play or start a New level)</div>
    <div class="ed-modal ed-ask" hidden><div><p></p><span class="ed-ask-buttons"><button class="ed-ask-yes primary"></button><button class="ed-ask-no"></button></span></div></div>
    <div class="ed-modal ed-text" hidden><div><p>Level text (copied, if your browser allowed it):</p><textarea readonly></textarea><button class="ed-modal-close">Done</button></div></div>
  `;
  const helpText = root.querySelector('.ed-help').textContent; // (restored after a refused Play's message)
  document.body.appendChild(root);
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const stage = root.querySelector('.ed-stage');

  let grid = blankGrid(...SIZES.medium);
  let curve = DEFAULT_CURVE;
  let theme = 'dungeon'; // the level's look (src/render/themes.js): same tiles, other artwork
  let levels = new Map(); // "col,row" -> level, for species enemies above level 1
  let name = 'New level';
  let id = 'draft';
  let tool = '#';
  let outline = null; // wall polygons from the game's geometry (null: square walls)
  let hover = null;
  let tile = 24; // pixels per tile
  let painting = null; // the character being painted during a drag
  let dirty = false; // changes not yet played (nothing is saved yet)
  let elsewhere = null; // the game's level, when the editor is on a different one

  // --- Palette and bar --------------------------------------------------------
  const palette = root.querySelector('.ed-palette');
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.dataset.ch = t.ch;
    const icon = document.createElement('canvas');
    icon.width = icon.height = 28;
    drawTile(icon.getContext('2d'), t.ch, 0, 0, 28, true);
    b.append(icon, document.createTextNode(t.name));
    b.onclick = () => selectTool(t.ch);
    palette.appendChild(b);
  }
  function selectTool(ch) {
    tool = ch;
    for (const b of palette.children) b.classList.toggle('on', b.dataset.ch === ch);
  }
  selectTool('#');

  const curves = root.querySelector('.ed-curves');
  for (let c = 1; c <= 5; c++) {
    const b = document.createElement('button');
    b.textContent = c;
    b.title = c === 1 ? 'Square corners' : c === 5 ? 'Roundest' : '';
    b.onclick = () => {
      if (curve !== c) dirty = true;
      curve = c;
      refresh();
    };
    curves.appendChild(b);
  }
  const themes = root.querySelector('.ed-themes');
  for (const t of THEME_IDS) {
    const b = document.createElement('button');
    b.dataset.theme = t;
    b.textContent = t[0].toUpperCase() + t.slice(1);
    b.onclick = () => {
      if (theme !== t) dirty = true;
      theme = t;
      refresh();
    };
    themes.appendChild(b);
  }
  for (const b of root.querySelectorAll('[data-new]')) {
    b.onclick = async () => {
      if (dirty && !(await ask(`Start a new level? Your changes to "${name}" haven't been played or saved, and will be lost.`, 'Start a new level', 'Keep editing'))) return;
      dirty = false;
      grid = blankGrid(...(b.dataset.new === 'custom' ? typedSize() : SIZES[b.dataset.new]));
      curve = DEFAULT_CURVE;
      theme = 'dungeon';
      levels = new Map();
      name = 'New level';
      id = 'draft';
      elsewhere = getLevel()?.name ?? null;
      refresh();
    };
  }
  // A typed size (width × height, outer walls included), kept in range.
  const wIn = root.querySelector('.ed-w');
  const hIn = root.querySelector('.ed-h');
  const clampSize = (v, fallback) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(Number(v)) || fallback));
  function typedSize() {
    const w = clampSize(wIn.value, grid[0].length);
    const h = clampSize(hIn.value, grid.length);
    wIn.value = w;
    hIn.value = h;
    return [w, h];
  }
  for (const input of [wIn, hIn]) input.onkeydown = (e) => e.key === 'Enter' && root.querySelector('[data-new="custom"]').click();
  // Resize in place: everything inside the old walls is kept where it is
  // (anchored at the top left); what falls outside the new walls is dropped.
  root.querySelector('.ed-resize').onclick = () => {
    const [w, h] = typedSize();
    if (w === grid[0].length && h === grid.length) return;
    const next = blankGrid(w, h);
    for (let row = 1; row < Math.min(h, grid.length) - 1; row++) {
      for (let col = 1; col < Math.min(w, grid[0].length) - 1; col++) next[row][col] = grid[row][col];
    }
    // (A cell the old outer wall ran through, now inside, is floor.)
    for (const key of [...levels.keys()]) {
      const [col, row] = key.split(',').map(Number);
      if (col >= w - 1 || row >= h - 1) levels.delete(key);
    }
    grid = next;
    dirty = true;
    refresh();
  };
  root.querySelector('.ed-play').onclick = () => {
    // Only a level the game can load: otherwise say why and stay here (a lone portal, no start...).
    try {
      parseLevel(toText(grid, curve, levels, theme), name);
    } catch (err) {
      const help = root.querySelector('.ed-help');
      help.textContent = `Can't play this yet: ${String(err.message).replace(/^[^:]*: /, '')}`;
      help.classList.add('ed-error');
      return;
    }
    dirty = false; // the run now holds these edits
    elsewhere = null;
    close();
    onPlay({ id, name, text: toText(grid, curve, levels, theme) });
  };
  root.querySelector('.ed-close').onclick = () => close();
  const modal = root.querySelector('.ed-text');
  root.querySelector('.ed-copy').onclick = () => {
    const text = toText(grid, curve, levels, theme);
    navigator.clipboard?.writeText(text).catch(() => {});
    modal.querySelector('textarea').value = text;
    modal.hidden = false;
    modal.querySelector('textarea').select();
  };
  modal.querySelector('.ed-modal-close').onclick = () => (modal.hidden = true);

  // A yes/no question in the editor itself: the page may be sandboxed so the
  // browser's confirm() is blocked (it then answers no without asking).
  const askBox = root.querySelector('.ed-ask');
  function ask(message, yes, no) {
    askBox.querySelector('p').textContent = message;
    const yesBtn = askBox.querySelector('.ed-ask-yes');
    const noBtn = askBox.querySelector('.ed-ask-no');
    yesBtn.textContent = yes;
    noBtn.textContent = no;
    askBox.hidden = false;
    return new Promise((resolve) => {
      const done = (answer) => {
        askBox.hidden = true;
        resolve(answer);
      };
      yesBtn.onclick = () => done(true);
      noBtn.onclick = () => done(false);
    });
  }

  // --- Painting ---------------------------------------------------------------
  const cellAt = (e) => {
    const r = canvas.getBoundingClientRect();
    const col = Math.floor((e.clientX - r.left) / tile);
    const row = Math.floor((e.clientY - r.top) / tile);
    return row >= 0 && row < grid.length && col >= 0 && col < grid[0].length ? { col, row } : null;
  };
  const border = ({ col, row }) => row === 0 || col === 0 || row === grid.length - 1 || col === grid[0].length - 1;
  function paint(cell, ch) {
    // (An edit since a refused Play: back to the usual help line.)
    const help = root.querySelector('.ed-help');
    if (help.classList.contains('ed-error')) {
      help.classList.remove('ed-error');
      help.textContent = helpText;
    }
    if (!cell || border(cell) || grid[cell.row][cell.col] === ch) return;
    // Only one start: placing it moves it.
    if (ch === 'S') for (const r of grid) for (let c = 0; c < r.length; c++) if (r[c] === 'S') r[c] = '.';
    grid[cell.row][cell.col] = ch;
    levels.delete(`${cell.col},${cell.row}`);
    dirty = true;
    refresh();
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    const cell = cellAt(e);
    const here = cell && grid[cell.row][cell.col];
    // Clicking an enemy with its own species' tool raises its level (5 wraps
    // round to 1).
    if (e.button !== 2 && cell && !border(cell) && ((tool === '1' && isDigit(here)) || (levelled(tool) && here === tool))) {
      const id = `${cell.col},${cell.row}`;
      if (tool === '1') grid[cell.row][cell.col] = String((Number(here) % 5) + 1);
      else levels.set(id, ((levels.get(id) ?? 1) % 5) + 1);
      dirty = true;
      painting = null;
      refresh();
      return;
    }
    // Clicking a tile with its own brush clears it to floor (a drag that
    // starts there erases the same way); right-click always erases.
    const same = cell && tool !== '.' && here === tool;
    painting = e.button === 2 || same ? '.' : tool;
    canvas.setPointerCapture(e.pointerId);
    paint(cellAt(e), painting);
  });
  canvas.addEventListener('pointermove', (e) => {
    const cell = cellAt(e);
    if (painting && painting !== 'S') paint(cell, painting);
    if (cell?.col !== hover?.col || cell?.row !== hover?.row) {
      hover = cell;
      draw();
    }
  });
  const stop = () => (painting = null);
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    draw();
  });

  // --- Drawing ----------------------------------------------------------------
  /** The rounded wall outline, from the game's own geometry for this grid. */
  function computeOutline() {
    outline = null;
    if (curve <= 1) return;
    try {
      // (A level still being built may be missing a start or a portal's twin: draw its walls anyway.)
      const level = parseLevel(toText(grid, curve, levels, theme), name, { requireStart: false, requirePairs: false });
      if (level.geometry) outline = loopPolygons(level.geometry, (r) => Math.max(4, Math.ceil(r * 12)));
    } catch {
      outline = null; // a grid the loader rejects: fall back to square walls
    }
  }

  function drawTile(g, ch, x, y, s, icon = false, level = 1) {
    const cx = x + s / 2;
    const cy = y + s / 2;
    const circle = (r, fill, stroke) => {
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      if (stroke) {
        g.lineWidth = Math.max(1, s * 0.05);
        g.strokeStyle = stroke;
        g.stroke();
      }
    };
    if (icon) {
      g.fillStyle = hex(C.floorA);
      g.fillRect(x, y, s, s);
    }
    switch (ch) {
      case '#':
        if (icon) {
          g.fillStyle = hex(C.wallTop);
          g.fillRect(x + 2, y + 2, s - 4, s - 4);
        }
        break;
      case 'S':
        circle(s * 0.36, '#e9ecf1', '#1e1f21');
        g.fillStyle = '#1e1f21';
        g.font = `bold ${Math.round(s * 0.42)}px system-ui, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('S', cx, cy + 1);
        break;
      case '=': {
        // A low wall: a wall tile shrunk to a smaller square within the tile.
        const m = s * 0.2;
        g.fillStyle = hex(C.wallTop);
        g.fillRect(x + m, y + m, s - 2 * m, s - 2 * m);
        g.strokeStyle = '#2b2c2f';
        g.lineWidth = 1.5;
        g.strokeRect(x + m, y + m, s - 2 * m, s - 2 * m);
        break;
      }
      case '_':
        g.fillStyle = '#050506';
        g.fillRect(x + 1, y + 1, s - 2, s - 2);
        break;
      case '~':
        g.fillStyle = hex(C.lava);
        g.fillRect(x + 1, y + 1, s - 2, s - 2);
        break;
      case 'u':
        circle(s * 0.38, 'rgba(0,0,0,0.35)', 'rgba(255,255,255,0.25)');
        break;
      case 'n':
        circle(s * 0.38, 'rgba(255,255,255,0.3)', 'rgba(0,0,0,0.35)');
        break;
      case '^':
      case 'v':
      case '<':
      case '>': {
        // An arrow tile: a chevron pointing its way.
        const turn = { '^': 0, '>': Math.PI / 2, v: Math.PI, '<': -Math.PI / 2 }[ch];
        g.save();
        g.translate(x + s / 2, y + s / 2);
        g.rotate(turn);
        g.strokeStyle = hex(CONFIG.render.boost.color);
        g.lineWidth = Math.max(2, s * 0.12);
        for (const dy of [-0.14, 0.16]) {
          g.beginPath();
          g.moveTo(-s * 0.28, (dy + 0.14) * s);
          g.lineTo(0, (dy - 0.14) * s);
          g.lineTo(s * 0.28, (dy + 0.14) * s);
          g.stroke();
        }
        g.restore();
        break;
      }
      case 'X': {
        g.fillStyle = hex(C.exit);
        const r = s * 0.25;
        g.beginPath();
        g.roundRect(x + s * 0.08, y + s * 0.08, s * 0.84, s * 0.84, r);
        g.fill();
        break;
      }
      case '*':
        circle(s * 0.16, hex(C.coin), '#7a5a10');
        break;
      case 'O':
        circle(s * 0.38, hex(C.barrel), '#3a2a12');
        circle(s * 0.24, hex(C.barrelTop));
        break;
      case 'E':
        circle(s * 0.38, hex(C.explosive), '#3a0a0a');
        circle(s * 0.24, hex(C.explosiveTop));
        g.fillStyle = '#3a0a0a';
        g.font = `bold ${Math.round(s * 0.36)}px system-ui, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('!', cx, cy + 1);
        break;
      case 'C':
        g.fillStyle = hex(C.chest);
        g.fillRect(x + s * 0.14, y + s * 0.24, s * 0.72, s * 0.52);
        g.fillStyle = hex(C.chestIron);
        g.fillRect(x + s * 0.14, y + s * 0.44, s * 0.72, s * 0.08);
        g.fillRect(x + s * 0.28, y + s * 0.24, s * 0.08, s * 0.52);
        g.fillRect(x + s * 0.64, y + s * 0.24, s * 0.08, s * 0.52);
        g.fillStyle = hex(C.chestGold);
        g.fillRect(x + s * 0.44, y + s * 0.42, s * 0.12, s * 0.16);
        g.strokeStyle = '#3a2a12';
        g.lineWidth = Math.max(1, s * 0.05);
        g.strokeRect(x + s * 0.14, y + s * 0.24, s * 0.72, s * 0.52);
        break;
      case '1':
      case '2':
      case '3':
      case '4':
      case '5':
        circle(s * 0.4, hex(C.enemy), '#1e1f21');
        g.fillStyle = '#fff';
        g.font = `bold ${Math.round(s * 0.46)}px system-ui, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(icon ? '1' : ch, cx, cy + 1);
        break;
      case 'i':
      case 'l':
      case 'p':
      case 'm':
      case 'g':
      case 'j':
      case 'k':
      case 'h':
      case 't':
      case 'e':
      case 'L':
      case 'D':
      case 'd': {
        // A species enemy: a ball in its own colour, with its level (none for a Golem or Bomb).
        const color = CONFIG.enemy.types[SPECIES[ch]].color;
        circle(s * 0.4, hex(color), '#1e1f21');
        if (levelled(ch)) {
          const lum = (((color >> 16) & 255) * 0.3 + ((color >> 8) & 255) * 0.59 + (color & 255) * 0.11) / 255;
          g.fillStyle = lum > 0.6 ? '#1e1f21' : '#fff';
          g.font = `bold ${Math.round(s * 0.46)}px system-ui, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(String(level), cx, cy + 1);
        }
        break;
      }
      case '$':
        circle(s * 0.4, '#f2c230', '#7a5a10');
        g.fillStyle = '#7a5a10';
        g.font = `bold ${Math.round(s * 0.46)}px system-ui, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('$', cx, cy + 1);
        break;
      case '@':
      case '&': {
        // A portal: a swirl of its colour in a bright ring.
        const col = ch === '@' ? '#3a9bff' : '#6cf02c';
        circle(s * 0.38, '#0d1a2e', col);
        g.strokeStyle = col;
        g.lineWidth = Math.max(1.5, s * 0.07);
        g.beginPath();
        for (let k = 0; k <= 40; k++) {
          const a = k * 0.38;
          const rr = s * 0.3 * (k / 40);
          g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        g.stroke();
        break;
      }
      case '+': {
        // A potion: a red flask with a pale neck.
        g.fillStyle = '#e8e8ee';
        g.fillRect(cx - s * 0.06, cy - s * 0.38, s * 0.12, s * 0.18);
        circle(s * 0.24, '#e0304a', '#6a1020');
        break;
      }
      case '/': {
        // A sword: a steel blade on the diagonal, a gold crossguard.
        g.lineCap = 'round';
        g.strokeStyle = '#d8dde6';
        g.lineWidth = Math.max(2, s * 0.11);
        g.beginPath();
        g.moveTo(x + s * 0.3, y + s * 0.7);
        g.lineTo(x + s * 0.8, y + s * 0.2);
        g.stroke();
        g.strokeStyle = '#e0b040';
        g.beginPath();
        g.moveTo(x + s * 0.2, y + s * 0.6);
        g.lineTo(x + s * 0.4, y + s * 0.8);
        g.stroke();
        g.lineCap = 'butt';
        break;
      }
      case ']': {
        // A shield: a blue heater shape with a pale stripe.
        g.fillStyle = '#2f6fd0';
        g.strokeStyle = '#1e1f21';
        g.lineWidth = Math.max(1, s * 0.05);
        g.beginPath();
        g.moveTo(x + s * 0.22, y + s * 0.2);
        g.lineTo(x + s * 0.78, y + s * 0.2);
        g.lineTo(x + s * 0.78, y + s * 0.5);
        g.quadraticCurveTo(x + s * 0.78, y + s * 0.78, cx, y + s * 0.86);
        g.quadraticCurveTo(x + s * 0.22, y + s * 0.78, x + s * 0.22, y + s * 0.5);
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = '#cfe0f8';
        g.fillRect(cx - s * 0.04, y + s * 0.26, s * 0.08, s * 0.5);
        break;
      }
      case 'r':
      case 'b':
      case 'y': {
        // A key: a ring and a toothed stem.
        const col = hex(KEY_HEX[ch]);
        g.strokeStyle = col;
        g.lineWidth = Math.max(2, s * 0.1);
        g.beginPath();
        g.arc(x + s * 0.34, cy, s * 0.14, 0, Math.PI * 2);
        g.moveTo(x + s * 0.48, cy);
        g.lineTo(x + s * 0.82, cy);
        g.moveTo(x + s * 0.72, cy);
        g.lineTo(x + s * 0.72, cy + s * 0.14);
        g.stroke();
        break;
      }
      case 'R':
      case 'B':
      case 'Y':
        // A door: a slab across the tile in its key's colour.
        g.fillStyle = hex(KEY_HEX[ch]);
        g.fillRect(x + s * 0.06, cy - s * 0.16, s * 0.88, s * 0.32);
        g.strokeStyle = '#1e1f21';
        g.lineWidth = Math.max(1, s * 0.05);
        g.strokeRect(x + s * 0.06, cy - s * 0.16, s * 0.88, s * 0.32);
        break;
    }
  }

  function draw() {
    const rows = grid.length;
    const cols = grid[0].length;
    const W = cols * tile;
    const H = rows * tile;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Floor, then the walls: the rounded outline when there is one (filled
    // even-odd with the level's frame, like the game builds its wall mesh),
    // otherwise one square per wall tile.
    ctx.fillStyle = hex(C.floorA);
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = hex(C.wallTop);
    if (outline) {
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      for (const poly of outline) {
        poly.forEach((p, i) => (i ? ctx.lineTo(p.x * tile, p.z * tile) : ctx.moveTo(p.x * tile, p.z * tile)));
        ctx.closePath();
      }
      ctx.fill('evenodd');
      ctx.strokeStyle = '#2b2c2f';
      ctx.lineWidth = 1.5;
      for (const poly of outline) {
        ctx.beginPath();
        poly.forEach((p, i) => (i ? ctx.lineTo(p.x * tile, p.z * tile) : ctx.moveTo(p.x * tile, p.z * tile)));
        ctx.closePath();
        ctx.stroke();
      }
    } else {
      for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) if (grid[row][col] === '#') ctx.fillRect(col * tile, row * tile, tile, tile);
    }

    // A faint grid, so tiles under a rounded corner still show where they are.
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < cols; c++) {
      ctx.moveTo(c * tile + 0.5, 0);
      ctx.lineTo(c * tile + 0.5, H);
    }
    for (let r = 1; r < rows; r++) {
      ctx.moveTo(0, r * tile + 0.5);
      ctx.lineTo(W, r * tile + 0.5);
    }
    ctx.stroke();
    // Wall tiles that the rounding cut into floor still read as walls: a light hatch.
    if (outline) {
      ctx.fillStyle = 'rgba(181,184,190,0.18)';
      for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) if (grid[row][col] === '#') ctx.fillRect(col * tile + 1, row * tile + 1, tile - 2, tile - 2);
    }

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const ch = grid[row][col];
        if (ch !== '#' && ch !== '.') drawTile(ctx, ch, col * tile, row * tile, tile, false, levels.get(`${col},${row}`) ?? 1);
      }
    }

    if (hover) {
      ctx.globalAlpha = 0.55;
      if (!border(hover)) drawTile(ctx, tool, hover.col * tile, hover.row * tile, tile, tool === '#' || tool === '.');
      ctx.globalAlpha = 1;
      ctx.strokeStyle = border(hover) ? '#ff5a5a' : '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(hover.col * tile + 1, hover.row * tile + 1, tile - 2, tile - 2);
    }
  }

  function layout() {
    const r = stage.getBoundingClientRect();
    tile = Math.max(8, Math.floor(Math.min((r.height - 16) / grid.length, (r.width - 16) / grid[0].length)));
  }

  function refresh() {
    root.querySelector('.ed-title').textContent = elsewhere ? `${name} (the game is on ${elsewhere})` : name;
    for (const b of curves.children) b.classList.toggle('on', Number(b.textContent) === curve);
    for (const b of themes.children) b.classList.toggle('on', b.dataset.theme === theme);
    // The size boxes show the level's size (unless you're typing in them).
    for (const [cls, v] of [['.ed-w', grid[0].length], ['.ed-h', grid.length]]) {
      const input = root.querySelector(cls);
      if (document.activeElement !== input) input.value = v;
    }
    computeOutline();
    layout();
    draw();
  }
  new ResizeObserver(() => !root.hidden && refresh()).observe(stage);

  function load(def) {
    ({ grid, curve, levels, theme } = fromText(def.text));
    name = def.name;
    id = def.id;
    dirty = false;
  }
  async function open() {
    // The editor opens the level the game is on. Unplayed edits to that same
    // level are kept (closing and reopening picks up where you left off);
    // unplayed edits to another level (the game has moved on, say) are only
    // kept if you choose to.
    const def = getLevel();
    if (def && !dirty) load(def);
    root.hidden = false;
    document.body.classList.add('editing');
    if (def && dirty && def.id !== id) {
      elsewhere = def.name;
      refresh();
      const switchTo = await ask(`The game is on "${def.name}", but you have unplayed edits to "${name}".`, `Open "${def.name}" (lose the edits)`, `Keep editing "${name}"`);
      if (switchTo) load(def);
    }
    elsewhere = def && def.id !== id ? def.name : null;
    refresh();
  }
  function close() {
    root.hidden = true;
    modal.hidden = true;
    askBox.hidden = true;
    document.body.classList.remove('editing');
  }

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
    if (e.key === 'e' || e.key === 'E') (root.hidden ? open : close)();
  });

  return {
    open,
    close,
    get isOpen() {
      return !root.hidden;
    },
  };
}
