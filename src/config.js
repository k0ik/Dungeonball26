// Every tunable number lives here. Distances are in tiles, speeds in tiles/s,
// matching the parameter tables in docs/design.md. Values for systems that
// arrive in later milestones are included so the doc and code stay in one place.

export const CONFIG = {
  physics: {
    step: 1 / 120, // fixed timestep, seconds
    maxStepsPerFrame: 12, // cap catch-up after a stall so we never spiral
    friction: 1.246875, // constant deceleration, tiles/s² (the doc's 3.5 halved after playtesting, then cut by a quarter more: what the Athletic card used to give; then 5% less)
    stopThreshold: 0.25, // below this a ball counts as at rest
    // Divots and bumps (tiles u and n): their slope's push, tiles/s², at its
    // steepest (partway out from the centre); it eases to nothing at the
    // centre and the rim.
    divotPull: 6,
    fallSlide: 14, // 1/s: how fast a ball that fell in slides to the middle of the hole as it drops
    bumpPush: 6,
    // Arrow tiles (boosters): a ball whose centre rolls onto one gets this
    // share of the max launch speed added along the arrows, once per tile
    // entered: a third of what it was (0.25), at your request. With the grain
    // that's about a twelfth of full speed a tile; straight against it, a
    // full-power shot loses that much a tile; across them, a gentle nudge.
    boostShare: 0.25 / 3,
    boostMaxSpeed: 20, // tiles/s: no ball goes faster than this from arrows (about twice full power)
    // A ball whose centre comes portalRadius from a portal's middle goes
    // through (a good part of it is over the disc: it reads as falling in),
    // and each portal pulls rolling balls near it in a little. A fast ball
    // hardly bends, so the radius is what counts: it was 0.5, and a shot
    // that rolled over the swirl's edge at 0.51 went by (your report).
    portalRadius: 0.6,
    portalPull: 3, // tiles/s² (a divot pulls 6), strongest close in...
    portalPullRadius: 1, // ...and nothing from this far (tiles) from its middle
    wallRestitution: 0.9, // fraction of speed kept after a wall bounce
    bumperRestitution: 0.7, // barrels and chests (M5)
    // Barrels are pinball bumpers for every ball: bouncing off one adds this
    // speed (tiles/s, up to the max launch speed), up to barrelKicksPerBumper
    // times per barrel per ball each move. (What the Elasticity card used to
    // give, barrels only; the card now kicks harder, off more.)
    barrelKick: 1.5,
    barrelKicksPerBumper: 3,
    ballRestitution: 0.9, // equal-mass ball-to-ball
    // Failsafe against a ball caught bouncing forever (say, pinned between a
    // bumper and a wall): after this long in continuous motion, every ball
    // loses speed at this rate (per second, exponential) until all rest.
    stallSeconds: 10,
    stallDamping: 1.5,
  },

  ball: {
    diameter: 0.65,
  },

  // Rounded walls: a level sets its curviness, 1 to 5, with a digit in the
  // top-left corner of its grid (docs/design.md, Levels).
  walls: {
    defaultCurve: 5, // for levels without a digit there
    maxRound: 3, // biggest corner radius, tiles, also limited to half the straight run either side; curviness 5 gets all of that, 3 half, 1 none
    chordsPerTile: 12, // drawing: chords per tile of curve radius on each quarter circle
    minChords: 4, // ...but at least this many per quarter circle
  },

  // Bug reports (game.js setupBugReport): the button at the bottom left.
  // Reports are POSTed here (the Cloudflare Worker in worker/index.js files
  // them as GitHub issues); where that fails (no Worker, or a page that can't
  // reach it), the report is copied to the clipboard instead, to paste to Claude.
  bugReport: {
    endpoint: '/api/bug-report',
    aimMs: 1000, // how much of the end of each drag a report keeps (aim.js aimTrail)
    aimPictureSide: 1000, // pixels, the longer side of its picture of the last aiming frame
    // Pictures attached to a report (src/bugPictures.js; the Worker checks the same limits).
    picture: {
      max: 3, // per report
      maxSide: 2000, // pixels on the longer side
      quality: 0.82, // JPEG
      maxChars: 1_900_000, // as text in the report (about 1.4 MB of picture)
    },
  },

  aim: {
    cancelRadius: 0.6, // releasing closer than this to the hero cancels the shot
    fineAim: 0.2, // with Shift held, the drag (and an arrow nudge) moves at this share of the speed
    nudgeDeg: 0.2, // while aiming, each left or right arrow turns the aim this far
    // Edge push (game.js edgePush): holding an aiming drag in the strip along
    // a screen edge (edgePushZone of the screen's short side, at least
    // edgePushMinPx) keeps lengthening it toward full power, at up to
    // edgePushRate screen widths a second, so a ball by the edge of the
    // screen can still be pulled back hard on a touch screen.
    // Lift-off guard (touch and pen): if the pointer moved no more than
    // liftGuardPx (screen pixels) in the last liftGuardMs before release,
    // the shot the preview showed liftGuardMs ago fires, not the one a
    // finger's lift-off roll nudged it to (game.js liftGuard).
    liftGuardMs: 90,
    liftGuardPx: 10,
    mismatchTolerance: 0.05, // tiles: a real shot this far off its preview is reported (game.js checkShotPath)
    edgePushZone: 0.12,
    edgePushMinPx: 28,
    edgePushRate: 0.6,
    fullPowerDrag: 2.1, // drag distance that reaches max launch speed (about the screen's half-width at rest)
    // Power rises slowly near the ball and faster as you pull further:
    // power = (share of the drag range) ^ powerCurve. A shot's travel grows
    // with the square of its speed, so with a straight line (1) small drags
    // were twitchy; at 1.8 half the drag range gives a short ~2.5-tile shot.
    powerCurve: 1.8,
    maxLaunchSpeed: 10.35, // was 9; raised 15% to speed play up
    grabRadius: 1.0, // how close to the hero a press must land to start aiming
    // The preview runs the real physics ahead of time, so it ends where the
    // shot would stop: one wall bounce, then the second wall ends it, as does
    // the first ball it meets (with a split for both balls; design doc:
    // Aiming rework).
    previewBounces: 1,
    previewMaxTime: 10, // seconds of simulated travel, a safety cap (full power stops in ~8.3 s on open floor)
    lineWidth: 0.07, // the preview's solid line, and the drag stroke
    // A preview that reaches the exit ends there: the opening is framed in
    // bright green, "EXIT" and a down-pointing triangle stand over it, and
    // the line runs on over the first step and down toward the back wall's
    // middle, fading away (the way leads downstairs).
    exitFrameColor: 0x8fe03a,
    exitFrameWidth: 0.1,
    exitLabelWidth: 1.6, // tiles across, the label ("EXIT" over its triangle)
    exitLineSteps: 10, // pieces of the fading run down the stairs
    // Cancel zone: the green turn ring round your ball (radius cancelRadius).
    // While a drag is still inside its size on screen, the ring turns light
    // grey and still, with an "x" on the floor just below it.
    ringWidth: 0.035,
    cancelColor: 0xc8cacf, // light grey
    cancelXHalfLength: 0.11, // each arm reaches this far from the x's centre
    cancelXWidth: 0.035,
    cancelXBelow: 0.22, // tiles below the ring (toward the camera) to the x's centre
    cancelActiveOpacity: 0.85,
    strokeOpacity: 0.35, // the drag stroke, from the press point to the pointer
    // Power pie: a thick band on the floor from just outside your ball out to
    // the cancel radius, filling clockwise from 12 o'clock with power, its
    // colour running from green at no power through yellow and orange to
    // red at full (powerColors); a thin white rim round it. The preview line
    // takes the same colours along its length: green at your ball, reaching
    // the shot's own power colour at its end (a short shot stays green to
    // yellow, a full one ends in red).
    powerColors: [
      [0, 0x6fd14b], // green
      [0.4, 0xf2d34a], // yellow
      [0.7, 0xf08a2c], // orange
      [1, 0xe2402c], // red
    ],
    powerPieGap: 0.015, // tiles between your ball's edge and the band's inner edge
    powerRingTrackOpacity: 0.12, // the unfilled part of the band
    powerRimWidth: 0.03, // the white rim round its outside
    powerRimOpacity: 0.85,
    lineColorStep: 0.15, // tiles: the line is laid in pieces this long so its colour runs smoothly
    // Ghost ring where the preview ends: the ball's size, with a disc that
    // grows with the speed it arrives at (as a share of full launch speed):
    // none below discFrom, a small dot at about a third, nearly full by 0.8.
    ghostDiscFrom: 0.2,
    ghostDiscFull: 0.82, // share of full speed at which the disc reaches ghostDiscMax
    ghostDiscMin: 0.15, // the disc's radius (share of the ring's) just above discFrom
    ghostDiscMax: 0.9,
    ghostOpacity: 0.95, // at a ball
    ghostDimOpacity: 0.45, // where the ball stops
    // A preview cut short at its second wall: no ghost ring there (the ball
    // doesn't stop), but the line runs on a little along the way it bounces
    // off, fading out, so it reads as "carries on from here".
    wallRunOn: 1.6, // tiles, leaving the wall fast (shorter when slower, never below half)
    // The split after a ball contact: evenly spaced dots that fade to nothing.
    splitDotSpacing: 0.22, // about a third of a ball's width
    splitDotRadius: 0.035,
    // "Your turn" ring: a dashed green ring at the cancel radius (as in the
    // mockup) shown whenever you can shoot, until you start dragging.
    turnRingDashes: 14,
    turnRingDashFill: 0.6, // fraction of each dash slot that is drawn
    turnRingWidth: 0.05,
    turnRingSpin: 0.5, // radians per second
    turnRingOpacity: 0.9,
    castStep: 0.02, // step size for swept-circle casts
  },

  enemy: {
    lungeSpeed: 6,
    damageToHero: 1, // HP an attacker's hit costs you, whatever its level (playtest change)
    patrolSpeedMin: 1,
    patrolSpeedMax: 3,
    patrolRadius: 3,
    patrolShare: 0.5, // fraction of enemies (picked at random each round) that patrol; the rest stay put unless they can see you
    sightRange: 6,
    keyClearance: 0.3, // tiles: enemies never patrol to a spot this close to a key (plus their radius), and move off one they've been knocked onto
    hpPerLevel: 2, // HP = 2 × level
    maxHp: 8, // no enemy has more
    // Impacts below this don't count. Just above the stop threshold, so any
    // visible contact lands (the doc's 1.5 missed slow roll-ins once friction
    // was halved); the per-enemy cooldown still stops grinding.
    hitMinSpeed: 0.4,
    hitCooldown: 0.15, // seconds, per enemy
    lungeTelegraph: 0.45, // seconds the "!" pulses before a lunge launches
    patrolDelay: 0.2, // seconds before a patrol move
    // The enemies' red turn rings stay on screen at least this long, counted
    // once the camera has framed them all, before they move together.
    turnRingBeat: 0.6,
    // Red rings under the enemies moving this round. Off for now: they were
    // easily confused with your own green ring.
    turnRings: false,
    enemyTurnMaxWait: 2.5, // seconds the enemies wait at most for the camera to frame them (it glides there more slowly now)
    // Enemy types (design doc: "Enemy ideas"). Each changes one thing about
    // the basic enemy; anything a type doesn't set uses the values above.
    types: {
      ice: {
        // The Slider grown up: it glides far on every move, lunges included...
        friction: 0.25, // of normal friction
        patrolRadius: 6, // tiles; its patrols range further too
        color: 0x5aaee8, // ice blue, deeper than the hat (it was 0xa9dcf5, near white under the torch), in an ushanka (render.ushanka; it wore a crown of ice crystals)
        // ...and leaves an icy puddle on every floor tile it crosses (src/ice.js).
        puddleKick: 1.5, // tiles/s added to a ball rolling onto a puddle (once per puddle per move; never past the max launch speed)
        puddleMoves: 1, // a puddle lasts the move it's laid in and this many more, then melts
      },
      sticky: {
        // Sticky Icky: the Ice ball's opposite. A slowish ball that leaves a
        // trail of goop (src/ice.js, the same puddles with kind 'goop');
        // anything rolling over goop drags as if through glue.
        // It doesn't launch like other enemies: it creeps, blob-like, under its
        // own power toward where it's going (a lunge heads for where you are),
        // inching along at a pulsing pace. The moment it touches anything (you,
        // a ball, a wall, a barrel) it's just a ball again, a very draggy one.
        crawlSpeed: 1.6, // tiles/s on average while creeping
        crawlPulse: 0.6, // how much the pace swells and shrinks (0 steady .. 1 stop-start)
        crawlPulseHz: 2.2, // inches per second
        friction: 3, // of normal friction, once it's knocked out of its creep: it soon stops
        patrolRadius: 1.5, // tiles (half a basic enemy's): it doesn't get far in a move
        crawlMax: 3, // tiles at most it creeps in one move, attacking included (it may stop short of you)
        color: 0x2fb7a8, // teal goop (it was sickly green, now the goblins' colour), with drips of goop as its shape cue
        goopDrag: 6, // tiles/s² of extra deceleration while a ball is on goop (normal friction is ~1.3)
        puddleMoves: 1, // goop lasts the move it's laid in and this many more, like ice
      },
      rubber: {
        rebound: 2, // your ball comes off it at this times its rebound speed, and it springs off you the same way...
        maxRebound: 13.5, // ...up to this (tiles/s; 1.5× the max launch speed)
        color: 0xff8fc8, // pink
      },
      brute: {
        radius: 0.45, // tiles (a basic ball is 0.325): still fits a one-tile gap
        mass: 3, // a basic ball is 1: it knocks you further than you knock it
        hpScale: 2, // twice a basic enemy's HP at its level
        lungeSpeed: 8, // tiles/s (basic 6)
        damageToHero: 2, // HP its hit costs you (basic 1)
        color: 0x8b5a2b, // brown
      },
      golem: {
        // Its stages, whole golem first: 1 golem of 4 HP, then 2 of 2 HP,
        // then 4 of 1 HP. The whole golem splits into two of the next stage
        // the moment it's hit; a middle-stage golem takes damage and splits
        // when it would die; a last-stage golem just dies.
        stageHp: [4, 2, 1],
        stageRadius: [0.45, 0.34, 0.26], // tiles
        spread: 0.45, // radians each piece veers off the struck golem's path
        color: 0xb0704a, // terracotta (your concept; it was dark lilac)
      },
      bomb: {
        // Hits don't hurt it: the first one (anyone's, or a blast) lights its
        // fuse and turns it red and blinking. It goes off where it comes to
        // rest, once it has stood still for restDelay (its fuse burns short).
        fuse: 1, // 1 lit and rolling; 0 at rest and about to blow
        restDelay: 0.5, // seconds of game time at rest before it explodes
        blastRadius: 1.6, // tiles, centre to centre; walls shield
        blastDamage: 1, // to every ball caught (a held shield takes it instead)
        blastPush: 5, // tiles/s outward at the centre, falling off to 0 at the edge
        color: 0x5a5d68, // slate grey (light enough for its face to read), with a fuse on top
        litColor: 0xd8342c, // its colour once lit
      },
      jekyll: {
        // Passive until hurt; then enraged: on the next enemy move it lunges
        // at the nearest ball it can see (you or another enemy) and its hit
        // costs that ball 1 HP. Then it calms down until hurt again.
        color: 0xd99a6c, // calm: a ruddy tan, an old gentleman's (it was pale peach, then sage green)
        noseColor: 0xc27a52, // his bulbous nose, a shade darker
        enragedColor: 0xe27a52, // woken (enraged, bellowing): flushed...
        attackColor: 0xd8341f, // attacking: red, glowing...
        attackGlow: 0.55, // ...this strongly (its body's emissive), flickering, with a strong red light pool
        attackPool: 4.5, // the red light under it while it attacks (lighting)
        attackPoolRadius: 3.2,
        enragedScale: 1.12, // ...and visibly swollen (a shape cue as well as colour)
        // Any touch at this impact speed or more wakes a sleeping Jekyll, even
        // one too soft to hurt it (below enemy.hitMinSpeed, 0.4).
        wakeMinSpeed: 0.05,
        wakeSpeed: 0.6, // tiles/s: a Jekyll woken mid-move strikes once it's rolling slower than this...
        wakeBeat: 0.15, // ...and this many seconds have passed
      },
      gold: {
        // A tool ball, not an enemy: no face, no will, never hurt. While it
        // rolls it drops a coin every `coinEvery` tiles; it shatters at the
        // end of the 3rd move (your shot or the enemy move) in which it rolled.
        coinEvery: 1, // tiles rolled per coin dropped
        shots: 3,
        radiusByShotsLeft: [0.24, 0.32, 0.42], // tiles: small, medium, large (1, 2, 3 shots left)
        color: 0xf2c230, // gold
      },
      lavaGolem: {
        // The Lava Golem (your design): too hot to hit. Your ball touching it
        // costs you `burn` HP, on your turn or theirs; your hit still lands,
        // and it splits in pairs like the Golem.
        stageHp: [4, 2, 1],
        stageRadius: [0.45, 0.34, 0.26], // tiles
        spread: 0.45,
        burn: 1,
        color: 0xc8501e, // molten orange (its crust is painted on)
      },
      eye: {
        // The All-Seeing Eye (your design): it always knows where you are,
        // through walls, and works its way toward you every enemy move.
        color: 0xf4e2dc, // the white of the eye (its veins are painted on)
      },
      tarantula: {
        // The first spider (design doc: Enemy ideas, Spiders): it walks on its
        // legs instead of rolling, and they grip the floor. A knock carries it
        // only a short way, so it's hard to knock into things (or into lava);
        // its own lunge is a quick scuttle that stops dead.
        friction: 3, // of normal friction: a knock at 5 tiles/s carries it about 3 tiles (a goblin about 10)
        lungeSpeed: 9, // tiles/s (basic 6): fast enough that its scuttle still reaches about 11 tiles
        color: 0x7b4325, // a reddish tarantula brown
      },
      dummy: {
        // A training dummy (your mockup): a tool ball, like the Gold ball. A
        // watermelon in a stitched burlap sack, tied at the top. It never
        // moves on its own, never attacks, shows no "!", and isn't a kill;
        // it just takes hits: any two (yours, a combo, a blast) and it bursts.
        hits: 2,
        color: 0xb98a55, // burlap (its splats and bursts)
        hpColor: 0xd4d6da, // its HP bar: light grey (not an enemy's)
        juiceColor: 0xe2445a, // the watermelon inside, when it bursts
      },
      ghost: {
        // Every other round it fades: while faded, balls pass through it and
        // it can't hurt or be hurt, though it doesn't know it and acts as
        // usual (watching, lunging). It starts solid and switches each time
        // your turn comes round.
        color: 0xdcdcf0, // pale lavender white
        fadedOpacity: 0.3, // how see-through it is while faded (its ring and bar still show)
      },
    },
    // Testing aid: every enemy on these levels (ids from src/main.js) is this
    // type, so one type at a time can be tried out. 'random' gives each one a
    // random type from `types` (tool balls included); null leaves them all basic.
    // An enemy that sees you over a half-wall but can't roll through it
    // works its way round: it tries this many patrol moves and takes the one
    // that ends closest to you by walking distance (turns.js seekerMove).
    huntTries: 8,
    testType: 'random',
    // Testing aid: every goblin (a basic enemy, a digit in the map) on every
    // level becomes this type, at its level (it was 'tarantula' while the
    // first spider was tried out); null for goblins.
    goblinsAs: null,
    testLevels: ['enemytester01'],
    // Testing aid for tool balls: on the test levels, every other enemy
    // becomes this tool ball instead (so there are still enemies to roll it).
    // null to leave them all testType.
    testTool: null,
  },

  // Barrels, chests and red barrels (design doc: "Objects").
  objects: {
    barrelRadius: 0.34,
    barrelHits: 2, // the second hit breaks it; its loot then waits on the floor
    barrelCooldown: 0.15, // seconds between cracks, per barrel
    chestOpenSeconds: 0.25, // the lid swinging open
    chestHalfX: 0.36, // chest footprint, half-size along x and z
    chestHalfZ: 0.28,
    chestGoldMin: 8,
    chestGoldMax: 24,
    explosiveDamage: 1, // flat, ignores ATK; a held shield absorbs it instead
    itemRadius: 0.25, // floor pickups (coins, barrel loot, keys)
    // A door opens when the hero comes within this distance (tiles, ball
    // centre to the door tile's edge) holding the matching key.
    doorReach: 0.5,
    doorOpenSeconds: 0.35, // the door sinks into the floor this fast
    // A door is a slab this thick (tiles) across the middle of its tile, in
    // line with the walls either side, so it sits in an indent in the wall.
    doorThickness: 0.3,
    // While you aim, chests this close to the ball turn see-through so an
    // open lid never hides it.
    chestFadeRadius: 2.2,
    chestFadeOpacity: 0.3, // and for anything faded in front of your skull
    frontFadeDepth: 1.2, // tiles: in the skull's close-up, barrels, chests and enemies this close in front of it (on the camera's side) fade
  },

  // Barrel loot (design doc: "Objects"). Weights are relative.
  loot: {
    itemScale: 2, // coins and potions are drawn this much bigger than their first size: game pieces beside the balls, not props
    table: [
      // No gold any more (coins are earned, not found): its share went to the gear and potions.
      { kind: 'empty', weight: 46 }, // nothing inside (43, plus the 1-up's 3: it's gone)
      { kind: 'potion', weight: 32 }, // 24, plus the super potion's 8 while it's out
      // Out of the game for a while (may come back): the super potion (3 HP).
      // { kind: 'superPotion', weight: 8 },
      { kind: 'shield', weight: 14 },
      { kind: 'sword', weight: 8 },
      // { kind: 'oneUp', weight: 3 }, // removed: no more 1-ups (lives come back by paying to continue)
    ],
    goldMin: 1,
    goldMax: 5,
    potionHeal: 1,
    superPotionHeal: 3, // a full heal at the hero's 3 max HP
    swordAtk: 3, // added to ATK while you hold a sword (it lasts one round: your next shot)
    killGoldPerLevel: 1, // a kill pays gold worth the enemy's level (a fountain, credited at once)
    // When an enemy hits you, you lose this share of your gold (rounded up)...
    hurtDropsGold: false, // an enemy hit no longer costs you gold (the rules below are kept, switched off)
    hurtGoldShare: 0.1,
    // ...and this share of that (rounded up) is scattered around you to win
    // back; the rest is gone. 100 gold: lose 10, 5 scattered, 5 gone.
    hurtScatterShare: 0.5,
    // At most this many coin pieces fly out per hit; above it, the gold is
    // shared out among them (some coins worth more than 1), so a big purse
    // can't flood the board.
    hurtCoinsMaxPieces: 20,
    // A Gold ball struck bursts one coin per this much impact speed
    // (tiles/s), rounded up, from 1 up to impactCoinsMax.
    impactCoinsPerSpeed: 2,
    impactCoinsMax: 4,
    // Those dropped coins land red and stay red for this long (seconds, from
    // landing), then fade softly to gold over hurtCoinFadeSeconds; they can't
    // be taken until they're gold: you're losing money.
    hurtCoinRedSeconds: 1,
    hurtCoinFadeSeconds: 0.5,
    // Besides its coins, a kill has these separate, rare chances of dropping
    // gear or a potion (rolled independently, so more than one can drop).
    enemyDrops: { sword: 0.05, shield: 0.08, potion: 0.12, superPotionShare: 0 }, // super potions out for a while (it was 0.25 of potion drops)
    // Coin strips: single coins placed in a level ('*'), 1 gold each.
    stripCoinValue: 1,
    // Coin streaks: any coins taken within one of your shots (placed or
    // dropped) count up, and these counts pay a bonus as you reach them.
    // (Clean Sweep and the bigger ones are gone: coins are earned, not found.)
    coinStreaks: [],
    // Kills and barrel gold scatter that many single coins (the same coins as
    // strips) around the spot: each flies out to a random clear spot at a
    // random distance, arc height and speed, bounces once, then can be taken.
    scatterMin: 0.5, // tiles from the spot
    scatterMax: 1.7,
    scatterHeightMin: 0.5, // arc height, tiles
    scatterHeightMax: 1.0,
    scatterTimeMin: 0.4, // seconds in the air, bounce included
    scatterTimeMax: 0.85,
    scatterBounceAt: 0.75, // fraction of the flight spent on the first arc; the rest is the bounce
    scatterBounceHeight: 0.25, // bounce height as a fraction of the arc
    // Chest gold, shown as a fountain of the same coins (one per gold) that
    // pop out of the chest in turn, arc high, flash white and vanish.
    chestCoinSpreadMin: 0.2, // tiles from the chest
    chestCoinSpreadMax: 1.1,
    chestCoinHeightMin: 1.0, // arc height above the rim, tiles
    chestCoinHeightMax: 1.8,
    chestCoinTimeMin: 0.55, // seconds from popping out to vanishing
    chestCoinTimeMax: 0.85,
    chestCoinStagger: 0.035, // seconds between one coin and the next
    chestCoinFlash: 0.3, // fraction of the flight, at the end, spent flashing
    coinSpin: 1.6, // radians per second; every coin on the floor shares one angle
    gearScale: 1.5, // swords and shields on the floor are drawn this much bigger, to spot them (the pickup's reach is unchanged)
    swordLean: 1.4, // radians a sword on the floor leans over from upright, its flat to the camera, so its whole shape sweeps round as it turns (upright, you mostly saw the blade's end)
    itemSpin: 1.6, // other pickups: every one of a kind shares one angle and bob
    collectHopHeight: 0.8, // a taken coin hops this high (tiles), flashes and vanishes
    collectHopTime: 0.4,
  },

  // Trait cards (M7).
  // Bonuses (design doc: "Bonuses and callouts"), paid the moment they're
  // earned with a callout; the last two as you reach the exit.
  // Trick shots (design doc: "Trick shots"): paid every time, once per shot each.
  // What each bonus is for, shown as a tooltip when you point at its line on
  // Bonuses Earned (keyed by the bonus's name, without any "×N").
  // The inspector (click a thing on your turn): its close-up's camera and the
  // creature's awareness cycle (idle, then "!", then "?", then idle again).
  inspect: {
    fov: 30,
    elevationDeg: 38, // the close-up looks down this steeply: lower than the game's camera, level with where faces look at rest (look.restElevationDeg)
    fit: 1.12, // the margin round the model: its bounding sphere fills 1/fit of the view
    startAngle: -0.35, // radians the turntable starts turned (a three-quarter view)
    autoSpin: 0.45, // radians/s a thing with no idle of its own (a barrel, a sword) turns by itself
    firstAware: 2.5, // seconds before a creature first spots you
    awareSeconds: 1.6, // its "!" lasts this long...
    lostSeconds: 1.2, // ...then its "?"...
    idleMin: 3.5, // ...then it idles this long (random in between) before it spots you again
    idleMax: 7,
    clickPx: 7, // a press that moves less than this many pixels is a click (inspect), not an aim
  },

  // What the inspector says about each thing: its name and what it does.
  codex: {
    goblin: { name: 'Goblin', text: 'The everyday dungeon dweller. Spots you within 6 tiles and lunges to hit you on its turn; otherwise it wanders. Tougher at higher levels. Its hat comes off when one more hit will finish it.' },
    ice: { name: 'Ice Ball', text: 'Glides far on every move and leaves a trail of ice behind it. Any ball rolling over the ice speeds up, you included. It loses its hat when one more hit will finish it.' },
    sticky: { name: 'Sticky Icky', text: 'Creeps along under its own power, leaving a trail of goop. Balls rolling through the goop slow down hard, so it can stop your shot dead.' },
    rubber: { name: 'Rubber', text: 'Bouncy! Hit it and you both spring away at double speed, so a shot off a Rubber is hard to predict.' },
    brute: { name: 'Brute', text: 'Big, heavy and tough. It hits hard and barely moves when you hit it, so knock other things into it instead.' },
    golem: { name: 'Golem', text: 'Made of stone. Hit it and it splits in two, and the halves split again, until the smallest pieces crumble.' },
    bomb: { name: 'Bomb', text: 'Not an enemy, just a bomb. The first hit lights its fuse; it blows up where it comes to rest, hurting every ball nearby and setting off red barrels.' },
    jekyll: { name: 'Jekyll', text: 'Dozes peacefully until something hits it. Then it wakes in a rage and attacks whatever ball is nearest, friend or foe, which can wake other Jekylls in turn.' },
    lavaGolem: { name: 'Lava Golem', text: 'Too hot to hit! So hit them with someone else. Touching one costs you 1 health, even on your turn: your hit still splits it, in pairs like the Golem, but burns you for it. Knock another enemy into it, or blast it, and it costs you nothing.' },
    eye: { name: 'All-Seeing Eye', text: 'It always knows where you are, even through walls, and every turn it rolls a little closer. When it can see you plainly, its iris burns red and it comes straight at you.' },
    tarantula: { name: 'Tarantula', text: 'A hairy spider. It walks rather than rolls, and its legs grip the floor: hit it and it skids only a short way, so it is hard to knock into anything. It scuttles at you fast and stops dead.' },
    dummy: { name: 'Training Dummy', text: 'A watermelon in a burlap sack. It never moves on its own and never fights back: knock it about, or knock things into it. Two hits and it bursts.' },
    ghost: { name: 'Ghost', text: 'Fades in and out every round. While faded, balls pass straight through it and it can neither hurt nor be hurt.' },
    gold: { name: 'Gold Ball', text: 'A ball of gold. Knock it around and it sheds coins as it rolls, shrinking with each shot that hits it.' },
    barrel: { name: 'Barrel', text: 'A bumper that kicks balls off it faster. Two hits break it open, and it may hold a potion, a shield or a sword.' },
    explosive: { name: 'Red Barrel', text: 'Explosive! It goes off when anything hits it, hurting the ball that set it off.' },
    chest: { name: 'Chest', text: 'Roll into it to open it: gold, and an artifact to take or skip.' },
    potion: { name: 'Health Potion', text: 'Heals you when you roll over it. It stays on the floor while you are at full health.' },
    superPotion: { name: 'Super Potion', text: 'A big heal when you roll over it.' },
    shield: { name: 'Shield', text: 'Blocks the next hit or blast that would hurt you, then breaks.' },
    sword: { name: 'Sword', text: '+3 attack for your next shot that hits an enemy. It breaks when that shot comes to rest.' },
    key: { name: 'Key', text: 'Opens every door of its colour, as you roll up to it.' },
    coin: { name: 'Coin', text: 'Gold. Roll over it to take it.' },
  },

  bonusTips: {
    "Best Kill Streak": "Your longest run of kills in a row on this level",
    "All Enemies Vanquished": "You killed everyone",
    "All Treasures Looted": "You opened every chest",
    "One-Hit Wonder": "You killed all enemies in one shot",
    "Unscathed": "You reached the exit without being killed",
    "Ghost": "You reached the exit and nobody saw you",
    "Pit Stop": "Collect a potion, then kill an enemy, in the same shot",
    "Bring a Sword to a Ball Fight": "Collect a sword, then kill an enemy, in the same shot",
    "Barrel of Fun": "On your shot, an enemy sets off a red barrel and the blast kills it",
    "Bank Shot": "An enemy you hit runs into another, which then hits a barrel",
    "Soup's On!": "Knock an enemy into lava",
    "Boomerang": "An enemy you hit bounces off another and back into you, and that hit kills it",
    "Backfire": "An enemy attacks you, bounces into a red barrel and dies",
    "This is a Robbery": "Open a chest and kill an enemy in the same shot",
    "Gold Digger": "Open 2 chests in one shot",
    "Door Prize": "Unlock a door and kill an enemy in the same shot",
    "Shopping Spree": "Collect a sword and a shield in the same shot",
    "Double Tap": "Hit the same enemy twice within a quarter of a second, killing it with the second hit",
    "Parting Shot": "Kill an enemy as you exit the level",
  },

  tricks: {
    'Pit Stop': 10, // a potion, then a kill
    'Bring a Sword to a Ball Fight': 10, // a sword, then a kill
    // (Double Kill and Triple Kill are gone: the kill streak pays for kills in a row.)
    'Barrel of Fun': 10, // an enemy you knocked dies setting off a red barrel
    'Bank Shot': 20, // an enemy you knocked hits another, which hits a barrel
    "Soup's On!": 10, // an enemy knocked into lava
    Boomerang: 25, // an enemy you hit bounces off another and back into you, and that hit kills it
    Backfire: 20, // enemy turn: an enemy hits you, then dies setting off a red barrel
    'This is a Robbery': 20, // a chest and a kill
    'Gold Digger': 15, // 2 chests
    'Door Prize': 15, // a door unlocked and a kill
    'Shopping Spree': 15, // a sword and a shield
    'Double Tap': 15, // the same enemy hit twice within doubleTapSeconds, killed by the second
    'Parting Shot': 15, // a kill, then the exit
  },
  doubleTapSeconds: 0.25,
  bonuses: {
    // Kill streak: kills in a row (across your bonus turns, until the
    // enemies get a move) build a tally from streakMin kills, worth
    // streakPerKill gold a kill; only the level's best streak is paid, at
    // the exit ("Best Kill Streak ×5", 50).
    streakMin: 2,
    streakPerKill: 10,
    streakEndSeconds: 1.6, // the tally holds this long as the streak ends, then fades
    allEnemies: 20, // "Clean Sweep!": the last enemy (not tool balls) dies
    allChests: 10, // "Looted!": the last chest opens
    oneHitWonder: 50, // every enemy (2 or more) killed in one shot of yours, none killed before it
    noDeaths: 15, // "Untouchable!": at the exit, not knocked out on the level
    unseen: 25, // "Ghost!": at the exit, no enemy ever saw you (levels with enemies)
  },


  // The peddler (design doc: "Planned: the economy"): a supply shop between
  // levels (artifacts come only from chests). heal is HP, as the potions.
  peddler: {
    items: [
      { id: 'smallHealth', name: 'Health Potion', icon: '🧪', price: 50, heal: 1 }, // HP, as a health potion
      // Out for a while (may come back), with the super potion:
      // { id: 'largeHealth', name: 'Large health', icon: '⚗️', price: 125, heal: 3 }, // HP, as a super health potion
      { id: 'shield', name: 'Cracked Shield', icon: '🛡️', price: 90, text: 'Blocks the next hit.' },
      { id: 'sword', name: 'Rusty Sword', icon: '🗡️', price: 90, text: '+3 ATK for your next shot.' },
      // Removed: no more 1-ups.
      // { id: 'oneUp', name: '1-up', icon: '❤️', price: 400, text: 'An extra life.' },
    ],
    // The stall's four places (your mockup): two potions on the top shelf,
    // the shield and the sword below. Each sells once a visit (then SOLD).
    slots: ['smallHealth', 'smallHealth', 'shield', 'sword'],
    // What's stocked (your rules): potions only for the health you're
    // missing (as many as it takes to fill you, rounded up; two at most),
    // no sword or shield you already carry. A bought one is gone from the
    // shelf; one you can't afford stays, its price tag crossed out.
    // The merchant's advice: a tip in a speech bubble every visit, in this
    // order (the basics first), carrying on from where the last visit left
    // off (remembered in the browser); tapping him or the bubble gives the
    // next. Just the tip (no greeting line).
    tips: [
      'A light touch is often more strategic than full power.',
      'Knock an enemy into another enemy to hurt them both.',
      'Knock an enemy into a wall so it bounces back into you, and you hit it twice.',
      "Try to end your shots out of the enemies' sight.",
      'Every kill earns you another shot.',
      'Brutes hit twice as hard as other enemies.',
      'Sticky Ickies crawl only a short way each turn, so knock them far away to buy time.',
      'Barrels hold random loot, but about half are empty.',
      'You can carry only one artifact at a time. Choose wisely!',
      'A sword makes your attack 4 instead of 1. It breaks when the shot it first strikes with comes to rest.',
      'A shield blocks one hit of any strength, explosions included, then breaks.',
      'Hurting? Smash open barrels to look for potions, swords or shields.',
      'Knock enemies into lava or pits to finish them off in one go.',
      'Red barrels explode, hurting every ball nearby, you included.',
      'A Golem splits in two when hit. Knock it into another Golem to break both.',
      "A faded Ghost can't be hit, and can't hurt you either. It stays faded until the next round.",
      'Leave sleeping Jekylls alone, unless you want a room full of angry ones.',
      'Ice speeds up every ball that rolls over it, yours included.',
      'Getting hit costs you gold as well as health.',
      'Drag anywhere off your ball to look around the level.',
      'The aim line shows one bounce. The ball keeps rolling after the second.',
    ],
  },

  // The shop scene (render/shopView.js), in its own units (about tiles).
  shop: {
    stallWidth: 2.2, // between the posts
    shelfDepth: 0.45,
    shelves: [0.7, 1.95], // the shelves' tops: bottom, top (the gap tall enough that the top shelf's tags clear the shield)
    awningFront: 2.85, // the awning's height at the front...
    awningBack: 3.2, // ...and back
    awningCols: 5,
    awningColors: [0xb24a3c, 0xc87a86, 0xa8423a, 0xd9a05a, 0xb85c6e],
    stitchColor: 0xe2c08a,
    woodColor: 0xa65c2c,
    robeColor: 0x6b3d72,
    skinColor: 0xe2a27a,
    capColor: 0xb83c30,
    slotAt: [[-0.5, 1], [0.5, 1], [-0.5, 0], [0.5, 0]], // each slot's x and shelf (0 bottom, 1 top)
    itemScale: 1.9,
    heroAt: [-0.95, 1.9], // your ball's place (x, z), bottom left
    heroScale: 1.15, // drawn this much bigger than in play
    merchantAt: [0.95, 1.85], // the merchant's, bottom right
    merchantScale: 0.62,
    fov: 34,
    camHeight: 2.4,
    camDistance: 7.2,
    lookAtY: 1.5,
    fitWidth: 5.1, // the view keeps this much width in frame (was 3.9: your ball, its shield and the merchant were cut off at the sides)...
    fitHeight: 5.0, // ...against this much height
  },

  cards: {
    slots: 1, // artifacts you can hold: a new one swaps for it
    offer: 3, // cards offered after each level
    // Testing aid: every new game starts with this many random cards already
    // dealt (0 for the normal game, which starts with none).
    startDealt: 0,
    chestPickDelay: 0.25, // seconds after a chest opens before its artifact pick: as its lid finishes opening (objects.chestOpenSeconds)
    vampirismHeal: 1, // HP per kill
    bullionaire: 1.5, // gold multiplier (fractions carry over, so it's exact)
    junkHunter: 2, // barrel weight multiplier for swords and shields
    athleticFriction: 0.6, // the hero's friction scale (on top of the lower base friction)
    magnetRadius: 1.5, // tiles from the ball's centre
    magnetPull: 10, // how fast pulled coins close in, 1/s
    elasticityKick: 2.5, // tiles/s added on bouncing off a barrel, chest or enemy (instead of the barrels' own physics.barrelKick)
    elasticityKicksPerBumper: 3, // kicks each bumper gives per shot (so a ball pinned against one still runs down)
    chickenHeartHp: 1, // Chicken Heart: added to your max HP (an empty slot: it doesn't heal)
    doctorsOrdersHeal: 2, // Doctor's Orders: potions heal this many times as much
    ninjaSight: 2 / 3, // Ninja: enemies' sight range is scaled by this (6 tiles to 4)
    tapShoesDodge: 0.25, // Tap Shoes: chance an enemy's move passes straight through you
    dodgeOpacity: 0.3, // how see-through you go while it does
    wizardRange: 2.5, // Wizard's Staff: tiles (centre to centre) from the enemy you hit that its lightning reaches
    wizardDamage: 1,
    wizardPush: 3, // tiles/s a zapped enemy is pushed away from the one you hit
    daggerSpeed: 14, // Rogue's Dagger: tiles/s it flies
    daggerDamage: 1,
    poisonDamage: 1, // Poisoned Pen: HP a poisoned enemy loses each round (never below 1)
    poisonColor: 0x6fd43a, // the tint a poisoned enemy takes on
    poisonTint: 0.5, // how far toward it
    shamanHeal: 1, // Shaman's Mask: HP healed as you take each shot...
    shamanMaxHpLoss: 3, // ...for this much less max HP (never below 1)
    doctorsBag: 2, // Doctor's Bag: potions turn up this many times as often (barrels and kill drops)
    stoneShoesMass: 15, // Stone Shoes: your ball's mass while enemies move (normally 1; a Brute is 3)
  },

  hero: {
    // Death screen: the screen darkens with "You Died!" and the lives left
    // (or "Game Over") and input is blocked for this long, then it lightens
    // and play resumes from the start.
    deathScreenSeconds: 1.5,
    continueCost: 100, // gold to play on at a game over (always offered; one more life, full HP)
    skullRollMaxSeconds: 8, // the death screen waits for your skull to stop rolling, at most this long
    // Your skull (knocked out): smaller and slippery, so it skitters on.
    skullScale: 0.8, // its size (and collision radius) against your ball's
    skullFriction: 0.6, // a scale on the floor's friction
    // At the knockout the skull is flung on at least this speed (tiles/s), the
    // way it was going, so you watch it careen round the room.
    skullLaunch: 4.5,
    skullLaunchMax: 5.5,
    // It's lumpy: its heading wobbles as it rolls (a random walk in its turn
    // rate, radians/s, kicked each physics step and damped).
    skullJiggleKick: 2,
    skullJiggleDamping: 12, // high: small, quick wobbles
    deathFadeSeconds: 0.4, // darken / lighten time, inside the 3 s
    runCompleteSeconds: 4, // the "Run Complete!" screen after the last level, before a new run
    maxHp: 3, // (it was 10, and 5 before that)
    atk: 1,
    lives: 3,
  },

  camera: {
    // Knocked out: the camera closes in on your skull as it slows, ending
    // with it filling skullFill of the view's width; faster, it widens by
    // skullSpeedWidth tiles per tile/s.
    skullFill: 0.5,
    skullSpeedWidth: 1,
    skullZoomRate: 2.5,
    deathCamSeconds: 1.1, // your own kill cam at a knockout: tight on the skull, at full speed
    // The view looks straight up the table (columns run straight up the
    // screen), from this high above the ground. The rig's framing uses the
    // same angle. (It was the mockup's isometric 3/4 view: the grid turned
    // 30°, seen from 37°.)
    elevationDeg: 58, // camera angle above the ground plane
    panStartPx: 8, // a drag off the ball must move this far (screen px) before it pans the map
    yawDeg: 0, // grid rotation on screen: none, the table runs straight up it (it was 30)
    baseViewWidth: 9, // the baseline zoom, tiles across: your turn sits here, and shots and the enemy turn widen from it and return to it
    maxViewWidth: 13, // speed zoom: world units across at max launch speed
    // Aiming: the zoom follows shot power, from the resting width at no power
    // to aimMaxWidth at full power, anchored on the ball (no panning).
    aimMaxWidth: 13,
    aimZoomRate: 6, // how quickly the zoom tracks the drag, 1/s
    // ...and it always zooms out far enough to show the whole aim path, clear
    // of the HUD: margins as shares of the view's width (sides) and height
    // (top: the gold; bottom: the turn label, message and inventory).
    aimFitSide: 0.06,
    aimFitTop: 0.08,
    aimFitBottom: 0.26,
    aimFitMax: 30, // tiles across at most
    // Framing: the camera fits every ball in play (plus the acting enemy)
    // with this much padding, zooming out as far as maxFrameWidth.
    framePadding: 2.2, // screen units around the framed balls
    maxFrameWidth: 22,
    zoomOutRate: 3, // exponential smoothing rates, 1/s
    zoomInRate: 1.5,
    followRate: 3, // pan smoothing, 1/s
    // Enemy phase: the camera stays on you, pulled out just enough to show the
    // enemies about to move (where they stand), up to this width; then it
    // eases back to the resting width for your shot.
    enemyPhaseWidth: 13,
    // The enemy turn: the view leaves you and frames what's moving (or about
    // to move: during the wait, the enemies whose move is coming), as tight
    // as it can, centred on them; a ball drops out enemyLinger after it
    // stops. Every moving ball counts, however far, zooming out as far as
    // it takes (it was only those within 8 tiles, and at most 14 tiles
    // across, so far patrols played out unseen). Your ball counts once it's
    // moving (knocked). Nothing moving: back to you.
    enemyMoveRange: 12, // tiles: an enemy this far from you or farther doesn't patrol at all (it was 50, in effect every enemy, and the framing zoomed out over whole levels)
    enemyLinger: 0.35, // real seconds a ball stays framed after it stops
    enemyMaxWidth: 60, // tiles across at most (in effect no limit: every mover stays in frame)
    enemyBlastBeat: 0.8, // real seconds a bomb's blast stays framed after it goes off
    deathHold: 0.8, // real seconds the camera keeps a dying enemy in frame (your shot or theirs); the turn waits for it
    // Back to your turn: the camera returns to you this many times faster than
    // it normally follows, until it has arrived (at most returnBoostSeconds).
    returnBoost: 3,
    // Trips (cameraRig startTrip): into the enemy turn and back to you, the
    // view travels on one ease-in-out curve over a fixed time (a spring was
    // tried: too busy, it swayed). Then, while enemies move, it follows them
    // with plain smoothing at enemyFollowShare of the usual rates.
    enemyTripSeconds: 2.2,
    returnTripSeconds: 1.5,
    enemyFollowShare: 0.5,
    tripGoalRate: 5, // 1/s: a trip heads for a smoothed copy of its goal, so a goal that jitters can't make the view flicker
    enemyFitRate: 3, // 1/s: how fast the real-view fit's asked-for width follows its measurement (smoothed, or it fed back and flickered)
    returnBoostSeconds: 2, // (the trip itself is returnTripSeconds)
    portalTripSeconds: 0.4, // your ball through a portal: the camera swoops after it this quick
    // The enemies wait for the camera to arrive before they move (at most enemyTurnMaxWait).
    settleDistance: 0.6, // tiles from the framing goal that count as arrived
    settleZoom: 0.12, // fraction of the goal width that counts as arrived
    // Closeness (design doc: "Camerawork"). On your turn the camera sits on
    // your ball at the baseline zoom (baseViewWidth; it used to close in so
    // your ball filled restFill of the view). During shots and enemy moves it
    // stays on you and widens to keep every moving ball in view (padding
    // followPadding), zooming out quickly and back in slowly.
    restFill: 0.157, // now only the scale a drag's power is measured at (the old resting view: your ball this share of its width)
    restZoomRate: 2.2, // 1/s, easing in to the tight view
    followPadding: 1.6, // screen units around moving balls while the camera stays on you
    followZoomOutRate: 3.5, // 1/s: widen quickly when something heads off screen
    followZoomInRate: 0.9, // 1/s: come back in slowly (a heavy lerp, so it never pumps)
    // Close calls: when your moving ball is about to reach an enemy (or an
    // enemy is rushing you), the camera swings in tight on the pair and time
    // eases to closeSlow, so you're there for the hit or the near miss.
    // Off for now: the tight zoom is kept for the kill cam and your turn.
    closeCalls: false,
    // During your shot, once your ball is slower than this (tiles/s) and
    // something else is still moving, the camera stops centring on you and
    // frames you with the movers nearest you (as it does once you've stopped).
    slowFrameSpeed: 2,
    closeGap: 1.6, // tiles between their surfaces at most
    closeTime: 0.45, // seconds to contact at most, at the speed they're closing
    closeMinSpeed: 2, // tiles/s they must be closing at least
    closeHold: 0.35, // real seconds it lingers after the moment passes
    closeWidth: 3.2, // tiles across at the tightest
    closeSlow: 0.55, // time scale during a close call
    closeZoomRate: 5, // 1/s
    // Kill cam: a kill (during a shot or the enemy move) drops time to
    // killSlow and holds tight on it for killSeconds of real time; a combo
    // kill (2+ in one shot) holds comboSeconds.
    killSeconds: 0.7,
    comboSeconds: 1.1,
    // The new kill cam (design doc: "Kill cam"), stage 1: during your shot
    // the game looks a little ahead (src/killPredict.js); when a kill is
    // coming, time slows *before* the impact, so you see it land, and stays
    // slow for killCutHold after. No zoom (the camera follows as usual);
    // the jump cut to a close-up view comes next.
    killCut: true,
    killCutWhich: 'combo', // 'all' kills (for testing) or 'combo' (only a shot's 2nd kill on)
    killCutLead: 0.45, // seconds of game time before the impact that slow motion starts
    killCutLook: 0.6, // seconds of game time the prediction looks ahead
    killCutEvery: 3, // frames between predictions
    killCutHold: 0.9, // real seconds it stays slow after the kill
    // Stage 2: the jump cut (src/killCutVantage.js). A perspective camera on
    // a ring round the impact, on the usual camera's side of the board.
    killCutJump: true, // the jump cut; without it (or with no workable camera spot) there is no kill cam slow motion either
    killCutRadius: 4, // tiles from the impact
    killCutHeight: 4.2, // tiles up (walls are 0.55): looking down steeply, so the floor fills a tall phone screen
    killCutSpread: 45, // degrees either side of the usual camera's direction (faces are drawn facing it)
    killCutLineSlack: 0.1, // spots stay on the usual camera's side of the line of action (ball to impact), unless the usual camera looks within ~6° of along it
    killCutSpots: 13, // spots tried on that arc
    killCutClear: 1.8, // tiles a spot keeps from every ball (on the ground), so none looms in front of the lens
    killCutFov: 55, // degrees across the screen (the narrow way, on a phone)
    // The view (src/render/viewCam.js): a perspective camera facing straight
    // up the table, never turning. Aiming and on the enemy turn it's high,
    // framed on the rig's look point with the rig's width across the screen;
    // on your shot it pushes in behind your ball and strafes with it (design
    // doc: Chase cam). The push-in is off for now: the high view stays all
    // the while (C turns it on to compare; never under reduce motion).
    viewFov: 40, // degrees across the screen (the narrow way), high
    viewMinDistance: 9, // tiles: framings closer than this narrow the lens instead of moving the camera in (it is about 12 out at the baseline zoom)
    viewLead: 2.5, // tiles, at the baseline zoom (in proportion to the zoom): the high view looks this far north of its framing point, so the ball sits low with the table ahead
    // The rig keeps its framing inside the level, judged for a flat view;
    // seen in perspective from the south, the near edge shows far less ground
    // and the far edge far more, so its bounds reach this far past the level.
    viewBoundsSouth: 8,
    viewBoundsNorth: 4,
    chase: false, // push in on your shot (off: the high view all the while)
    chaseBack: 2.6, // tiles south of your ball, pushed in
    chaseHeight: 2.0, // tiles up (walls are 0.55)
    chaseAhead: 1.6, // it looks this far past your ball, up the table, at ball height
    chaseFov: 70, // degrees across the screen, pushed in
    chaseSwoopSeconds: 0.7, // pushing in, after release
    chaseReturnSeconds: 0.6, // pulling back out, once the shot is over
    killCutTrack: 7, // 1/s: how fast the view turns to follow (your ball and the impact, then the kill)
    killCutLeadShare: 0.5, // before the impact, look this far from your ball toward the impact point
    killSlow: 0.3,
    killWidth: 2.8,
    timeEaseRate: 9, // 1/s: how quickly time slows and comes back
    // Camera shake when you're hurt: a short, decaying rattle of the view
    // (never of aiming). Off with shake: false or the device's reduce-motion
    // setting (a Settings switch to come).
    shake: true,
    shakeMax: 0.6, // tiles of offset at full strength (0.35 was too faint under the high camera)
    shakeSeconds: 0.5, // a full-strength shake dies away in about this long (0.35 was over before it read)
    shakeHit: 0.85, // strength of an enemy's hit (more for harder hits, up to 1; 0.45 barely showed)
    shakeBlast: 0.85, // strength of a red barrel or bomb blast
    distance: 60, // orthographic, so this only has to clear the scene
  },

  // Where faces look (src/look.js; drawn by faces.js faceRoller): a ball's
  // face slides toward the side of the ball it's looking at.
  look: {
    // Faces are painted on their balls and roll with them (faces.js faceRoller).
    capAngle: 75, // degrees: the face's cap reaches this far round the ball from its middle
    tilt: 26, // degrees the face turns toward a full look
    restElevationDeg: 38, // at rest a face looks out at this angle above level, toward the camera's side (the camera is at camera.elevationDeg, 58)
    restSpeed: 0.05, // tiles/s: slower than this a ball is at rest (its face rolls freely until then)
    iceSpinDecay: 2.5, // 1/s: sliding on ice, a face's spin coasts and eases out at this rate
    walkElevationDeg: 12, // a walker (a spider) looks this far above level the way it's going
    walkTurnRate: 12, // 1/s: how quickly a walker turns to face the way it's going
    restBeat: 0.35, // seconds at rest, with the face where it fell, before it turns round to the front
    frontRate: 9, // 1/s: how quickly it then comes round (and follows the look)
    moveMin: 0.15, // tiles/s: slower than this isn't "moving"
    moveFull: 2, // tiles/s: from here up it looks fully along its way; slower, the look eases back to centre
    reactSeconds: 1, // a ball that's hit looks at its attacker, and balls near a blast at the blast, this long
    blastRadius: 3, // tiles: balls this close to a red barrel or bomb going off (with no wall between) look at it
    watchRange: 7, // tiles: during the enemy move, your ball watches the nearest moving enemy this close
    heroIdleSeconds: 5, // your ball waits this long with nothing to look at before glancing about
    idleMin: 2, // seconds between an enemy's idle glances (random in between; yours too, after the wait)
    idleMax: 6,
    glanceSeconds: 1, // how long a glance lasts before the face drifts back to centre
    winceRate: 18, // 1/s: a hurt enemy's face stops rolling and swings round this fast to look at whoever hit it, wincing
  },

  render: {
    // Reaching the exit (game.js reachExit): your ball glides into the middle
    // of the exit tile (momentum damped by exitGlideDamping, pulled in by
    // exitGlidePull, 1/s and 1/s²), then after exitGlideSeconds rolls a little
    // way down the stairs, sinking, shrinking and darkening, over
    // exitDescendSeconds.
    fallSeconds: 0.5, // a ball falling in a pit or lava drops out of sight over this
    // The shadows things cast on the floor (src/render/floorShadow.js): a
    // soft sun, and the open sky a thing hides near its foot. `sun` and `sky`
    // are how much each darkens the floor when fully hidden (0 to 1).
    floorShadow: {
      color: 0x080a12,
      sun: 0.72,
      sky: 0.5,
      fall: [0, 0], // tiles a shadow falls, right and down the screen, per tile of height: none, straight underneath
      sunSize: 0.7, // the sun's width, the same way: wider is softer, and spreads further past the thing
      sunRays: 48,
      skyRays: 64,
      itemSoft: 0.2, // the sun's width for the small floating pickups, a share of that (or theirs would blur away)
      itemDark: 0.6, // how dark theirs get, a share of the rest's
      itemGrow: 1.3, // and their shadows are this much bigger than they are, to show round them
    },
    halfWallShare: 0.5, // a half-wall's height as a share of a wall's: one course of stone
    pitDepth: 1.4, // how far a bottomless pit's walls are drawn down before the black
    lavaDepth: 0.35, // how far below the floor the lava lies
    // The exit: stairs down into the dark (levelView stairsExit).
    stairs: {
      opening: 0.78, // tiles across the opening
      frame: 0.11, // the stone frame's width round it
      frameHeight: 0.05, // standing this proud of the floor
      frameShade: 0.8, // the frame's stone, darker than the half-walls' tops
      depth: 0.42, // the steps fall this far across the opening (shallower than the camera's view down, so each step shows)
      steps: 8,
      light: 0x7a6656, // the top steps: warm worn stone, falling off into black (no coloured light)
    },
    exitDescendSeconds: 1.0, // your ball goes down the steps, shrinking into the dark
    exitGlideSeconds: 0.45,
    calloutSeconds: 1.3, // how long a callout (bonus, Combo Kill, Bonus turn) stays
    // Finding an artifact spins like a prize wheel: the new card flicks
    // through others, the first after pickSpinStart seconds, each wait
    // pickSpinGrow times the last, landing once a wait would reach
    // pickSpinEnd (about 2 s, a dozen flicks, in all).
    pickSpinStart: 0.045,
    pickSpinGrow: 1.22,
    pickSpinEnd: 0.45,
    cardTossDelay: 1.0, // a knockout: a beat after it (seconds), your artifacts are tossed up...
    cardTossSeconds: 1.3, // ...and fall off the screen, over this long...
    cardTossHeight: 3.5, // ...first rising this many card heights...
    cardTossScale: 1.6, // ...swelling to this size, hanging there a moment, then dropping away
    bonusLineSeconds: 0.33, // Bonuses Earned: a line about three times a second
    calloutBeat: 0.45, // the least time between two callouts: a newer one pushes the older up after this beat
    exitGlideDamping: 7,
    exitGlidePull: 45,
    exitFadeSeconds: 0.3,
    // Ice puddles (iceView): size and corner rounding in tiles, opacity when
    // fresh, the share of it left in the move after, and how fast they ease.
    icePuddleSize: 0.92,
    icePuddleCorner: 0.22,
    iceOpacity: 0.6,
    iceOldShare: 0.5,
    iceFadeRate: 4,
    maxAspect: 9 / 16, // desktop browsers get a portrait column like a phone
    maxPixelRatio: 2,
    // Adaptive resolution: every adaptiveSeconds, if the frame rate was under
    // adaptiveMinFps, the pixel ratio steps down by adaptiveStep (to no less
    // than minPixelRatio), trading sharpness for smoothness on slower phones;
    // if it was at adaptiveUpFps or better, it steps back up (to no more than
    // where it started). It used to only step down, so one slow moment (a big
    // burst of effects) left the whole game soft and blocky for the rest of the
    // session: your faces "too thick" report.
    adaptive: true,
    adaptiveSeconds: 1.5,
    adaptiveMinFps: 50,
    adaptiveUpFps: 58,
    adaptiveUpWait: 8, // seconds after a step down before it tries sharper again
    adaptiveUpRetreat: 6, // a step down this soon after a step up caps it below that sharper level for good
    adaptiveStep: 0.25,
    minPixelRatio: 1,
    // The mockup's walls stand a bit taller than the ball; kept lower here so a
    // ball just behind a wall stays visible. Raise toward 0.8 for the mockup look.
    wallHeight: 0.55,
    // Past the level's edge, rings of wall-top brickwork, each a tile wide and
    // darker than the last by this factor, until they're black, meeting the
    // black beyond (colors.background) with no horizon.
    borderRings: 24,
    borderFade: 0.8,
    heroFinish: 'ivory', // your ball: 'ivory' (a cue ball) or 'silver' (the old chrome)
    // Basic enemies wear a simple helmet: a grey cap (the top of a sphere a
    // little bigger than the ball) with a darker rim, rocked back away from
    // the face (following it as it looks around, and to the kill cam), so
    // the two never fight. It pops off and tumbles away when the enemy dies.
    helmet: false, // hidden for now: from the top-down views their orientation looks silly
    // Floating fists (a Goblin's one, a Brute's two): off at your request,
    // so no enemy has hands. True brings them back.
    enemyFists: false,
    // Basic enemies are goblins (green, colors.enemy): a floppy felt hat that
    // stays upright while the ball rolls under it, and a floating fist (see enemyFists).
    // A Rubber's death (enemyView die 'deflate'): a balloon losing its air,
    // flattening into a pancake on the floor.
    deflate: {
      seconds: 1.2, // the whole thing
      flatShare: 0.6, // of which it shudders down flat and spreads out...
      holdShare: 0.2, // ...lies there as a pancake this share of it, then shrinks away
      spread: 1.35, // its width as a pancake (share of the ball)...
      flat: 0.07, // ...and its height (flattened onto the floor)
      shake: 0.13, // the shudder's reach, in ball radii, easing off as it goes
      shakeHz: 22,
    },
    // Breathing at rest (src/render/breathe.js), for you and every enemy.
    breath: {
      depth: 0.04, // the swell: this much taller (and half that narrower)
      calmHz: 0.3, // breaths a second at ease
      fastHz: 0.75, // worked up: an enemy that sees you, you on the enemy turn
      stillSpeed: 0.6, // tiles/s: the breath fades in below this
    },
    // Blinking, for you and every enemy with a face (src/render/blink.js).
    blink: {
      seconds: 0.12, // eyes shut
      minGap: 2, // seconds between blinks, at random in between
      maxGap: 6,
      doubleChance: 0.25, // sometimes twice in quick succession...
      doubleGap: 0.15, // ...this far apart
    },
    goblin: {
      hatColor: 0x6e4526, // brown felt
      hatSeat: 0.72, // the brim's distance out from the ball's centre, in radii
      hatForward: -1.0, // radians: tipped back, onto the back of the head: seen from the high camera, a hat square over the face (which looks out at look.restElevationDeg) would hide its eyes under the brim
      hatFlop: 0.6, // how far the tip flops over, as a share of the cone's height
      hatLean: 0.06, // radians of lean per tile/s of speed (back from the motion)
      hatSpring: 90, // the lean's spring...
      hatDamp: 9, // ...and damping (it wobbles a little, then settles)
      hatLook: 0.3, // radians the hat tilts toward a full look (with the face)
      hatLookTurn: 0.45, // radians it turns toward a look to the side
      fistOut: 1.35, // the fist's place: this many radii out to the right...
      fistUp: 0.6, // ...and up
      labelLift: 0.32, // tiles: its HP bar and "!" sit this much higher, clear of the hat
      earLength: 0.55, // its tiny pointy ears: length, in ball radii...
      earWidth: 0.15, // ...base radius...
      earUp: 0.2, // ...how far above the face's middle they sit...
      earLift: 0.45, // ...and radians they tip up from straight out
    },
    // A Rubber's beach ball (your mockup): gores round it, from the face round.
    // Bloom (src/render/bloom.js): glowing things bleed soft light past
    // their edges. Selective: only things marked to glow feed it.
    // A Lava Golem (your sheet): the Golem's rock-chunk body in dark crust,
    // a molten core glowing through the seams, and glowing hole faces.
    lavaGolem: {
      color: 0x4a2218, // the crust
      seamColor: 0xe8500e, // the seams' walls, molten
      chunks: 14,
      detail: 14,
      bulge: 0.15,
      chunkVary: 0.4,
      seamDepth: 0.3, // deep enough that the core shows through
      seamWidth: 0.13,
      toneVary: 0.25,
      faceFlat: 0.6,
      faceOut: 1.09,
      coreColor: 0xff6a14, // the molten core
      coreRadius: 0.93, // ball radii
    },
    // A Golem (your concept, docs/concept/golem.png; src/render/enemyView.js
    // golemRock): a ball of rounded rock chunks with dark seams, its face
    // holes in the rock.
    golem: {
      // Stones (golemStones): the body is tightly packed stone masses, each
      // cut by a few flat planes (broad low-poly facets), with wide dark
      // V-shaped crevices between them; a heavy brow stone over each eye and
      // a broad jaw stone under the mouth.
      stones: {
        count: 15, // stones round it (besides the brow and jaw stones)
        facets: 4, // flat planes cutting each stone
        tilt: 0.6, // how far its facets tip from facing straight out
        height: [0.98, 1.04], // how far out a stone stands (ball radii), varied
        crevice: 0.24, // the crevices' width (on the unit sphere)
        creviceDepth: 0.17, // and depth (ball radii)
        creviceColor: 0x24100a, // dark: they read as gaps
        // Several shades of terracotta and sandstone, one per stone.
        palette: [0xc0805a, 0xb06c47, 0xd09868, 0xa45f3c, 0xc98d5f, 0xd6a878, 0xb8774f],
        facetTone: 0.14, // each facet a little lighter or darker
        brow: 1.07, // the brow stones stand this far out (ball radii)
        jaw: 1.06,
      },
      color: 0xc0805a, // the rock (terracotta)
      seamColor: 0x4a2414, // the seams between chunks
      chunks: 14, // rock chunks round it
      detail: 14, // the sphere's subdivision (20·(detail+1)² facets: flat-shaded, chiselled)
      bulge: 0.15, // how much each chunk domes out (ball radii)
      chunkVary: 0.4, // chunks bulge more or less than each other
      seamDepth: 0.13, // how deep the seams sink (ball radii)
      seamWidth: 0.09, // how wide (on the unit sphere)
      toneVary: 0.2, // chunks lighter or darker than each other
      faceFlat: 0.6, // how much the face's patch is smoothed down so the face holes lie on it (0..1)
      faceOut: 1.09, // its face holes sit this far out (ball radii)
    },
    // Motion trails (src/render/trails.js): a fast ball's short fading streak.
    trails: {
      on: true,
      minSpeed: 2.5, // tiles/s: slower balls leave none
      fullSpeed: 8, // tiles/s: at this speed it's at full strength
      seconds: 0.3, // how long a point of it lasts (its length; it was 0.14, too short to notice, your note)
      width: 0.95, // its half-width at the ball, in ball radii (it tapers to nothing)
      opacity: 0.8, // (additive: it glows on the floor)
      taper: 0.8, // how its width narrows to the tail (1 straight, lower stays fuller longer)
      fade: 2, // how its opacity falls off to nothing at the tail (higher fades sooner)
    },
    // Squash and stretch (src/render/squash.js): a ball squashes along the
    // line of any impact (walls, barrels, balls) and springs back. A damped
    // spring: stiffness (1/s²; its wobble rate is √stiffness/2π Hz) and
    // damping (1/s); perSpeed is the squash per tile/s of impact, up to max.
    squash: {
      on: true,
      minSpeed: 0.8, // tiles/s: gentler touches don't squash
      default: { stiffness: 900, damping: 26, perSpeed: 0.014, max: 0.18 },
      rubber: { stiffness: 380, damping: 5, perSpeed: 0.03, max: 0.3 }, // the beach balls: loose, a long wobble
      hero: { perSpeed: 0.012, max: 0.15 },
      brute: { perSpeed: 0.007, max: 0.1 }, // heavy
    },
    bloom: {
      on: true, // (B in the game switches it, to compare)
      strength: 0.55, // how strong the glow is
      radius: 0.4, // how far it spreads (0..1)
      resolution: 0.5, // its buffers, as a share of the screen's (a soft blur: cheap at half size)
      lavaBloom: 0.5, // the lava's share of the bloom (halved at your request)
      lavaGlow: 1, // (extra brightness on the lava's seams, sparks and chevrons: none needed now the bloom is selective)
      chevronGlow: 1,
      sparkGlow: 1,
    },
    // Your held sword and shield (src/render/heldGear.js): the pickups' 3D
    // models, floating at your ball's sides.
    // Held as if in hands: each placed by `side` (ball radii to the
    // screen's right, negative: left) and `front` (ball radii toward the
    // camera), `lift` (tiles off the floor; their models stand on y = 0),
    // `lean` (radians back from the camera, so its face turns up to it),
    // `turn` (radians about upright) and `tilt` (radians, + leaning left).
    heldGear: {
      scale: 1.0, // of the pickup's size
      // The shield, braced across your front, low on your left, overlapping you a little.
      shield: { side: -0.75, front: 1.45, lift: 0.27, lean: 0.4, turn: -0.5, tilt: 0, scale: 1.0, phase: 0 },
      // The sword, close in at your right, angled out like a grip.
      sword: { side: 1.15, front: 0.25, lift: 0.1, lean: 0.7, turn: -0.2, tilt: -0.55, scale: 0.95, phase: Math.PI },
      bob: 0.025, // tiles they bob up and down at rest...
      bobHz: 0.6, // ...this often
      // Rolling: they trail behind your motion on a soft spring and rock in time with the roll.
      lagPerSpeed: 0.025, // tiles of trail per tile/s of speed...
      lagMax: 0.16, // ...up to this
      lagRate: 7, // 1/s: how quickly they settle
      sway: 0.3, // radians they rock either way at speed...
      swaySpeed: 4, // ...reached at this speed (tiles/s)
    },
    // Arrow tiles (boosters): a dark inset plate with glowing chevrons
    // pointing the way they push (still: their drift is off, at your request).
    boost: {
      color: 0x5fe0ff, // the chevrons' glow
      opacity: 0.6, // ...how strongly they glow (drawn additively over the floor)
      plate: 0.32, // how dark the plate under them is (0 none, 1 black)
      scroll: 0, // tiles per second the chevrons drift along their arrows (0: still; it was 0.6)
    },
    // Portals (levelView portalDecal): a swirling disc in a glowing ring.
    portal: {
      radius: 0.44, // tiles (a ball goes through a little sooner, at portalRadius from its middle)
      spin: 0.9, // radians a second, the rim
      innerSpin: 2.2, // the middle turns this many times as fast
      ringGlow: 1.6, // the ring's colour past white, so it blooms
    },
    // A training dummy (your mockup), drawn for how it reads at play size.
    dummy: {
      faceElevationDeg: 44, // its face is projected onto the sack from this far above level, toward the camera, so it reads square on from above
      faceScale: 1.3, // the face's features, against the first draft
      hem: 0.68, // the burlap reaches this far down the sphere (top to bottom), the watermelon below
      weave: 26, // texture pixels between strands of burlap (512 round the ball): coarse, so the weave reads at play size
      seamU: 0.43, // where round the ball the rope seam runs (0.25 is the front; 0.5 its right side)
      ropeColor: 0xd9c08a, // sand
    },
    // A Ghost (your mockup; src/render/enemyView.js ghostSheet): the ball
    // under a white sheet, gliding (it turns to face the way it goes, never rolling).
    ghost: {
      color: 0xf2f2f6, // the sheet (white, a touch cool)
      dome: 1.06, // the dome over its head, in ball radii (a little bigger than the ball)
      hem: 1.22, // how far out its hem flares on the floor (ball radii)
      folds: 0.09, // how deep its folds are at the hem (a share of its radius)
      foldCount: 7, // folds round it
      hemWave: 0.12, // how much the hem's edge waves up and down (ball radii)
      faceOut: 1.08, // its face sits on the sheet, this far out (ball radii)
    },
    // The All-Seeing Eye (your mockups; src/render/enemyView.js): a veined
    // eyeball whose iris always looks at you, green, turning red (and the
    // white flushing pink) while it can see you plainly.
    eye: {
      irisCalm: 0x2fa37a, // green
      irisAngry: 0xd8261c, // red
      flush: 0xffb4a8, // the white's tint while it sees you (it brings the veins out)
      flushShare: 0.75,
      irisSize: 0.56, // the iris's radius, in ball radii
      lookElevationDeg: 38, // how far up toward the camera its gaze tips (straight at you on the ground would be edge-on)
      turnRate: 9, // 1/s: how fast its gaze follows you
      throb: 0.035, // while it sees you it throbs (squash and stretch), this much
      throbHz: 2.2,
    },
    // A Tarantula (your concept sheet): a hairy brown ball on eight short
    // legs. It never rolls: it turns to face the way it's going and walks
    // there, its legs stepping in time with the distance it covers.
    tarantula: {
      legColor: 0x3a2214, // its legs, darker than its body
      lift: 0.14, // its body stands this far up on its legs, in ball radii
      hipHeight: 0.3, // hips this far below the body's middle (ball radii)...
      hipOut: 0.78, // ...this far out from it...
      kneeOut: 0.5, // ...the knee this far further out...
      kneeUp: 0.55, // ...and up from the hip (the legs arch up and out, then down)...
      footOut: 0.85, // ...the foot this far out from the hip, on the floor
      legWidth: 0.1, // leg thickness (radius, ball radii)
      spread: [42, 14, -16, -44], // degrees each pair of legs points ahead of straight out (front to back)
      stride: 0.42, // tiles walked per full step cycle (each set of four legs lifts once)
      stepLift: 0.5, // radians a stepping leg lifts...
      stepSwing: 0.32, // ...and swings forward and back
      walkSpeed: 1.2, // tiles/s at which the step reaches its full size (slower, smaller steps)
      bristles: 150, // hairs sticking out of its body...
      bristleLength: 0.3, // ...this long (ball radii)...
      bristleWidth: 0.075, // ...and this thick at the base
      bristleColor: 0x4a2716,
      faceClearDeg: 50, // none within this angle of its face
      labelLift: 0.06, // tiles: its HP bar sits a little higher (it stands up on its legs)
      // Knocked by anything (a ball, a wall, a barrel), it tumbles out of
      // control: it rolls like any ball, legs curled in and flailing; as it
      // comes to a stop it hops up, rights itself in the air and lands on its legs.
      curlLift: 1.15, // radians its legs curl up while it tumbles...
      flail: 0.35, // ...and flail this much either way...
      flailHz: 5, // ...this fast
      rightSpeed: 0.35, // tiles/s: slower than this, a tumbling one hops up to right itself...
      rightSeconds: 0.5, // ...taking this long, hop to landing...
      rightHop: 0.45, // ...this high (tiles)
      landSquash: 0.16, // and squashing this much as it lands
    },
    beachBall: {
      gores: [0xf6ecdc, 0x5aa6e8, 0xf6ecdc, 0xf6c445, 0xf6ecdc, 0xf06ba8], // cream, blue, cream, yellow, cream, pink
      goreOffset: 0.8333, // turns the stripes round so a cream gore sits centred under the face (the face is at u = 0.25)
    },
    // A Jekyll's nightcap (your mockup): lavender, flopping over to one side,
    // a paler rolled cuff and a gold tassel at its tip.
    nightcap: {
      color: 0x9f6fd0, // purple (your mockup)
      cuffColor: 0xf3dfe6, // a pinkish cream cuff
      tasselColor: 0xe8b42a, // gold
      size: 1.05, // the rim's radius, in ball radii
      height: 2.0, // the cone's height before it flops, in ball radii
      flop: 0.6, // how far the tip flops over sideways (share of the height)
      droop: 0.45, // ...and down
      seat: 0.55, // the rim's distance up from the ball's centre, in radii
      forward: -0.62, // radians tipped back, so the face shows
      labelLift: 0.35,
    },
    // A Sticky Icky's spiked slime helm (your mockup): a dark steel-blue dome,
    // rim band and rivets, steel spikes, neon lime goop blobs and a drip.
    stickyHelm: {
      domeColor: 0x3a5a9a,
      bandColor: 0x6b86b8,
      spikeColor: 0xa9c0dc,
      goopColor: 0xb6ff2e, // neon lime (its body's goop blobs too)
      size: 1.08, // the dome's radius, in ball radii
      lift: 0.05,
      forward: -0.75, // radians tipped back, so the face shows
      spikes: 5, // round the dome (plus one on top)
      spikeLength: 0.5,
      labelLift: 0.3,
    },
    // A Brute (your mockup): a steel helmet with a rim band, rivets, a
    // pyramid stud and a red plume (upright, wobbling, off at 1 HP like the
    // hats); a snout and tusks on its face; two big fists; a shaggy coat of
    // fur tufts.
    brute: {
      helmetColor: 0x6d6f78, // steel
      bandColor: 0x9a9ca4, // its rim band, lighter
      studColor: 0xd9b46a, // the stud and rivets: brass
      plumeColor: 0xc4402c, // red feathers
      helmetSize: 1.08, // the dome's radius, in ball radii
      helmetForward: -0.65,
      helmetLift: 0.1, // in ball radii: raised a titch, clear of the fur // radians tipped back, so the face shows under the rim
      plumeLength: 1.1, // feathers, in ball radii
      tuskColor: 0xcdbf9a, // old ivory (a little dingy, as in your sketch)
      tuskLength: 0.4,
      toothWidth: 0.3, // its two teeth: big, wide and square-topped
      fistSize: 0.42, // its fists, in ball radii (a goblin's is 0.4 of a smaller ball)
      fistOut: 1.12, // where they float: this many radii out to each side...
      fistUp: 0.45, // ...up...
      fistForward: 0.45, // ...and forward
      tufts: 120, // fur tufts over the ball (fewer show: none on the face or under the helmet's crown)
      tuftLength: 0.5, // in ball radii
      tuftWidth: 0.17,
      tuftLift: 0.22, // how far each lock's point lifts off the ball
      tuftTop: 0.82, // no locks grow above this height on the ball (-1 bottom to 1 top): that's under the helmet
      tuftShadeMin: 0.62, // the tufts' shades of its brown, darkest...
      tuftShadeMax: 0.95, // ...to lightest
      faceClearDeg: 48, // degrees round the face's middle kept clear of tufts
      labelLift: 0.35, // tiles: its HP bar and "!" sit this much higher, clear of the helmet and plume
    },
    // An Ice ball's ushanka (your mockup): a quilted purple crown, a brim of
    // cream fur puffs, earflaps hanging at the sides of the face with fur
    // trim, and a green button on one flap. It stays upright on top while the
    // ball rolls or slides, wobbles like the goblin's hat (the same spring)
    // and flies off when it dies.
    ushanka: {
      crownColor: 0x84c0ea, // pale sky blue (your second mockup; it was purple, which sank into the dark floor)
      quiltColor: 0x4a84b3, // the quilting's stitched lines
      furColor: 0xffffff, // white
      buttonColor: 0xe2a72c, // gold
      crownHeight: 1.45, // the dome stretched this tall, so it reads from the high camera
      size: 1.15, // the crown's radius, in ball radii (the mockup's is about 1.4: smaller, so it doesn't hide the face from the high camera)
      forward: -1.0, // radians tipped back, onto the back of the head (as the goblin's hat): the brim must clear the eyes
      puffs: 7, // fur puffs across the forehead, flap to flap
      furInset: 0.5, // radians the fur stops short of each side, so it ends at the flaps (0.12 still wrapped round them)
      puffSize: 0.27, // their radius, in ball radii
      flapDrop: 0.75, // how far the earflaps hang below the ball's middle, in ball radii
      labelLift: 0.2, // tiles: its HP bar and "!" sit this much higher, clear of the hat
    },
    helmetColor: 0x5f646d, // steel grey (lighter greys read beige under the torch)
    helmetRimColor: 0x3b3f46,
    helmetScale: 1.1, // of the ball's radius
    helmetCover: 1.15, // radians of sphere from the top (about the top third)
    helmetClear: 1.85, // radians kept between the face's middle and the helmet's crown: it rocks back as far as that takes (further when the face looks up)
    helmetTiltMin: 0.35, // radians it always rocks back at least...
    helmetTiltMax: 1.35, // ...and at most
    helmetRockRate: 10, // 1/s: how fast it rocks to follow the face (a wobble, not a snap)
    wallOutlines: false, // the mockup's walls read by shading alone
    strokePx: 1.4, // the thin black stroke round every ball, object and pickup: this many screen pixels, at any zoom, on top of its hull's own scale
    outlineScale: 1.04, // inverted-hull outline thickness for balls
    // Your ball's outline: green and thicker, at all times (testers lost track
    // of their ball in fast, busy shots). The turn ring's green.
    heroStroke: { color: 0x6fd14b, scale: 1.16 },
    // Enemy HP bars get one notch per HP and grow with max HP, so a tougher
    // enemy has a visibly longer bar. Pixels.
    hpBarPxPerHp: 6,
    hitFlashSeconds: 0.28, // the hero glows red this long when an enemy hits it
    // The hero's face: confident at rest, determined while aiming and during
    // its shot, and an "ouch" face for this long after taking a hit.
    heroOuchSeconds: 0.8,
    // Spotting you: an enemy hops once in place (with its "!" and cry), so
    // you notice who just saw you. A quick arc up and down, with a little
    // stretch on the way up and a squash as it lands; its shadow stays put.
    enemyHopHeight: 0.35, // tiles at the top of the hop
    enemyHopSeconds: 0.3,
    enemyHopSquash: 0.18, // how much it squashes (and stretches)
    snoreSeconds: 2.6, // a dozing Jekyll's snore: one breath in and out takes this long...
    snoreOpen: 0.45, // ...its mouth open (an "o") for this share of it
    rageShake: 0.06, // an enraged Jekyll shakes this far (in ball radii)...
    rageShakeHz: 9, // ...this fast...
    rageHopEvery: 0.85, // ...and hops in place about this often (seconds)
    enemyHopRearm: 0.4, // seconds out of sight before spotting you again earns another hop (sight flicker at a corner doesn't)
    enemyOuchSeconds: 0.8, // an enemy hurt but not killed wears the ouch face (>.<) this long
    dangerHp: 1, // at this HP or less, a soft red glow pulses around the screen edge
    // Labels about you (gold, health, gear...) ride along above the ball.
    // false: they stay at the spot where they were earned, like enemy labels.
    heroLabelsFollowBall: true,
    hpBarMinPx: 14,
    // A key you pick up flies to the middle of the screen, spinning and
    // growing, holds there a moment, then flies into its HUD slot.
    keyToCenterSeconds: 0.45,
    keyHoldSeconds: 0.45,
    keyToSlotSeconds: 0.5,
    keyCenterScale: 3.9, // its size in the middle, relative to the HUD icon (20px)
    keySpinTurns: 1.6, // turns per second while it spins
    itemXrayOpacity: 0.6, // floor pickups hidden behind a wall show through it as a silhouette this opaque
    // While you aim (dragged past the cancel ring), walls and doors between
    // the camera and your ball or aim path fade to this opacity, over these
    // distances (tiles, on the ground behind the wall) around the ball and the path.
    seeThroughOpacity: 0.25,
    seeThroughSeconds: 0.15, // time to fade in or back out
    seeThroughBallRadius: 1.0,
    seeThroughPathRadius: 0.45,
  },

  // Flat greys from the mockup.
  // Lighting (src/render/lighting.js): light pools on the flat floor and
  // walls, plus a few real lights for the round objects.
  lighting: {
    ambient: 0.36, // the floor and walls away from any pool (1 = their full colour)
    cutAmbient: 0.06, // during the kill cam's cut: the room sinks into darkness; the light pools (your torch, enemies) keep the action lit
    cutDarkenSeconds: 0.25, // how long it takes to darken (and to come back)
    maxPools: 24, // pools drawn at once: flashes, your torch, then the nearest
    torchColor: 0xffb46a, // warm
    torchPool: 2.8, // added light at your ball's centre
    torchPoolRadius: 3.8, // tiles
    torchLight: 7, // the real point light's intensity, for nearby objects
    torchRadius: 6, // tiles it reaches
    torchHeight: 1.4,
    enemyPool: 2.0, // tinted by the enemy's colour
    enemyPoolRadius: 2.4,
    chestPool: 1.8, // gold, while it's closed
    chestPoolRadius: 2.0,
    chestFadeSeconds: 0.6, // an opened chest's glow dies away over this
    // Pickups that are easy to miss: a light under them, breathing slowly.
    // (Strengths as they are: a theme's `pools` scale leaves these alone.)
    itemPools: { sword: { color: 0xb4d2ff, pool: 3.4 }, shield: { color: 0x9accff, pool: 3 } }, // silvery on the Meadow's brown earth (the Dungeon's blue slate needs its own: `sword` in its theme's torch); pale blue
    itemPoolRadius: 1.15,
    itemPulseHz: 0.5,
    itemPulseDepth: 0.3, // how far it dims between peaks
    explosivePool: 1.2, // a low red glow
    explosivePoolRadius: 1.8,
    exitColor: 0x4a78d8, // the exit's glow, from the stairwell: a muted blue (it was green)
    lavaColor: 0xff6a2a, // lava's glow
    lavaPool: 1.6,
    lavaPoolRadius: 1.7,
    exitPool: 0, // no glow at the exit (a blue one tinted the floor purple); above 0 it pulses at its peak
    exitPoolRadius: 1.4,
    exitPulseHz: 1, // the glow breathes slowly, once a second
    exitPulseDepth: 0.45, // how far it dims between peaks (share of its strength)
    flashColor: 0xffb04a, // an explosion's flash
    flashPool: 6,
    flashPoolRadius: 6,
    flashLight: 14,
    flashRadius: 7,
    flashSeconds: 0.45,
    ambientLight: 0.85, // the scene's lights, for the round objects
    sunLight: 2.0,
    vignette: 0.55, // darkness at the screen's corners (0 = none)
  },

  // Effects (src/render/effects.js): particles, barrel debris, floor marks.
  effects: {
    boltColor: 0xa8dcff, // the Bug Zapper's lightning
    boltWidth: 0.08, // tiles across its bright core (about 10x the old 1px line), in a glow 2.8x as wide
    boltSeconds: 0.35, // how long it takes to fade
    maxParticles: 600, // per layer (glowing and soft)
    particleScale: 1.7, // all particle sizes
    maxDebris: 120, // 3D pieces (staves, shards, rocks, goop drops) in flight or settling, per shape
    // Deaths by kind (game.js deathFx; design doc: Death sequences): an Ice
    // ball shatters into faceted shards, a Golem crumbles into tiny rocks
    // that bounce and roll, shrinking as they go, a Sticky Icky bursts into
    // goop drops that stain the floor where they land, a Gold ball vanishes
    // in gold dust, a Training Dummy bursts into wooden staves like a barrel.
    deaths: { shards: 16, rocks: 9, drops: 18, dropStain: 0.35, goldDust: 45 },
    // Blood and goop thrown by hits (effects.spray; game.js bleed), for the
    // kinds listed in `bleeders`: drops leave the struck ball's far side along
    // the hitter's direction and stain the floor where they land, in place of
    // the painted splat. More drops for harder hits, more still for a sword.
    spray: {
      cone: 0.55, // radians either side of the hit's line (a few go wider)
      carry: [0.25, 0.7], // share of the impact speed the drops leave with
      up: [0.8, 2.2], // tiles/s upward
      hitDrops: [3, 1.1], // a hit: this many, plus this many per tile/s of impact
      killDrops: [8, 2], // a kill: the same
      maxDrops: 32,
      swordDrops: 1.7, // a sword hit throws this many times as many
      killStain: 1.25, // a kill's stains a little bigger
    },
    // Who bleeds by spray, and in what: goblins green blood, Sticky Ickies
    // their bright lime goop (render.stickyHelm.goopColor). Others keep the splat.
    bleeders: { goblin: 0x4cb82c, sticky: 0xb6ff2e },
    iceStain: 0xbfe9ff, // where an Ice ball's shards land: a pale icy melt
    // A Ghost's hits puff little clouds (clusters of soft circles) along the
    // blow that float up, swell and fade; its death is one big smoke puff.
    ghostPuff: {
      color: 0xeef2ff,
      circles: 4, // circles per cloud
      bunch: 0.07, // tiles: how tightly they're bunched
      size: [0.14, 0.24],
      rise: [0.25, 0.6], // tiles/s upward at first...
      lift: 0.5, // ...and they keep rising (negative gravity)
      drag: 1.6,
      grow: 1.1,
      alpha: 0.5,
      life: [0.8, 1.3],
      hitClouds: [2, 0.4], // a hit: this many clouds, plus this many per tile/s of impact
      deathClouds: 10,
    },
    stavesPerBarrel: 7,
    minHitSpeed: 1.2, // tiles/s: softer contacts make no dust or sparks
    // Hits off walls, barrels and balls, turned up so they read from the
    // high camera: particle sizes and counts are multiplied by these, and a
    // quick white flash marks the point of impact (its size in tiles at full
    // speed; slower hits flash smaller).
    hitSize: 4,
    hitCount: 2.2,
    impactFlash: 1.6,
    impactFlashSeconds: 0.2,
    // Splats: paint-like splatters on the floor in the ball's own colour,
    // staying for the level (the oldest go past maxSplats per shape).
    maxSplats: 120,
    splatHitSize: 0.7, // tiles across, a hit
    splatKillSize: 1.5, // a kill (plus a streak the way it was knocked)
    splatOpacity: 0.55, // the floor shows through, like a stain
    splatWallReach: 1.4, // tiles: a ball knocked toward a wall this close spatters it too
    splatWallMax: 0.5, // tiles across at most on a wall (walls are 0.55 high)
    hitStopHit: 0.035, // seconds the action freezes on a hit that does damage (a kill freezes longer)
    dustColor: 0xb8aa98,
    // A hit on a wall of earth (themes with `dirt`): particles thrown, at the
    // softest hit and how many more at full speed (three colours of each), and
    // the most clods, with their size (1 is a Golem's rock).
    dirt: { dust: [2, 4], crumbs: [2, 7], clods: 6, clodSize: [0.16, 0.36] },
    sparkColor: 0xffe2a0,
    fireColor: 0xff9a2a,
    emberColor: 0xffc860,
    smokeColor: 0x3a3330,
    glintColor: 0xffe27a,
    ringRadius: 2.2, // tiles a blast's shockwave ring grows to
    ringSeconds: 0.45,
    scorchSize: 1.8, // tiles across; scorch marks stay for the level
    // Your knockout: the ball sheds its skin in a big spray of ivory chips,
    // and the skull leaves a trail of dark smears as it rolls.
    shedFlakes: 120,
    metalColor: 0xf2ead8, // the chips (ivory, to match the cue ball)
    metalDarkColor: 0xb8aa8c,
    maxBlood: 160,
    bloodColor: 0x2b2d31, // the trail: one dark grey, like oil
    bloodOpacity: 0.85,
    bloodSeconds: 6, // each dab fades away over this
    bloodSpacing: 0.18, // tiles rolled between dabs
    bloodSize: 0.3, // tiles across, at the skull's slowest (bigger when fast)
    hitStopKill: 0.06, // seconds the action freezes on a kill
    hitStopBlast: 0.08, // and on an explosion
  },

  // Procedural textures (src/render/textures.js), drawn at load.
  textures: {
    pxPerTile: 128, // texture resolution
    floorTiles: 4, // the flagstone texture covers this many tiles each way
    grout: 0.5, // grout lines' tone (0.8 = the baked colour)
    groutPx: 3,
    stoneTone: 0.07, // each stone's tone varies this much either side
    bigStones: 0.25, // share of floor stones that span a whole tile (2×2 half-tile cells)
    wallCourses: 2, // rows of near-square blocks up a wall's side
    shadePxPerTile: 12, // corner-shade map resolution
    shadeBlurTiles: 0.35, // how far the floor darkens out from a wall
    shadeDepth: 0.45, // how dark the floor gets right at the wall (0 = off)
    // The dungeon's look ("Classic Cool Moonlit", src/render/moonlit.js):
    // weathered, hand-cut slate. The textures carry their colour, painted in
    // these sRGB colours (the theme tints them near white). Sizes in tiles.
    moonlit: {
      floor: 0x465468, // slate paving
      mortar: 0x232a35, // the dark joints
      wallTop: 0x9da4af, // the coping on the walls
      capJoint: 0x363c46, // the joints between coping stones
      wallFront: 0x656e7b, // wall faces (the theme shades side and back faces darker)
      faceMortar: 0x2c323c,
      earth: 0x4a3f38, // the ground outside the walls
      earthStone: 0x756c66, // the stones half buried in it
      moss: 0x596347,
      mossShadow: 0x414b36,
      mossLight: 0x6b7653,
      tone: 0.11, // each stone's brightness varies this much either side
      facet: 0.13, // how far a stone's cleaved planes differ from its own tone
      floorTone: 0.08, // the floor's stones differ less from each other (than `tone`)...
      floorRelief: 0.75, // ...and have finer lit and shaded edges
      floorFacet: 0.08, // ...on the floor: quieter, it's what you play on
      capBright: 0.55, // wall caps: their brighter planes at this share of that (full strength looked crystalline)
      rough: 0.026, // how far a stone's edges wander in and out
      brokenCorners: 0.36, // share of corners with a real piece knocked off
      // The shadow where the floor meets a wall, exaggerated: a wide soft one
      // and a tight, nearly black one hugging the wall's foot. Depths 0 to 1,
      // blurs in tiles; `fall` slides the soft one sideways.
      contact: { soft: 0.62, softBlur: 0.36, fall: [0, 0], tight: 0.72, tightBlur: 0.11, pxPerTile: 32 },
      floorTiles: 8, // the floor texture covers this many tiles each way
      floorPx: 1024,
      floorCells: 13, // the flagstones are laid on a grid this many cells across the texture (a cell is about 0.6 tiles)...
      floorSizes: [[2, 2, 5], [3, 2, 5], [3, 3, 2], [2, 1, 1.5]], // ...in these sizes (cells, either way round) and shares
      floorJoint: [0.012, 0.06], // joint widths, each corner of each stone its own
      floorMoss: 13, // joints moss spreads from, in the whole texture
      splitFrom: 0.46, // courses taller than this share of (shortest + tallest) are partly broken into smaller stones
      earthTiles: 10, // tiles its texture covers each way
      earthPx: 960,
      earthStones: 26, // in the whole texture
      outerFace: 0.26, // tiles: how much of the walls' outer face shows below them, over the earth
      sideTiles: 8, // the face texture is this many tiles long
      sidePxPerTile: 192,
      faceJoint: [0.008, 0.03],
      faceMoss: 5, // runs of moss along the foot, in each strip
      copeStones: [0.95, 1.7], // coping stones' lengths along a wall...
      copeVary: 0.35, // ...each this much longer or shorter than its neighbours
      copeArms: [0.28, 0.5], // tiles a stone at a junction reaches into each arm
      leastCope: 0.5, // square tiles: a smaller scrap of coping joins its neighbours
      capPxPerTile: 96, // each level's cap map resolution...
      capMaxPx: 6e6, // ...lowered for big levels to stay under this many pixels
      capJointWidth: [0.02, 0.055],
      nick: 0.04, // a joint opens up to this much wider at the wall's edge
      capCracks: 0.16, // share of coping stones with an old fracture
      capChips: 0.045, // chance of a flake gone, every 0.05 tiles of edge
      fineMoss: 0.55, // share of moss patches that are thin and finely branched
      wallMossEvery: 2.3, // about how far apart moss grows along the walls
      capMossShare: 0.5, // share of it that also spills over the cap's edge
    },
    // The Meadow's look ("Woodland & Red Clay", src/render/woodland.js), your
    // comp and palette. Painted in these sRGB colours; sizes in tiles.
    woodland: {
      clay: 0x944d33, // terracotta
      clayLight: 0xb26543,
      clayDark: 0x773a28,
      grass: 0x5a7826, // woodland green
      grassLight: 0x88a43c, // leaf green
      grassDark: 0x3f5a1f,
      cliff: 0x50382c, // dark earth
      topsoil: 0x896045, // ochre brown
      root: 0x7a5740,
      stone: 0x8f6c59, // stones in the clay and the cliffs
      cream: 0xf2e6b2, // flowers
      yellow: 0xe9c348,
      flowerHeart: 0xd9982f,
      clayTiles: 10, // the clay texture covers this many tiles each way
      clayPx: 1024,
      clayPlanes: [[80, 0.9, 2.4, 0.85, 0.44], [110, 0.4, 1.1, 0.8, 0.36]], // its planes: how many, sizes, how far toward the light or dark clay, how opaque
      clayStones: 6, // in the whole texture
      clayPebbles: 7,
      turfTiles: 10,
      turfPx: 1200,
      tufts: 2300, // tried; each patch of turf keeps its own share
      blade: [0.12, 0.24], // blade heights
      clumps: 90,
      flowerGroups: 15,
      sideTiles: 8,
      sidePxPerTile: 192,
      cliffStones: 11,
      roots: 5,
      ragged: 0.08, // how deep the turf's edge is cut, where it faces up the screen
      capPxPerTile: 96,
      capMaxPx: 6e6,
      fallEvery: 5, // about how far apart crumbs and pebbles lie along the cliffs' feet
      contact: { soft: 0.6, softBlur: 0.36, fall: [0, 0], tight: 0.6, tightBlur: 0.1, pxPerTile: 32 }, // the shadow at the cliffs' feet (as moonlit.contact, gentler)
    },
    // The Caverns' look, "Spider's Lair" (src/render/cavern.js), your comp and
    // brief. Painted in these sRGB colours; sizes in tiles.
    cavern: {
      clay: 0x4c3e45, // the floor: packed plum-brown earth...
      clayLight: 0x625159,
      clayDark: 0x392c32,
      dust: 0x74626a, // ...with paler dust drifted over it
      stone: 0x807684, // stones sunk in it
      clayTiles: 10,
      clayPx: 1024,
      clayPlanes: [[2200, 0.04, 0.17, 1, 0.42], [80, 0.9, 2.4, 0.85, 0.36], [110, 0.4, 1.1, 0.8, 0.28], [1500, 0.03, 0.1, 1.1, 0.34]], // as woodland.clayPlanes: a small grain under the broad planes, and some over them
      clayStones: 6,
      clayPebbles: 14,
      bedrock: 0.07, // shelves of bare rock in the floor, per square tile
      drifts: 0.22, // drifts of dust
      gravel: 2.4, // single specks of gravel
      gathers: 0.05, // loose gatherings of it
      rock: 0x968a94, // rock: silver violet
      crack: 0x282129,
      shade: [0.36, 1.08, 0.68, 0.38], // a facet's light: least, most, facing neither way, and how much its facing matters
      earth: 0x2c2530, // past the walls: dark rocky earth
      earthStone: 0x463d4a,
      earthTiles: 10,
      earthPx: 960,
      earthStones: 40,
      blocks: 1.12, // about how far apart the rock's blocks lie (much closer in some places than others)
      rim: 0.03, // tiles the rock's rim stands in from the collision outline its face is set exactly on
      heights: [0.02, 0.2], // how far the tops rise above the rim behind it, as shares of a wall's height
      lean: 0.14, // how steeply they can tip (rise over run)
      plane: 0.05, // square tiles: a top's plane bigger than this breaks into smaller ones
      groove: 0.13, // tiles: the fractures across the tops, at their deepest (they die out toward the rim)
      seams: 0.45, // share of them that are only shallow
      facetTone: 0.07, // how much neighbouring planes differ at random
      bank: [0.17, 0.06], // the dirt banked against it: tiles wide and high, at most
      falls: 1.5, // about how far apart falls of loose stones lie along it
      sideTiles: 11, // the faces' strip is this long before it repeats
      sidePxPerTile: 160,
      planeTone: 0.27, // how much the fractured planes painted on the faces differ (low: they mustn't look like corners)
      spalls: 2.2, // flakes gone from the faces' top edges, per tile
      rockFresh: 0xaca0a6, // freshly broken rock, and pale mineral stains
      capPxPerTile: 96,
      capMaxPx: 6e6,
      web: 0xd8d2db,
      webEvery: 10, // about one cobweb for this many square tiles of rock top...
      webApart: 3.6, // ...never closer than this
      webSize: [0.8, 1.35],
      contact: { soft: 0.55, softBlur: 0.4, fall: [0, 0], tight: 0.42, tightBlur: 0.12, pxPerTile: 32 },
    },
    // The Palace's look (src/render/palace.js, src/render/palaceProps.js), your
    // brief and palette. Painted in these sRGB colours; sizes in tiles.
    palace: {
      wood: 0x603c27, // the floor: warm walnut...
      woodLight: 0x86532f, // ...toward amber
      woodDark: 0x40251a,
      seam: 0x1d110c,
      paper: 0x65185a, // wallpaper: royal aubergine
      paperStripe: 0xb22a72, // wine magenta
      board: 0x3d251a, // baseboards: dark walnut
      stone: 0xd0c2b1, // wall caps: warm limestone
      stoneJoint: 0x6e5d50,
      beyond: 0x261d1a, // past the walls
      floorTiles: 12, // the floor texture covers this many tiles each way
      floorPx: 1152,
      planks: 36, // rows of boards in it (three to a tile)
      plankLength: [2, 4.6],
      plankTone: 0.24, // each board this much lighter or darker
      knots: 8, // in the whole texture
      sideTiles: 8, // the wallpaper texture is this many tiles long...
      stripeGroups: 13, // ...with this many groups of stripes
      stripes: 4, // in each group...
      stripeWidth: 0.026, // ...this wide...
      stripePitch: 0.05, // ...this far apart, middle to middle
      sidePxPerTile: 192,
      lip: 0.1, // share of a wall's face: the cap's edge at the top...
      baseboard: 0.26, // ...and the baseboard at its foot
      outerFace: 0.36, // tiles of the walls' outer face showing below them
      capPxPerTile: 96,
      capMaxPx: 6e6,
      // Its coping, against the dungeon's (textures.moonlit): stones about `square` tiles long, cut
      // square across the wall, whole and clean.
      cope: { square: 1.4, capJointWidth: [0.03, 0.036], nick: 0.006, rough: 0.002, tone: 0.035, over: 4 },
      contact: { soft: 0.6, softBlur: 0.36, fall: [0, 0], tight: 0.66, tightBlur: 0.1, pxPerTile: 32 },
      // Its exit: a round-cornered lacquer frame with a gold lip, and gold-edged steps (sizes in tiles).
      exit: { half: 0.49, corner: 0.3, width: 0.115, lip: 0.035, height: 0.055, nose: 0.022, lacquer: 0x6b1d7d, step: 0x6a1f5f },
      // Its barrels, chests and gates (toon colours).
      props: { purple: 0x78258b, purpleTop: 0x8e33a0, red: 0xc52b25, redTop: 0xe0352c, cross: 0x7d1015, gold: 0xdda332, goldLight: 0xffdc7c, goldDark: 0x9c5a14, rivet: 0xf6cf70, line: 0x1c0d12, inside: 0x2c0c2e, lining: 0x6a1a45 },
    },
  },

  colors: {
    portals: { blue: 0x3a9bff, green: 0x6cf02c }, // the portals' rims and sparkles
    background: 0x000000, // black, where the rings round the level fade to (it was a warm dark grey, which showed a horizon past them)
    floorA: 0x45474a, // darkened from 0x55575a so half-wall tops stand out from it
    floorB: 0x45474a, // same as floorA: the mockup floor has no checker
    wallTop: 0x8a8c91, // darkened from 0xb5b8be with the higher-contrast lighting
    halfWallTop: 0x65676a, // half-walls' tops: between the wall tops (0x8a8c91) and the floor (0x45474a), so they read as low
    wallFront: 0x6c6e72, // faces pointing down-left on screen
    wallSide: 0x626468, // faces pointing down-right on screen
    wallBack: 0x57595d, // faces pointing away from the camera
    outline: 0x08080a, // near black
    exit: 0x5fd08a,
    enemy: 0x5fa83a, // goblin green (it was the mockup's magenta, 0xc8005f)
    enemyFace: 0x111111,
    hpFill: 0xe8336f,
    hpTrack: 0x2a2b2e,
    hero: 0xffffff, // tint over the hero's finish (render.heroFinish)
    skull: 0xf1ede2, // your ball once knocked out: bone white
    aim: 0xffffff,
    turnRing: 0x5ad16a, // matches the hero's HP bar
    enemyTurnRing: 0xff2a2a, // the enemy that's about to move
    hitFlash: 0xff2a2a,
    fallWarning: 0xff3b30, // the aim path's end mark when the shot would fall in a pit or lava
    pitRim: 0x2a2a2e, // a pit's walls, darkening to black
    lava: 0xff5a1f,
    lavaRim: 0x1a1418, // obsidian walls down to the lava
    // Objects and pickups, after the mockup.
    barrel: 0xa86e38, // warm oak
    barrelTop: 0xc99050,
    explosive: 0xd01818,
    explosiveTop: 0xd84a40, // the red barrel's lid (under its X planks)
    barrelIron: 0x4a4a4e, // barrel hoops and nails
    chest: 0xb5502a, // rust-orange planks (your mockup; it was a darker oak)
    chestIron: 0xb9b3b0, // pale steel: its straps, corner brackets, rivets and hinges
    chestGold: 0xffd84a, // the lock plate, and the glow while it's closed
    explosion: 0xff9a2a,
    coin: 0xffc24a,
    ice: 0xbfe9ff, // ice puddles
    goop: 0x2fb7a8, // Sticky Icky's goop: teal, as the Sticky Icky (it was sickly green)
    hurtCoin: 0xd8242c, // a coin knocked out of you, while it can't be taken yet
    potion: 0xe8336f,
    cork: 0xa9743f, // the potion bottle's cork
    superPotion: 0x9b5cff,
    shieldItem: 0x3a86ff,
    shieldRim: 0xb9bcc4, // its steel edge
    shieldStripe: 0x9cc2ff, // the light stripe down its middle
    oneUpItem: 0xc9cdd4, // a little silver hero ball
    // Keys and their doors.
    keys: { red: 0xe8413c, blue: 0x3a86ff, yellow: 0xffd23f },
    sword: 0xd4d7dc,
    shadow: 0x000000,
  },

  audio: {
    masterVolume: 0.6,
    minWallSoundInterval: 0.04, // seconds; stops stacked contacts from buzzing
    minWallSoundSpeed: 0.4, // impacts softer than this are silent
    // Rolling (a loop per moving ball, src/audio.js roll): louder with speed,
    // and only near you: full within rollNear tiles of your ball, fading to
    // nothing at rollFar.
    attackMinPower: 0.6, // a shot this strong or stronger (share of full power) makes you grunt
    awareRearmSeconds: 1.5, // an enemy cries out on spotting you only after this long out of sight
    awareMinInterval: 0.35, // seconds between two such cries (several spotting you at once)
    rollVolume: 0.7,
    rollFullSpeed: 6, // tiles/s: this fast or faster rolls at full volume
    rollNear: 2.5,
    rollFar: 9,
    rollFadeIn: 25, // 1/s: quick, so a shot's roll starts with it
    rollFadeOut: 6, // 1/s: gentler, so it trails off rather than cuts
  },
};
