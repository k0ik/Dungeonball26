// Non-positional SFX through THREE.AudioListener / THREE.Audio.
// Most sounds are synthesized placeholders; recorded ones (src/sounds, your
// WAVs) replace them under the same names once they've loaded, so gameplay
// code only ever calls sfx.play(name, volume). A name can hold several
// variants: each play picks one at random. Rolling is different: a loop per
// moving ball, its volume set every frame (sfx.roll).

import * as THREE from 'three';
import { CONFIG } from './config.js';
// Inlined (as data URLs), so the one-file page carries them.
import clack1 from './sounds/clack1.wav?inline';
import clack2 from './sounds/clack2.wav?inline';
import clack3 from './sounds/clack3.wav?inline';
import clack4 from './sounds/clack4.wav?inline';
import clack5 from './sounds/clack5.wav?inline';
import goop1 from './sounds/goop1.wav?inline';
import goop2 from './sounds/goop2.wav?inline';
import goop3 from './sounds/goop3.wav?inline';
// (wall1 to 3, in src/sounds, are set aside for now: walls try the clacks.)
import dodge from './sounds/dodge.wav?inline';
import shield from './sounds/shield.wav?inline';
import swordBreak from './sounds/sword-break.wav?inline';
import swordPickup from './sounds/sword-pickup.wav?inline';
import swordKill from './sounds/sword-kill-01.wav?inline';
// (rolling1, in src/sounds, is set aside for now: trying rolling2.)
import lavaDeath from './sounds/lava-death.wav?inline';
// (pain1 to 4, in src/sounds, are set aside: punches replaced them.)
import punch1 from './sounds/punch1.wav?inline';
import punch2 from './sounds/punch2.wav?inline';
import punch3 from './sounds/punch3.wav?inline';
import punch4 from './sounds/punch4.wav?inline';
import levelEnd from './sounds/level-end.wav?inline';
import goblinDeath1 from './sounds/goblin-death1.wav?inline';
import goblinDeath2 from './sounds/goblin-death2.wav?inline';
import goblinDeath3 from './sounds/goblin-death3.wav?inline';
import goblinAware1 from './sounds/goblin-aware1.wav?inline';
import goblinAware2 from './sounds/goblin-aware2.wav?inline';
import goblinAware3 from './sounds/goblin-aware3.wav?inline';
import playerAttack1 from './sounds/player-attack1.wav?inline';
import playerAttack2 from './sounds/player-attack2.wav?inline';
import playerAttack3 from './sounds/player-attack3.wav?inline';
import goblinHit1 from './sounds/goblin-hit1.wav?inline';
import goblinHit2 from './sounds/goblin-hit2.wav?inline';
import goblinHit3 from './sounds/goblin-hit3.wav?inline';
import ickyAware1 from './sounds/icky-aware1.wav?inline';
import ickyAware2 from './sounds/icky-aware2.wav?inline';
import laffAware1 from './sounds/laff-aware1.wav?inline';
import laffAware2 from './sounds/laff-aware2.wav?inline';
import bruteAware1 from './sounds/brute-aware1.wav?inline';
import bruteAware3 from './sounds/brute-aware3.wav?inline';
import bruteDmg1 from './sounds/brute-dmg-1.wav?inline';
import bruteDmg2 from './sounds/brute-dmg-2.wav?inline';
import bruteDeath from './sounds/brute-death.wav?inline';
import rubberAware1 from './sounds/rubber-aware1.wav?inline';
import rubberAware2 from './sounds/rubber-aware2.wav?inline';
import rubberHit1 from './sounds/rubber-hit1.wav?inline';
import rubberHit2 from './sounds/rubber-hit2.wav?inline';
import rubberHit3 from './sounds/rubber-hit3.wav?inline';
import rubberHit4 from './sounds/rubber-hit4.wav?inline';
import rubberImpact1 from './sounds/rubber-impact1.wav?inline';
import rubberImpact2 from './sounds/rubber-impact2.wav?inline';
import rubberAttack1 from './sounds/rubber-attack1.wav?inline';
import rubberAttack2 from './sounds/rubber-attack2.wav?inline';
import rubberDeath from './sounds/rubber-death.wav?inline';
import shopBuy from './sounds/shop-buy.wav?inline';
import coinPickup from './sounds/coin-pickup.wav?inline';
import barrelHit1 from './sounds/barrel-hit1.wav?inline';
import barrelHit2 from './sounds/barrel-hit2.wav?inline';
import barrelBreak from './sounds/barrel-break.wav?inline';
import ickyHit1 from './sounds/icky-hit1.wav?inline';
import ickyHit2 from './sounds/icky-hit2.wav?inline';
import ickyDeath from './sounds/icky-death.wav?inline';
import rolling2 from './sounds/rolling2.wav?inline';
import rollingIce from './sounds/rolling-ice.wav?inline';
import potion1 from './sounds/potion1.wav?inline';
import rollingBrute from './sounds/rolling-brute.wav?inline';
import rollingDirt from './sounds/rolling-dirt.wav?inline';
import rollingDirtBrute from './sounds/rolling-dirt-brute.wav?inline';
import dirtWall1 from './sounds/dirt-wall1.wav?inline';
import dirtWall2 from './sounds/dirt-wall2.wav?inline';
import dirtWall3 from './sounds/dirt-wall3.wav?inline';
import leech from './sounds/leech.wav?inline';

