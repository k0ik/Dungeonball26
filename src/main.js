import { createGame } from './game.js';
import { createEditor } from './editor.js';
import longHall from './levels/long-hall.txt?raw';
import oneKey from './levels/one-key.txt?raw';
import warrens from './levels/warrens.txt?raw';
import crawlspace from './levels/crawlspace.txt?raw';
import gauntlet02 from './levels/gauntlet02.txt?raw';
import theOnion from './levels/the-onion.txt?raw';
import billiards from './levels/billiards.txt?raw';
import babyBilliards from './levels/baby-billiards.txt?raw';
import barrelRun from './levels/barrel-run.txt?raw';
import doubleTap from './levels/double-tap.txt?raw';
import fight from './levels/fight.txt?raw';
import tut01 from './levels/tut01.txt?raw';
import floorIsLava from './levels/floor-is-lava.txt?raw';
import enemytester01 from './levels/enemytester01.txt?raw';
import castleClaude from './levels/castle-claude.txt?raw';
import hazardousMaterials from './levels/hazardous-materials.txt?raw';
import lavaPark from './levels/lava-park.txt?raw';
import icky from './levels/icky.txt?raw';
import sleepyTimes from './levels/sleepy-times.txt?raw';
import precisionPractice from './levels/precision-practice.txt?raw';
import currents from './levels/currents.txt?raw';
import spiderDen from './levels/spider-den.txt?raw';
import tenPin from './levels/ten-pin.txt?raw';
import pinball from './levels/pinball.txt?raw';
import ropeBridges from './levels/rope-bridges.txt?raw';
import graveyard from './levels/graveyard.txt?raw';
import frostHall from './levels/frost-hall.txt?raw';
import sinkholeBog from './levels/sinkhole-bog.txt?raw';
import golemQuarry from './levels/golem-quarry.txt?raw';
import goldRush from './levels/gold-rush.txt?raw';
import barBrawl from './levels/bar-brawl.txt?raw';
import munitionsWorks from './levels/munitions-works.txt?raw';

// The run, in order (design doc: "Levels"). Levels 4 and 5 arrive in M8.
const LEVELS = [
  // The tutorials first, in order (see CLAUDE.md); a level played from the
  // level editor slots in at the current place instead.
  // `message` (optional): shown in a panel at the bottom while you're on the level.
  { id: 'tut01', name: 'Welcome to Dungeonball', text: tut01, message: 'Press on the ball and drag to aim. Release to shoot. Reach the exit.' },
  { id: 'floor-is-lava', name: 'The Floor is Lava', text: floorIsLava, message: 'Be careful! Sometimes full power is dangerous.' },
  { id: 'double-tap', name: 'Double Tap', text: doubleTap, message: 'Knock enemies into walls and hit them again on rebound.' },
  { id: 'fight', name: 'Fight!', text: fight, message: 'Knock enemies into each other!' },
  { id: 'barrel-run', name: 'Barrel Run', text: barrelRun, message: 'Break barrels open to find health potions, shields and more.' },
  { id: 'ten-pin', name: 'Ten Pin', text: tenPin },
  { id: 'pinball', name: 'Pinball', text: pinball },
  { id: 'rope-bridges', name: 'Rope Bridges', text: ropeBridges },
  { id: 'graveyard', name: 'Graveyard', text: graveyard },
  { id: 'frost-hall', name: 'Frost Hall', text: frostHall },
  { id: 'sinkhole-bog', name: 'Sinkhole Bog', text: sinkholeBog },
  { id: 'golem-quarry', name: 'Golem Quarry', text: golemQuarry },
  { id: 'gold-rush', name: 'Gold Rush', text: goldRush },
  { id: 'bar-brawl', name: 'Bar Brawl', text: barBrawl },
  { id: 'munitions-works', name: 'Munitions Works', text: munitionsWorks },
  { id: 'spider-den', name: 'Spider Den', text: spiderDen },
  { id: 'currents', name: 'Currents', text: currents },
  { id: 'baby-billiards', name: 'Baby Billiards', text: babyBilliards },
  { id: 'billiards', name: 'Billiards', text: billiards },
  { id: 'long-hall', name: 'Long Hall', text: longHall },
  { id: 'one-key', name: 'One Key', text: oneKey },
  { id: 'warrens', name: 'Warrens', text: warrens },
  { id: 'gauntlet02', name: 'The Gauntlet', text: gauntlet02 },
  { id: 'enemytester01', name: 'The Hallway', text: enemytester01 },
  { id: 'the-onion', name: 'The Onion', text: theOnion },
  { id: 'crawlspace', name: 'Crawlspace', text: crawlspace },
  { id: 'castle-claude', name: 'Castle Claude', text: castleClaude },
  { id: 'hazardous-materials', name: 'Hazardous Materials', text: hazardousMaterials },
  { id: 'lava-park', name: 'Lava Park', text: lavaPark },
  { id: 'icky', name: 'Icky', text: icky },
  { id: 'sleepy-times', name: 'Sleepy Times', text: sleepyTimes },
  { id: 'precision-practice', name: 'Precision Practice', text: precisionPractice },
];

// Start on a level with the URL hash, e.g. #one-key.
const fromHash = LEVELS.findIndex((l) => `#${l.id}` === location.hash);
// If anything breaks (above all, the browser refusing to start WebGL), say so
// on screen instead of leaving a blank page, so it can be reported.
function showFatal(err, lost = false) {
  if (document.querySelector('.fatal')) return;
  const box = document.createElement('div');
  box.className = 'fatal';
  const webgl = /webgl|context/i.test(String(err?.message ?? err));
  box.innerHTML = '<strong></strong><p></p><code></code>';
  box.querySelector('strong').textContent = lost ? 'The 3D graphics were switched off' : webgl ? "The game couldn't start its 3D graphics" : 'Something went wrong';
  box.querySelector('p').textContent = lost
    ? 'The browser took the WebGL context away (phones do this when short of memory or when the graphics stall), so the screen went black. Reload the page to carry on, and send a screenshot of this with what had just happened.'
    : webgl
      ? 'Your browser refused to create a WebGL context (this can happen after many reloads). Try reloading the page, or opening it in a new tab.'
      : 'Reload the page to try again. If it keeps happening, send a screenshot of this message.';
  box.querySelector('code').textContent = String(err?.stack ?? err?.message ?? err).split('\n').slice(0, 4).join('\n');
  document.body.appendChild(box);
}
window.addEventListener('error', (e) => showFatal(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => showFatal(e.reason));

try {
  window.game = createGame(document.getElementById('game'), LEVELS, Math.max(0, fromHash));
} catch (err) {
  showFatal(err);
  throw err;
}

// A black screen with no error is the browser taking the WebGL context away:
// say so, with where the game was, instead of leaving it black.
document.querySelector('#game canvas')?.addEventListener('webglcontextlost', () => {
  const g = window.game;
  const where = `level ${g.levelDef?.name ?? '?'}, phase ${g.state?.phase ?? '?'}, view ${g.rig?.viewWidth?.toFixed(1) ?? '?'} tiles, pixel ratio ${g.renderer?.getPixelRatio?.().toFixed(2) ?? "?"}`;
  showFatal(new Error(`WebGL context lost (${where})`), true);
});

// The level editor (desktop): E opens the current level in it.
const editor = createEditor({ getLevel: () => window.game.levelDef, onPlay: (def) => window.game.playLevel(def) });
// Finishing a level played from the editor goes back to the editor.
window.game.onTestComplete = () => editor.open();