const PUNCHES = [punch1, punch2, punch3, punch4];
const CLACKS = [clack1, clack2, clack3, clack4, clack5];
// Recorded sounds: name -> its variants. They replace any synth of that name.
const SAMPLES = {
  ball: CLACKS, // two balls meeting
  hit: PUNCHES, // your ball hitting an enemy (a goblin's cry stacks on it; it was the clacks)
  wall: CLACKS, // any ball hitting a wall (trying the clacks; wall1 to 3 were first)
  dirtWall: [dirtWall1, dirtWall2, dirtWall3], // the same in a place of earth (a theme's ground: the Meadow, the Caverns)
  leech: [leech], // Leech in a Jar heals you
  hurt: PUNCHES, // an enemy hitting you, with a clack (game.js); it was a synthesized thud first
  goop: [goop1, goop2, goop3], // a Sticky Icky heaving along
  potion: [potion1], // picking up (and so drinking) a potion, or buying health
  pain: PUNCHES, // an enemy wounded, a goblin aside (it was pain1 to 4, vocal)
  exit: [levelEnd], // you reach the exit tile
  goblinDeath: [goblinDeath1, goblinDeath2, goblinDeath3], // a goblin (the basic enemy) killed
  goblinAware: [goblinAware1, goblinAware2, goblinAware3], // a goblin spots you
  goblinHit: [goblinHit1, goblinHit2, goblinHit3], // a goblin wounded (other enemies: pain)
  ickyAware: [ickyAware1, ickyAware2], // a Sticky Icky spots you
  iceAware: [laffAware1, laffAware2], // an Ice ball spots you (a laugh)
  bruteAware: [bruteAware1, bruteAware3], // a Brute spots you
  bruteHit: [bruteDmg1, bruteDmg2], // a Brute wounded
  bruteDeath: [bruteDeath], // a Brute killed
  rubberAware: [rubberAware1, rubberAware2], // a Rubber spots you
  rubberHit: [rubberHit1, rubberHit2, rubberHit3, rubberHit4], // a Rubber wounded: its ouch...
  rubberImpact: [rubberImpact1, rubberImpact2], // ...with its own rubbery impact in place of the punch (played together)
  rubberAttack: [rubberAttack1, rubberAttack2], // a Rubber launching its lunge at you
  rubberDeath: [rubberDeath], // a Rubber killed
  shopBuy: [shopBuy], // buying from the peddler
  coinPickup: [coinPickup], // rolling over a coin
  barrelHit: [barrelHit1, barrelHit2], // a barrel knocked (cracked, or just bumped)
  barrelBreak: [barrelBreak], // a barrel breaking
  attack: [playerAttack1, playerAttack2, playerAttack3], // your grunt on a strong shot
  ickyHit: [ickyHit1, ickyHit2], // a Sticky Icky wounded
  ickyDeath: [ickyDeath], // a Sticky Icky killed
  lavaDeath: [lavaDeath], // a ball falling into lava
  dodge: [dodge], // Tap Shoes: an enemy passes through you
  shieldBlock: [shield], // your shield takes a hit
  swordBreak: [swordBreak], // your sword breaks as its shot ends
  swordPickup: [swordPickup], // picking up a sword
  swordKill: [swordKill], // a kill made by your sword's hit
};
// Rolling loops: name -> file.
const LOOPS = {
  roll: rolling2,
  rollBrute: rollingBrute, // Brutes
  rollIce: rollingIce, // anyone rolling over an ice puddle
  rollDirt: rollingDirt, // on earth (the Meadow, the Caverns): everyone...
  rollDirtBrute: rollingDirtBrute, // ...but Brutes
};
// Loops whose end doesn't meet their start: this many seconds of the end are
// faded over the start, or they'd click each time round.
const LOOP_BLEND = { rollDirt: 0.08, rollDirtBrute: 0.08 };
// One-shots recorded quieter than the sounds round them (a gain).
const SAMPLE_GAIN = {
  dirtWall: 2.2, // their peaks are 8 to 12 dB under the clacks'
  leech: 2,
};
// A loop recorded quieter than the others is boosted to match (a gain).
const LOOP_GAIN = {
  rollIce: 5, // about 10 dB quieter than rolling2, and a soft hiss: 3 only matched it, and it went unheard
};

const VOICES = 6;

function synth(ctx, seconds, fn) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * rate), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = fn(i / rate);
  return buffer;
}

/** A little melody of sine notes, each `step` seconds long. */
function notes(ctx, freqs, step, volume) {
  return synth(ctx, step * freqs.length + 0.25, (t) => {
    const i = Math.min(freqs.length - 1, Math.floor(t / step));
    const local = t - i * step;
    const env = Math.min(1, local * 60) * Math.exp(-local * (i === freqs.length - 1 ? 5 : 10));
    return Math.sin(2 * Math.PI * freqs[i] * t) * env * volume;
  });
}

const SYNTHS = {
  // Rising three-note chime.
  exit: (ctx) =>
    synth(ctx, 0.6, (t) => {
      const note = t < 0.12 ? 523 : t < 0.24 ? 659 : 784;
      const local = t % 0.12;
      const env = t < 0.24 ? Math.exp(-local * 12) : Math.exp(-(t - 0.24) * 5);
      return Math.sin(2 * Math.PI * note * t) * env * 0.5;
    }),
  // Cue strike: a sharp tip click over a short woody "tock", with a little
  // low body. Lower and drier than the glassy ball-on-ball clack.
  launch: (ctx) =>
    synth(ctx, 0.14, (t) => {
      const click = (Math.random() * 2 - 1) * Math.exp(-t * 900);
      const tock =
        Math.sin(2 * Math.PI * 850 * t) * Math.exp(-t * 55) * 0.6 +
        Math.sin(2 * Math.PI * 1650 * t) * Math.exp(-t * 80) * 0.35 +
        Math.sin(2 * Math.PI * 2900 * t) * Math.exp(-t * 140) * 0.15;
      const body = Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t * 40) * 0.35;
      return (click * 0.5 + tock + body) * 0.75; // peaks just under 1
    }),
  // A knock off a barrel or chest that doesn't crack it (it was the wall
  // sound too, before your recorded walls).
  bump: (ctx) =>
    synth(ctx, 0.12, (t) => {
      const click = (Math.random() * 2 - 1) * Math.exp(-t * 400);
      const body = Math.sin(2 * Math.PI * 170 * t) * Math.exp(-t * 45);
      const ring = Math.sin(2 * Math.PI * 610 * t) * Math.exp(-t * 70) * 0.3;
      return (click * 0.5 + body + ring) * 0.8;
    }),
  // Hero hits an enemy: a punchy, rubbery thock with a pitch drop.
  hit: (ctx) =>
    synth(ctx, 0.18, (t) => {
      const punch = Math.sin(2 * Math.PI * (320 - 900 * t) * t) * Math.exp(-t * 28);
      const smack = (Math.random() * 2 - 1) * Math.exp(-t * 300) * 0.5;
      const knock = Math.sin(2 * Math.PI * 1200 * t) * Math.exp(-t * 90) * 0.3;
      return (punch + smack + knock) * 0.6;
    }),
  // Enemy-on-enemy combo: two quick bright clacks.
  combo: (ctx) =>
    synth(ctx, 0.2, (t) => {
      const clack = (u) =>
        u < 0 ? 0 : (Math.sin(2 * Math.PI * 1500 * u) * 0.6 + Math.sin(2 * Math.PI * 2300 * u) * 0.4) * Math.exp(-u * 70);
      return (clack(t) + clack(t - 0.07) * 0.8) * 0.5;
    }),
  // Enemy defeated: a falling "bloop" with a puff of noise.
  kill: (ctx) =>
    synth(ctx, 0.35, (t) => {
      const bloop = Math.sin(2 * Math.PI * (700 - 1400 * t) * t) * Math.exp(-t * 9);
      const puff = (Math.random() * 2 - 1) * Math.exp(-t * 25) * 0.25;
      return (bloop + puff) * 0.55;
    }),
  // Enemy lunge: a short rising growl-whoosh, so you hear an attack coming.
  lunge: (ctx) =>
    synth(ctx, 0.3, (t) => {
      const env = Math.min(1, t * 20) * Math.exp(-t * 7);
      const growl = Math.sign(Math.sin(2 * Math.PI * (70 + 160 * t) * t)) * 0.25;
      const whoosh = (Math.random() * 2 - 1) * 0.35 * Math.sin(Math.PI * Math.min(1, t / 0.3));
      return (growl + whoosh) * env * 0.8;
    }),
  // You take damage: a heavy thud with a falling buzz.
  hurt: (ctx) =>
    synth(ctx, 0.3, (t) => {
      const thud = Math.sin(2 * Math.PI * (160 - 260 * t) * t) * Math.exp(-t * 16);
      const buzz = Math.sign(Math.sin(2 * Math.PI * (420 - 700 * t) * t)) * Math.exp(-t * 14) * 0.2;
      return (thud + buzz) * 0.7;
    }),
  // Combo kill: a quick bright rising arpeggio.
  comboKill: (ctx) => notes(ctx, [523, 659, 784, 1047], 0.08, 0.45),
  // The artifact spin's tick: a short dry click, like a prize wheel's pointer.
  tick: (ctx) =>
    synth(ctx, 0.05, (t) => {
      const click = (Math.random() * 2 - 1) * Math.exp(-t * 600);
      const knock = Math.sin(2 * Math.PI * 1800 * t) * Math.exp(-t * 120);
      return (click * 0.5 + knock * 0.5) * 0.7;
    }),
  // Knocked out: three falling notes.
  down: (ctx) => notes(ctx, [523, 392, 262], 0.16, 0.5),
  // Back at the start: two soft rising notes.
  respawn: (ctx) => notes(ctx, [392, 587], 0.12, 0.35),
  // Out of lives: a slow low fall.
  gameover: (ctx) => notes(ctx, [330, 262, 196, 131], 0.22, 0.5),
  // Barrel crack: a dry wooden knock (pitched up per stage when played).
  crack: (ctx) =>
    synth(ctx, 0.14, (t) => {
      const knock = Math.sin(2 * Math.PI * 330 * t) * Math.exp(-t * 40) + Math.sin(2 * Math.PI * 740 * t) * Math.exp(-t * 60) * 0.4;
      const splinter = (Math.random() * 2 - 1) * Math.exp(-t * 90) * 0.5;
      return (knock + splinter) * 0.6;
    }),
  // Barrel breaks: a splintering crash.
  break: (ctx) =>
    synth(ctx, 0.45, (t) => {
      const crash = (Math.random() * 2 - 1) * Math.exp(-t * 9) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 23 * t));
      const thump = Math.sin(2 * Math.PI * (140 - 120 * t) * t) * Math.exp(-t * 14);
      return (crash * 0.6 + thump * 0.6) * 0.8;
    }),
  // Chest opens: a creak, then coins.
  chest: (ctx) =>
    synth(ctx, 0.6, (t) => {
      const creak = t < 0.18 ? Math.sign(Math.sin(2 * Math.PI * (180 + 260 * t) * t)) * 0.12 * Math.sin((Math.PI * t) / 0.18) : 0;
      const coin = (u) => (u < 0 ? 0 : (Math.sin(2 * Math.PI * 2100 * u) + Math.sin(2 * Math.PI * 3150 * u) * 0.5) * Math.exp(-u * 30));
      return creak + (coin(t - 0.2) + coin(t - 0.28) * 0.8 + coin(t - 0.36) * 0.6) * 0.25;
    }),
  // Red barrel: a low boom with a noisy blast.
  explode: (ctx) =>
    synth(ctx, 0.8, (t) => {
      const boom = Math.sin(2 * Math.PI * (70 - 40 * t) * t) * Math.exp(-t * 5);
      const blast = (Math.random() * 2 - 1) * Math.exp(-t * 7);
      return (boom * 0.7 + blast * 0.5) * 0.85;
    }),
  // Gold or coins picked up: two bright pings.
  coin: (ctx) => notes(ctx, [1568, 2093], 0.06, 0.35),
  // Potion: a quick bubbly rise.
  potion: (ctx) =>
    synth(ctx, 0.3, (t) => Math.sin(2 * Math.PI * (500 + 900 * t + 60 * Math.sin(2 * Math.PI * 30 * t)) * t) * Math.exp(-t * 7) * 0.4),
  // Sword or shield picked up: a metallic shing.
  gear: (ctx) =>
    synth(ctx, 0.5, (t) => {
      const ring = Math.sin(2 * Math.PI * 1760 * t) * 0.5 + Math.sin(2 * Math.PI * 2640 * t) * 0.3 + Math.sin(2 * Math.PI * 3700 * t) * 0.2;
      const scrape = (Math.random() * 2 - 1) * Math.exp(-t * 40) * 0.3;
      return (ring * Math.exp(-t * 6) + scrape) * 0.4;
    }),
  // 1-up: a cheerful rising run.
  oneUp: (ctx) => notes(ctx, [523, 659, 784, 1047, 1319], 0.07, 0.4),
  // The shield takes a hit: a flat metal clang.
  blocked: (ctx) =>
    synth(ctx, 0.35, (t) => {
      const clang = Math.sin(2 * Math.PI * 620 * t) * 0.5 + Math.sin(2 * Math.PI * 1370 * t) * 0.35 + Math.sin(2 * Math.PI * 2210 * t) * 0.2;
      return (clang * Math.exp(-t * 10) + (Math.random() * 2 - 1) * Math.exp(-t * 80) * 0.4) * 0.55;
    }),
  // Key picked up: a bright two-note jingle with a metallic shimmer.
  key: (ctx) =>
    synth(ctx, 0.45, (t) => {
      const note = (f, u) => (u < 0 ? 0 : (Math.sin(2 * Math.PI * f * u) + Math.sin(2 * Math.PI * f * 2.76 * u) * 0.3) * Math.exp(-u * 9));
      return (note(1320, t) + note(1760, t - 0.09)) * 0.3;
    }),
  // Door unlocks: a heavy clunk, then a low grinding slide.
  door: (ctx) =>
    synth(ctx, 0.6, (t) => {
      const clunk = Math.sin(2 * Math.PI * (180 - 120 * t) * t) * Math.exp(-t * 25) + (Math.random() * 2 - 1) * Math.exp(-t * 60) * 0.4;
      const grind = t > 0.08 ? (Math.random() * 2 - 1) * 0.18 * Math.sin(Math.PI * Math.min(1, (t - 0.08) / 0.5)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 38 * t)) : 0;
      return (clunk * 0.7 + grind) * 0.8;
    }),
  // Clean Sweep (a whole coin strip in one shot): a fast sparkling run up.
  sweep: (ctx) => notes(ctx, [1047, 1319, 1568, 2093, 2637], 0.05, 0.35),
  // Run complete: a triumphant rising fanfare.
  win: (ctx) => notes(ctx, [523, 659, 784, 1047, 784, 1047], 0.12, 0.45),
  // Two billiard balls: bright and short.
  ball: (ctx) =>
    synth(ctx, 0.08, (t) => {
      const tone = Math.sin(2 * Math.PI * 1900 * t) * 0.6 + Math.sin(2 * Math.PI * 2750 * t) * 0.4;
      return tone * Math.exp(-t * 90) * 0.7;
    }),
};

// Walls fall back on the knock until the recorded walls have loaded.
SYNTHS.wall = SYNTHS.bump;
SYNTHS.dirtWall = SYNTHS.bump;

/** A loop with the last `seconds` of it faded over its start, so it comes round without a jump. */
function blended(ctx, buffer, seconds) {
  const n = Math.floor(seconds * buffer.sampleRate);
  const len = buffer.length - n;
  const out = ctx.createBuffer(buffer.numberOfChannels, len, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const from = buffer.getChannelData(c);
    const to = out.getChannelData(c);
    to.set(from.subarray(0, len));
    for (let i = 0; i < n; i++) {
      const k = (i / n) * (Math.PI / 2);
      to[i] = from[i] * Math.sin(k) + from[len + i] * Math.cos(k);
    }
  }
  return out;
}

export function createAudio(camera) {
  const listener = new THREE.AudioListener();
  camera.add(listener);
  listener.setMasterVolume(CONFIG.audio.masterVolume);

  const pools = {};
  const lastPlayed = {};

  /** One buffer, or an array of variants (each play picks one at random). */
  function register(name, buffer) {
    const buffers = Array.isArray(buffer) ? buffer : [buffer];
    pools[name] = { next: 0, voices: [], buffers };
    for (let i = 0; i < VOICES; i++) {
      const a = new THREE.Audio(listener);
      a.setBuffer(buffers[0]);
      pools[name].voices.push(a);
    }
  }

  for (const [name, make] of Object.entries(SYNTHS)) register(name, make(listener.context));
  // Decoded straight from the data URL, no fetch: the published page's
  // security policy blocks fetching data: URLs (the sounds stayed silent).
  const load = (url) => {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return listener.context.decodeAudioData(bytes.buffer);
  };
  for (const [name, urls] of Object.entries(SAMPLES)) {
    Promise.all(urls.map(load)).then((buffers) => (register(name, buffers), loaded.push(name)), (e) => console.warn('sound', name, e));
  }
  const loaded = []; // recorded sounds that have loaded
  const loops = {};
  for (const [name, url] of Object.entries(LOOPS)) load(url).then((b) => (loops[name] = LOOP_BLEND[name] ? blended(listener.context, b, LOOP_BLEND[name]) : b), (e) => console.warn('sound', name, e));

  // Rolling: key (a ball) -> { voice, level, target }.
  const rolls = new Map();
  const A = CONFIG.audio;

  return {
    register,
    /** Browsers start audio suspended until a user gesture. */
    unlock() {
      if (listener.context.state !== 'running') listener.context.resume();
    },
    play(name, volume = 1, { pitch = 1, minInterval = 0 } = {}) {
      const pool = pools[name];
      if (!pool || listener.context.state !== 'running') return;
      const now = listener.context.currentTime;
      if (minInterval && now - (lastPlayed[name] ?? -Infinity) < minInterval) return;
      lastPlayed[name] = now;
      const voice = pool.voices[pool.next];
      pool.next = (pool.next + 1) % pool.voices.length;
      if (voice.isPlaying) voice.stop();
      if (pool.buffers.length > 1) voice.setBuffer(pool.buffers[Math.floor(Math.random() * pool.buffers.length)]);
      voice.setVolume(Math.max(0, Math.min(1, volume)) * (SAMPLE_GAIN[name] ?? 1));
      voice.setPlaybackRate(pitch);
      voice.play();
    },
    /** For tests: which recorded sounds have loaded, and the rolling loops playing (key -> level). */
    get debug() {
      return { loaded, loops: Object.keys(loops), rolling: [...rolls.values()].map((r) => r.level), seams: Object.fromEntries(Object.entries(loops).map(([k, b]) => [k, Math.abs(b.getChannelData(0)[0] - b.getChannelData(0)[b.length - 1])])), voices: [...rolls.values()].map((r) => ({ name: r.name, level: +r.level.toFixed(2), gain: +r.voice.gain.gain.value.toFixed(2), playing: r.voice.isPlaying })) };
    },
    /**
     * Rolling sounds, once a frame: `targets` lists the balls that should
     * roll, as { key, name, gain } (gain 0..1, from speed and distance). Each
     * gets its own loop, fading in fast and out more gently toward its gain;
     * a ball left off the list fades out, and a silent loop is let go.
     */
    roll(targets, dt) {
      const running = listener.context.state === 'running';
      for (const r of rolls.values()) r.target = 0;
      if (running) {
        for (const { key, name, gain } of targets) {
          let r = rolls.get(key);
          if (r && r.name !== name) {
            // (Onto other ground: a new level.)
            if (r.voice.isPlaying) r.voice.stop();
            rolls.delete(key);
            r = null;
          }
          if (!r) {
            if (gain < 0.01 || !loops[name]) continue;
            const voice = new THREE.Audio(listener);
            voice.setBuffer(loops[name]);
            voice.setLoop(true);
            voice.offset = Math.random() * loops[name].duration; // so loops don't play in step
            voice.setVolume(0);
            voice.play();
            r = { voice, name, level: 0, target: 0, gain: LOOP_GAIN[name] ?? 1 };
            rolls.set(key, r);
          }
          r.target = Math.min(1, gain);
        }
      }
      for (const [key, r] of rolls) {
        const rate = r.target > r.level ? A.rollFadeIn : A.rollFadeOut;
        r.level += (r.target - r.level) * Math.min(1, dt * rate);
        if (!running || (r.target === 0 && r.level < 0.004)) {
          if (r.voice.isPlaying) r.voice.stop();
          rolls.delete(key);
          continue;
        }
        r.voice.setVolume(r.level * A.rollVolume * r.gain);
      }
    },
  };
}
