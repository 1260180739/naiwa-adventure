// ============================================================================
// 《奶蛙大冒险》— Complete 2D Alpine Escape Engine (38 Sprite Frames + 7 Voices)
// ============================================================================
import {
  RANKS, MAPS, SKIS, UPGRADES,
  loadSave, persistSave, getRankInfo, pickFreshMissions
} from './data.js';
import { AudioEngine } from './audio.js';
import {
  sprites, preloadAllSprites, drawSprite, drawSpeedFlameAura,
  drawHeadlightBeam, drawAvalancheWave
} from './sprites.js';
import { Terrain2D, BackdropRenderer, sampleBiome } from './world2d.js';

// ============================================================================
// 【手感调参区】重力、跳跃初速度、蓄力倍率（直接修改这三个常量即可微调手感）
// ============================================================================
const GRAVITY = 1520;           // 重力加速度 (px/s²)，略大让下落干脆利落
const JUMP_BASE_VEL = 540;      // 轻点跳跃初速度 (px/s)
const CHARGE_BOOST_MULT = 1.55; // 满蓄力跳跃倍率（按住蓄力越久跳得越高）
const CHARGE_MAX_SEC = 0.45;    // 蓄满力所需时长 (秒)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const MOUNT_CFG = {
  penguin:    { name: '凑企鹅',     duration: 6.0,  speedMult: 1.24, gravMult: 0.80, jumpMult: 1.04, color: '#38bdf8' },
  feidudu:    { name: '肥嘟嘟',     duration: 6.0,  speedMult: 1.30, gravMult: 0.94, jumpMult: 1.18, color: '#facc15' },
  snowmobile: { name: '奶蛙雪地摩托', duration: 10.0, speedMult: 1.54, gravMult: 1.00, jumpMult: 1.08, color: '#fb923c' }
};

const CRASH_DUR = 1.05;
const PX_PER_M = 16;

// ============================================================================
// 1. CANVAS & ENGINE BOOTSTRAP
// ============================================================================
const stageEl = document.getElementById('stage');
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let viewScale = 1;
let forceLandscape = false;
let landscapeFlipCcw = false;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

const terrain = new Terrain2D();
const backdrop = new BackdropRenderer();
const audio = new AudioEngine();
let save = loadSave();

const G = {
  mode: 'title', // 'title' | 'intro' | 'playing' | 'paused' | 'gameover'
  assetsReady: false,
  time: 0,
  introTimer: 0,
  hitStop: 0,
  overLockedUntil: 0,

  // Camera
  camX: 0,
  camY: 0,
  camZoom: 1,
  shake: 0,

  // Player
  startX: 180,
  p: null,

  // Avalanche
  avalancheX: -280,
  avalancheSpeed: 340,

  // World entities
  obstacles: [],
  coins: [],
  pickups: [],
  helis: [],
  cabins: [],
  boostPads: [],
  ramps: [],
  tunnels: [],
  signs: [],
  ejected: [],
  particles: [],
  floatTexts: [],
  skiTrack: [],
  afterimages: [],

  // Spawners
  nextFeatX: 1350,
  nextMountX: 2500,
  nextCabinX: 6800,
  nextHeliX: 5200,
  nextSignM: 250,
  lastObstacleX: -999,

  // Scoring & stats
  distance: 0,
  runCoins: 0,
  bonusScore: 0,
  totalScore: 0,
  combo: 1,
  comboTimer: 0,
  maxCombo: 1,
  stats: null,
  missionRefreshTimer: null,

  // Input
  holding: false,
  justPressed: false,
  justReleased: false
};

function getCurrentMap() { return MAPS.find(m => m.id === save.selectedMap) || MAPS[0]; }
function getCurrentSki() { return SKIS.find(s => s.id === save.selectedSki) || SKIS[0]; }

function resetWorld(forPlay = false) {
  const mapCfg = getCurrentMap();
  terrain.reset(mapCfg.slopeBase);

  const sx = G.startX;
  const sy = terrain.getHeight(sx);
  const sang = terrain.getAngle(sx);

  G.p = {
    x: sx, y: sy,
    vx: 475 * getCurrentSki().speedBonus,
    vy: 0,
    rot: sang,
    grounded: true,
    coyote: 0,
    charging: false,
    chargeTime: 0,
    airFlipArmed: false,
    isFlipping: false,
    airTime: 0,
    flipAccum: 0,
    flipsTicked: 0,
    crashTimer: 0,
    // 3-Tier Speed Flame (0=none, 1=gold, 2=flame, 3=blue flame!)
    flameLevel: 0,
    flameTimer: 0,
    // Invincible timed mount: null | 'penguin' | 'feidudu' | 'snowmobile'
    mount: null,
    mountTimer: 0,
    mountMax: 1,
    // Helicopter carry (4s)
    heliActive: false,
    heliTimer: 0,
    heliMax: 4.0,
    heliY: 0,
    heliFlipAccum: 0,
    heliFlipsDone: 0,
    heliRot: 0,
    // Visual squash-stretch springs
    scaleX: 1,
    scaleY: 1
  };

  if (forPlay) {
    if (save.startMountPref === 'snowmobile' && save.upgradeLevels.start_snowmobile > 0) {
      G.p.mount = 'snowmobile';
      G.p.mountTimer = MOUNT_CFG.snowmobile.duration;
      G.p.mountMax = MOUNT_CFG.snowmobile.duration;
      G.p.vx = 720;
    } else if (save.startMountPref === 'penguin' && save.upgradeLevels.start_penguin > 0) {
      G.p.mount = 'penguin';
      G.p.mountTimer = MOUNT_CFG.penguin.duration;
      G.p.mountMax = MOUNT_CFG.penguin.duration;
      G.p.vx = 590;
    }
  }

  G.avalancheX = forPlay ? -360 : -220;
  G.avalancheSpeed = 340;
  G.obstacles = [];
  G.coins = [];
  G.pickups = [];
  G.helis = [];
  G.cabins = [{ x: 35, smokeTimer: 0 }]; // Scenic starting cabin (background only)
  G.boostPads = [{ x: 520, len: 210, triggered: false }];
  G.ramps = [];
  G.tunnels = [];
  G.signs = [];
  G.ejected = [];
  G.particles = [];
  G.floatTexts = [];
  G.skiTrack = [];
  G.afterimages = [];

  spawnCoinArc(710, 290, 5, 110);

  G.nextFeatX = 1350;
  G.nextMountX = 2500;
  G.nextCabinX = 6800;
  G.nextHeliX = 5200;
  G.nextSignM = 250;
  G.lastObstacleX = -999;
  populateAhead(sx + 3200);

  G.distance = 0;
  G.runCoins = 0;
  G.bonusScore = 0;
  G.totalScore = 0;
  G.combo = 1;
  G.comboTimer = 0;
  G.maxCombo = 1;
  G.hitStop = 0;
  G.shake = 0;
  G.holding = false;
  G.justPressed = false;
  G.justReleased = false;
  G.stats = {
    flips: 0, dblFlips: 0,
    ridePenguin: 0, rideFeidudu: 0, rideMoto: 0, rideHeli: 0, mounts: 0,
    coins: 0, distance: 0, smashes: 0, blueFlames: 0, boosts: 0, tunnels: 0
  };
  if (G.missionRefreshTimer) {
    clearTimeout(G.missionRefreshTimer);
    G.missionRefreshTimer = null;
  }
  if (save.activeMissions.every(m => m.done)) {
    save.activeMissions = pickFreshMissions(save.activeMissions.map(m => m.id), 3);
    persistSave(save);
  }
  save.activeMissions.forEach(m => {
    m.base = 0;
    if (!m.done) m.progress = 0;
  });

  G.camX = sx + 120;
  G.camY = sy - 60;
  G.camZoom = 1.04 * viewScale;
  updateHud(true);
}

// ============================================================================
// 2. WORLD SPAWNING DIRECTOR (Fair Gaps, Coin Formations, Scenic Cabins)
// ============================================================================
function spawnCoinLine(startX, count, spacing, heightAbove = 36) {
  for (let i = 0; i < count; i++) {
    const cx = startX + i * spacing;
    G.coins.push({ x: cx, y: terrain.getHeight(cx) - heightAbove, collected: false, phase: i * 0.42 });
  }
}

function spawnCoinArc(startX, span, count, peakH) {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const cx = startX + t * span;
    const cy = terrain.getHeight(cx) - 36 - Math.sin(t * Math.PI) * peakH;
    G.coins.push({ x: cx, y: cy, collected: false, phase: i * 0.42 });
  }
}

function populateAhead(targetX) {
  const mapCfg = getCurrentMap();
  terrain.ensureUpTo(targetX + 1400);

  while (G.startX + G.nextSignM * PX_PER_M < targetX) {
    G.signs.push({ x: G.startX + G.nextSignM * PX_PER_M, label: `${G.nextSignM}m` });
    G.nextSignM += 250;
  }

  // Low-frequency scenic background cabins (no collision!)
  while (G.nextCabinX < targetX) {
    G.cabins.push({ x: G.nextCabinX, smokeTimer: 0 });
    G.nextCabinX += 6800 + Math.random() * 4200;
  }

  // Dedicated Companion Spawner (凑企鹅 / 肥嘟嘟 / 雪地摩托) — generous spacing, never crowded!
  while (G.nextMountX < targetX) {
    const mx = G.nextMountX;
    // Avoid cluttering when player already has an active mount/heli or right on top of an obstacle
    const tooCloseObs = G.obstacles.some(o => Math.abs(o.x - mx) < 280);
    if (!G.p.mount && !G.p.heliActive && !tooCloseObs && G.pickups.every(pk => Math.abs(pk.x - mx) > 2200)) {
      const mr = Math.random();
      const kind = mr < 0.42 ? 'penguin' : (mr < 0.78 ? 'feidudu' : 'snowmobile');
      G.pickups.push({
        kind, x: mx,
        vx: kind === 'snowmobile' ? 245 : 185,
        taken: false, missed: false, phase: Math.random() * 6
      });
    }
    G.nextMountX += 3100 + Math.random() * 2100;
  }

  // Rare, memorable Patrolling 牢奶直升机 (wide cooldown spacing!)
  while (G.nextHeliX < targetX) {
    const hx = G.nextHeliX;
    if (!G.p.heliActive && G.helis.length === 0) {
      G.helis.push({
        x: hx, y: terrain.getHeight(hx) - 210,
        vx: 195, grabbed: false, phase: Math.random() * 6
      });
    }
    G.nextHeliX += 7200 + Math.random() * 4200;
  }

  // Breathable Alpine Slope Feature Spawner (open scenic snow runs between events!)
  while (G.nextFeatX < targetX) {
    const x = G.nextFeatX;
    const r = Math.random();
    const rampEnd = 0.28 + 0.12 * mapCfg.rampRate;
    const tunnelEnd = rampEnd + 0.07 * mapCfg.tunnelRate;

    if (r < 0.28) {
      // Random obstacle spacing with generous jumpable clearance (>= 740px!)
      const obX = Math.max(x, G.lastObstacleX + 740);
      const variant = Math.random() < 0.5 ? 'pine' : 'rock';
      const scale = 0.92 + Math.random() * 0.2;
      G.obstacles.push({
        x: obX, variant, scale,
        hitW: (variant === 'pine' ? 32 : 38) * scale,
        hitH: (variant === 'pine' ? 84 : 62) * scale,
        smashed: false, vx: 0, vy: 0, rot: 0, vrot: 0, yOff: 0
      });
      G.lastObstacleX = obX;
      if (Math.random() < 0.55) spawnCoinArc(obX - 135, 270, 5, 118);
      G.nextFeatX = obX + 780 + Math.random() * 480;
    } else if (r < rampEnd) {
      const len = 165, h = 64;
      G.ramps.push({ x, len, h, used: false });
      spawnCoinArc(x + len + 45, 410, 7, 185);
      G.lastObstacleX = Math.max(G.lastObstacleX, x + len + 460);
      G.nextFeatX += 1180 + Math.random() * 460;
    } else if (r < tunnelEnd) {
      const len = 340;
      G.tunnels.push({ x, len, cleared: false, tint: mapCfg.iceTint });
      spawnCoinLine(x + 40, 5, 62, 36);
      G.nextFeatX += 1220 + Math.random() * 460;
    } else if (r < tunnelEnd + 0.11) {
      const len = 210;
      G.boostPads.push({ x, len, triggered: false });
      spawnCoinLine(x + 30, 5, 58, 36);
      G.nextFeatX += 960 + Math.random() * 420;
    } else if (r < tunnelEnd + 0.36) {
      // Clean rhythmic coin line or parabolic arc
      if (Math.random() < 0.5) spawnCoinLine(x, 6, 56, 36);
      else spawnCoinArc(x, 340, 6, 125);
      G.nextFeatX += 860 + Math.random() * 420;
    } else {
      // Pure scenic open powder stretch — breathe & enjoy the Milkfrog mountain view!
      G.nextFeatX += 720 + Math.random() * 420;
    }
  }
}

// ============================================================================
// 3. PARTICLES, CALLOUTS & TOASTS
// ============================================================================
function burstSnow(x, y, count = 12, spread = 1, color = '#ffffff') {
  for (let i = 0; i < count; i++) {
    const a = -Math.PI * (0.14 + Math.random() * 0.74);
    const spd = (80 + Math.random() * 230) * spread;
    G.particles.push({
      x: x + (Math.random() - 0.5) * 28,
      y: y + (Math.random() - 0.5) * 10,
      vx: Math.cos(a) * spd - 50,
      vy: Math.sin(a) * spd - 40,
      r: 3 + Math.random() * 5.5,
      life: 0.36 + Math.random() * 0.44,
      maxLife: 0.8,
      color, gravity: 580, kind: 'snow'
    });
  }
}

function burstSparks(x, y, count = 14, color = '#fde047') {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const spd = 120 + Math.random() * 240;
    G.particles.push({
      x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
      r: 3.5 + Math.random() * 4,
      life: 0.36 + Math.random() * 0.32,
      maxLife: 0.68,
      color, gravity: 180, kind: 'star'
    });
  }
}

function burstDebris(x, y, count = 12, color = '#94a3b8') {
  for (let i = 0; i < count; i++) {
    G.particles.push({
      x: x + (Math.random() - 0.5) * 32,
      y: y - Math.random() * 44,
      vx: 140 + Math.random() * 280,
      vy: -180 - Math.random() * 260,
      r: 6 + Math.random() * 7,
      rot: Math.random() * 6,
      vrot: (Math.random() - 0.5) * 16,
      life: 0.55 + Math.random() * 0.45,
      maxLife: 1.0,
      color, gravity: 780, kind: 'plank'
    });
  }
}

function addFloatText(x, y, text, color = '#fde047', size = 24, prominent = false) {
  let adjustedY = y;
  for (let pass = 0; pass < 4; pass++) {
    const clash = G.floatTexts.some(ft => ft.life > 0.35 && Math.abs(ft.y - adjustedY) < 40);
    if (!clash) break;
    adjustedY -= 42;
  }
  const dur = prominent ? 1.38 : 1.05;
  G.floatTexts.push({ x, y: adjustedY, text, color, size, prominent, vy: prominent ? -90 : -76, life: dur, maxLife: dur });
}

const toastBox = document.getElementById('toastBox');
function showToast(text, isRank = false) {
  while (toastBox.children.length >= 3) toastBox.firstElementChild.remove();
  const div = document.createElement('div');
  div.className = isRank ? 'toast rank-toast' : 'toast';
  div.textContent = text;
  toastBox.appendChild(div);
  setTimeout(() => div.remove(), isRank ? 3500 : 2700);
}

// ============================================================================
// 4. MOUNTS, HELICOPTER & SPEED FLAME LOGIC (With All 7 Real v3 Voice SFX!)
// ============================================================================
function grantFlame(level, baseDur = 3.5, silent = false) {
  const p = G.p;
  const upgMult = 1 + (save.upgradeLevels.flame_boost || 0) * 0.18;
  const dur = baseDur * getCurrentSki().flameBonus * upgMult;
  const prev = p.flameLevel;
  p.flameLevel = Math.max(p.flameLevel, Math.min(3, level));
  p.flameTimer = Math.max(p.flameTimer, dur);
  if (p.flameLevel === 3 && prev < 3) {
    audio.playBlueFlame();
    G.shake = Math.max(G.shake, 0.45);
    burstSparks(p.x, p.y - 40, 22, '#38bdf8');
    if (!silent) addFloatText(p.x, p.y - 108, '★ 极寒蓝焰冲刺！势不可挡！★', '#38bdf8', 27, true);
    bumpStat('blueFlames', 1);
  }
}

function ejectMount(kind, x, y, vx, vy) {
  G.ejected.push({ kind, x, y, vx, vy, rot: -0.15, vrot: kind === 'heli' ? 0 : -4.2, life: 1.6 });
}

function mountCompanion(kind) {
  const p = G.p;
  const cfg = MOUNT_CFG[kind];
  if (p.mount && p.mount !== kind) {
    if (p.mount === 'penguin') audio.playPenguinSad();
    ejectMount(p.mount, p.x - 16, p.y, p.vx * 0.48, -240);
  }

  p.mount = kind;
  p.mountTimer = cfg.duration;
  p.mountMax = cfg.duration;
  p.crashTimer = 0;
  p.vx = Math.max(p.vx + 130, 500 * cfg.speedMult);
  p.scaleX = 1.24;
  p.scaleY = 0.78;
  G.shake = Math.max(G.shake, 0.28);

  if (kind === 'penguin') {
    audio.playPenguinHappy();
    bumpStat('ridePenguin', 1);
    addFloatText(p.x, p.y - 98, `骑上凑企鹅！无敌 ${cfg.duration}s！`, cfg.color, 25, true);
  } else if (kind === 'feidudu') {
    audio.playFeiduduMount();
    bumpStat('rideFeidudu', 1);
    addFloatText(p.x, p.y - 104, `骑上肥嘟嘟！无敌 ${cfg.duration}s！`, cfg.color, 25, true);
  } else {
    audio.playSnowmobileMount();
    grantFlame(Math.max(p.flameLevel, 1), 3.0);
    bumpStat('rideMoto', 1);
    addFloatText(p.x, p.y - 104, `奶蛙雪地摩托！无敌 ${cfg.duration}s！`, cfg.color, 26, true);
  }
  bumpStat('mounts', 1);
  burstSparks(p.x, p.y - 42, 18, cfg.color);
}

function grabByHeli(h) {
  const p = G.p;
  h.grabbed = true;
  if (p.mount) {
    if (p.mount === 'penguin') audio.playPenguinSad();
    ejectMount(p.mount, p.x - 12, p.y, p.vx * 0.45, -240);
    p.mount = null;
    p.mountTimer = 0;
  }

  p.heliActive = true;
  p.heliTimer = p.heliMax;
  p.heliY = Math.min(p.y - 60, terrain.getHeight(p.x) - 210);
  p.heliFlipAccum = 0;
  p.heliFlipsDone = 0;
  p.heliRot = 0;
  p.grounded = false;
  p.charging = false;
  p.chargeTime = 0;
  p.crashTimer = 0;
  p.vx = Math.max(p.vx, 840);
  p.vy = 0;
  G.shake = 0.34;

  audio.playHeliGrab();
  bumpStat('rideHeli', 1);
  bumpStat('mounts', 1);
  burstSparks(p.x, p.y - 45, 22, '#c084fc');
  addFloatText(p.x, p.y - 115, '牢奶直升机起飞！按住可空翻！', '#e9d5ff', 26, true);

  for (let i = 0; i < 12; i++) {
    const cx = p.x + 280 + i * 165;
    const cy = terrain.getHeight(cx) - 210 + Math.sin(i * 0.65) * 32;
    G.coins.push({ x: cx, y: cy, collected: false, phase: i * 0.4 });
  }
}

function performJump(chargeMult = 1.0, extraVy = 0) {
  const p = G.p;
  const mCfg = p.mount ? MOUNT_CFG[p.mount] : null;
  const vehJumpMult = mCfg ? mCfg.jumpMult : 1.0;

  const impulse = JUMP_BASE_VEL * chargeMult * vehJumpMult + extraVy;
  const chargeRatio = clamp((chargeMult - 1) / Math.max(0.01, CHARGE_BOOST_MULT - 1), 0, 1);

  p.grounded = false;
  p.charging = false;
  p.chargeTime = 0;
  p.coyote = 0;
  p.airFlipArmed = false;
  p.isFlipping = false;
  p.airTime = 0;
  p.flipAccum = 0;
  p.flipsTicked = 0;
  p.vy = Math.min(p.vy, 0) - impulse;
  p.vx += 38 + chargeRatio * 68 + extraVy * 0.2;
  p.scaleX = 0.76;
  p.scaleY = 1.30;
  audio.playJump(chargeRatio);
  burstSnow(p.x, p.y, 12 + Math.round(chargeRatio * 10), 0.95 + chargeRatio * 0.45);
}

// ============================================================================
// 5. SIMULATION LOOP
// ============================================================================
function updateSimulation(dt) {
  G.time += dt;
  const p = G.p;
  const skiCfg = getCurrentSki();

  backdrop.update(dt, viewW, viewH, G.mode === 'playing' ? p.vx : 120);

  if (G.mode === 'title') {
    G.camX = lerp(G.camX, G.startX + 110, dt * 3);
    G.camY = lerp(G.camY, terrain.getHeight(G.startX) - 72, dt * 3);
    G.camZoom = lerp(G.camZoom, 1.05 * viewScale, dt * 3);
    updateCabinSmoke(dt);
    updateParticles(dt);
    return;
  }

  if (G.mode === 'paused') return;

  if (G.mode === 'intro') {
    G.introTimer -= dt;
    G.avalancheX += 380 * dt;
    G.shake = 0.42;
    if (Math.random() < 0.75) {
      burstSnow(G.avalancheX + 40, terrain.getHeight(G.avalancheX) - 80, 2, 1.4, '#e0f2fe');
    }
    p.x += 260 * dt;
    p.y = terrain.getHeight(p.x);
    p.rot = terrain.getAngle(p.x);
    G.camX = lerp(G.camX, p.x + viewW * 0.16, dt * 4.5);
    G.camY = lerp(G.camY, p.y - viewH * 0.05, dt * 4.5);
    G.camZoom = lerp(G.camZoom, 0.96 * viewScale, dt * 4);
    updateCabinSmoke(dt);
    updateParticles(dt);
    if (G.introTimer <= 0) {
      G.mode = 'playing';
      hudEl.classList.add('visible');
      burstSnow(p.x, p.y, 20, 1.3);
      addFloatText(p.x, p.y - 98, '雪崩来啦！按住蓄力起跳！', '#fde047', 26, true);
      if (p.mount === 'penguin') audio.playPenguinHappy();
      else if (p.mount === 'snowmobile') audio.playSnowmobileMount();
    }
    return;
  }

  if (G.hitStop > 0) {
    G.hitStop -= dt;
    updateParticles(dt * 0.3);
    return;
  }

  if (G.mode === 'gameover') {
    G.avalancheX += 210 * dt;
    G.shake = Math.max(0, G.shake - dt * 1.4);
    updateParticles(dt);
    updateFloatTexts(dt);
    return;
  }

  // ---- PLAYING ----
  if (G.comboTimer > 0) {
    G.comboTimer -= dt;
    if (G.comboTimer <= 0) G.combo = 1;
  }
  if (p.flameTimer > 0) {
    p.flameTimer -= dt;
    if (p.flameTimer <= 0) {
      if (p.flameLevel > 1) { p.flameLevel--; p.flameTimer = 2.0; }
      else p.flameLevel = 0;
    }
  }

  // Active timed invincible mount countdown & 凑企鹅 random chatter (>=5s spacing)!
  if (p.mount && !p.heliActive) {
    p.mountTimer -= dt;
    if (p.mount === 'penguin' && Math.random() < dt * 0.42) {
      audio.tryPenguinChatter();
    }
    if (p.mountTimer <= 0) {
      const ended = p.mount;
      if (ended === 'penguin') audio.playPenguinSad();
      ejectMount(ended, p.x - 16, p.y, p.vx * 0.5, -240);
      addFloatText(p.x, p.y - 84, `${MOUNT_CFG[ended].name} 先溜啦~`, '#e2e8f0', 20);
      p.mount = null;
      p.mountTimer = 0;
    }
  }

  p.scaleX += (1 - p.scaleX) * Math.min(1, dt * 12);
  p.scaleY += (1 - p.scaleY) * Math.min(1, dt * 12);

  const distFactor = Math.min(1, G.distance / 2600);
  const mCfg = p.mount ? MOUNT_CFG[p.mount] : null;
  const vehMult = mCfg ? mCfg.speedMult : 1.0;
  const flameAdd = p.flameLevel === 3 ? 290 : (p.flameLevel === 2 ? 190 : (p.flameLevel === 1 ? 115 : 0));

  // ---- 1. HELICOPTER FLIGHT (4s, uses heli-4.png!) ----
  if (p.heliActive) {
    p.heliTimer -= dt;
    p.vx = lerp(p.vx, 860 + distFactor * 160, dt * 3.5);
    p.x += p.vx * dt;
    const gY = terrain.getHeight(p.x);
    const targetHY = gY - 215 + Math.sin(G.time * 4.4) * 16;
    p.heliY = lerp(p.heliY, targetHY, dt * 5.2);
    p.y = p.heliY + 50;
    p.vy = 0;

    if (G.holding) {
      const spin = 11.3 * skiCfg.flipBonus * dt;
      p.heliRot -= spin;
      p.heliFlipAccum += spin;
      const done = Math.floor(p.heliFlipAccum / (Math.PI * 2));
      if (done > p.heliFlipsDone) {
        p.heliFlipsDone = done;
        const pts = 100 * G.combo * getRankInfo(save.stars).current.mult;
        G.bonusScore += pts;
        G.combo = Math.min(8, G.combo + 1);
        G.maxCombo = Math.max(G.maxCombo, G.combo);
        G.comboTimer = 5.5;
        bumpStat('flips', 1);
        if (done === 2) bumpStat('dblFlips', 1);
        audio.playFlipSuccess(done);
        burstSparks(p.x, p.y - 35, 16, '#fde047');
        addFloatText(p.x, p.y - 102, `+${pts} 空中挂钩空翻!`, '#fde047', 31, true);
      }
    } else {
      p.heliRot = lerp(normAngle(p.heliRot), Math.sin(G.time * 6) * 0.1, dt * 8);
    }
    p.rot = p.heliRot;

    if (p.heliTimer <= 0) {
      p.heliActive = false;
      p.grounded = false;
      p.vy = -170;
      p.rot = terrain.getAngle(p.x);
      p.airTime = 0.25;
      p.flipAccum = 0;
      p.flipsTicked = 0;
      G.nextHeliX = Math.max(G.nextHeliX, p.x + 6800);
      G.nextMountX = Math.max(G.nextMountX, p.x + 2400);
      grantFlame(3, 4.4, true);
      ejectMount('heli', p.x, p.heliY, p.vx + 220, -250);
      addFloatText(p.x, p.y - 88, '空降加速 · 极寒蓝焰！', '#38bdf8', 27, true);
    }
  }
  // ---- 2. CRASH SEQUENCE (hero-crash-1 -> 2 -> 3 -> 4) ----
  else if (p.crashTimer > 0) {
    p.crashTimer -= dt;
    if (G.justPressed) {
      p.crashTimer -= 0.19;
      burstSnow(p.x, p.y, 6, 0.85);
    }
    p.vx = Math.max(175, p.vx * Math.pow(0.44, dt));
    p.x += p.vx * dt;
    p.y = terrain.getHeight(p.x);
    p.rot = terrain.getAngle(p.x);
    p.grounded = true;
    if (Math.random() < 0.55) burstSnow(p.x, p.y, 1, 0.7);
    if (p.crashTimer <= 0) {
      p.crashTimer = 0;
      p.vx = Math.max(p.vx, 385);
      p.scaleX = 0.84;
      p.scaleY = 1.24;
      addFloatText(p.x, p.y - 80, '爬起来继续冲！', '#38bdf8', 21);
    }
  }
  // ---- 3. SKIING & BACKFLIP PHYSICS ----
  else {
    const slope = terrain.getSlope(p.x);
    const slopeAng = Math.atan(slope);

    if (p.grounded) {
      p.coyote = 0.12;
      p.isFlipping = false;
      const baseCruise = (475 + distFactor * 170) * skiCfg.speedBonus * vehMult + flameAdd;
      const slopeAccel = Math.sin(slopeAng) * 460;
      const maxSpd = (800 + distFactor * 180) * skiCfg.speedBonus * vehMult + flameAdd + 100;

      p.vx += (baseCruise - p.vx) * Math.min(1, dt * 2.0) + slopeAccel * dt;
      p.vx = clamp(p.vx, 280, maxSpd);

      // 按住蓄力、松开跳跃：必须地面新按才进入蓄力，避免空翻松手晚半拍误跳！
      if (G.justPressed && !p.charging) {
        p.charging = true;
        p.chargeTime = 0;
      }
      if (G.holding && p.charging) {
        p.chargeTime = Math.min(CHARGE_MAX_SEC, p.chargeTime + dt);
        const cr = p.chargeTime / CHARGE_MAX_SEC;
        p.scaleX = lerp(p.scaleX, 1 + cr * 0.16, Math.min(1, dt * 15));
        p.scaleY = lerp(p.scaleY, 1 - cr * 0.16, Math.min(1, dt * 15));
        if (Math.random() < 0.35 + cr * 0.45) {
          burstSnow(p.x - 10, p.y, 1, 0.45, cr > 0.78 ? '#fef08a' : '#ffffff');
        }
      }

      if (G.justReleased && p.charging) {
        const cr = clamp(p.chargeTime / CHARGE_MAX_SEC, 0, 1);
        performJump(lerp(1.0, CHARGE_BOOST_MULT, cr), 0);
      }

      if (p.grounded) {
        const prevY = p.y;
        p.x += p.vx * dt;
        const nextY = terrain.getHeight(p.x);
        const nextSlope = terrain.getSlope(p.x);

        const dropGap = nextY - (prevY + p.vy * dt);
        if (p.vx > 620 && dropGap > 20 && nextSlope > slope + 0.11) {
          p.grounded = false;
          p.charging = false;
          p.chargeTime = 0;
          p.airFlipArmed = G.holding;
          p.y = prevY + p.vy * dt;
          p.airTime = 0;
          p.flipAccum = 0;
          p.flipsTicked = 0;
        } else {
          p.y = nextY;
          p.vy = nextSlope * p.vx;
          p.rot = lerp(p.rot, Math.atan(nextSlope), Math.min(1, dt * 18));

          G.skiTrack.push({ x: p.x - 16, y: p.y + 1, brk: false });
          if (G.skiTrack.length > 95) G.skiTrack.shift();

          if (Math.random() < Math.min(0.92, p.vx / 620)) {
            const sprayCol = p.flameLevel === 3 ? '#7dd3fc' : (p.flameLevel === 2 ? '#fdba74' : '#ffffff');
            burstSnow(p.x - 24, p.y - 2, p.mount === 'snowmobile' ? 2 : 1, 0.55 + p.vx / 1300, sprayCol);
          }
        }
      }
    } else {
      // ---- AIRBORNE ----
      p.airTime += dt;
      if (p.coyote > 0) {
        p.coyote -= dt;
        if (G.justReleased && p.charging) {
          const cr = clamp(p.chargeTime / CHARGE_MAX_SEC, 0, 1);
          performJump(lerp(1.0, CHARGE_BOOST_MULT, cr), 0);
        }
      }

      const gravMult = mCfg ? mCfg.gravMult : 1.0;
      p.vy += GRAVITY * gravMult * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // 空中按住后空翻（转速加快约 20%，自动切到 hero-ski-4.png 抱膝旋转！）
      if (G.justPressed) p.airFlipArmed = true;
      if (G.holding && (p.airFlipArmed || p.airTime > 0.08)) {
        p.isFlipping = true;
        const flipRate = (p.mount === 'snowmobile' ? 10.2 : 11.1) * skiCfg.flipBonus;
        const step = flipRate * dt;
        p.rot -= step;
        p.flipAccum += step;

        const ticked = Math.floor((p.flipAccum + 0.52) / (Math.PI * 2));
        if (ticked > p.flipsTicked) {
          p.flipsTicked = ticked;
          audio.playFlipTick(ticked);
          burstSparks(p.x, p.y - 40, 10, '#fde047');
          addFloatText(p.x, p.y - 98, `${ticked}周空翻!`, '#fef08a', 24);
        }
      } else {
        p.isFlipping = false;
        const targetAng = terrain.getAngle(p.x);
        const diff = normAngle(p.rot - targetAng);
        if (Math.abs(diff) < 0.88) p.rot -= diff * Math.min(1, dt * 8.2);
      }

      // Ground Touchdown!
      const gY = terrain.getHeight(p.x);
      if (p.y >= gY) {
        p.y = gY;
        p.grounded = true;
        p.charging = false;
        p.chargeTime = 0;
        p.isFlipping = false;
        if (G.skiTrack.length) G.skiTrack[G.skiTrack.length - 1].brk = true;
        const landAng = terrain.getAngle(p.x);
        const angErr = Math.abs(normAngle(p.rot - landAng));
        const DEG_30 = Math.PI / 6;        // ±30° 判定成功
        const HEAD_DOWN = (Math.PI * 2) / 3; // >120° 头朝下着地才摔倒
        const flips = Math.floor((p.flipAccum + 0.62) / (Math.PI * 2));

        // 1) 只有头朝下着地（>120°）才摔倒
        if (angErr > HEAD_DOWN) {
          if (p.mount) {
            p.rot = landAng;
            p.vy = terrain.getSlope(p.x) * p.vx;
            p.scaleX = 1.26;
            p.scaleY = 0.76;
            audio.playLand(true);
            burstSnow(p.x, p.y, 18, 1.2);
            addFloatText(p.x, p.y - 84, `${MOUNT_CFG[p.mount].name} 稳稳兜住！`, '#86efac', 22);
          } else {
            p.crashTimer = CRASH_DUR;
            p.vx = Math.max(195, p.vx * 0.44);
            p.vy = 0;
            p.rot = landAng;
            p.flameLevel = 0;
            p.flameTimer = 0;
            G.combo = 1;
            G.comboTimer = 0;
            G.shake = 0.72;
            G.hitStop = 0.048;
            audio.playCrash();
            burstSnow(p.x, p.y, 26, 1.45);
            addFloatText(p.x, p.y - 88, '头朝下摔倒！狂点起身！', '#f87171', 24);
          }
        }
        // 2) 转角回到 ±30° 以内且完成空翻 -> +100 并加速！
        else if (flips >= 1 && angErr <= DEG_30) {
          p.rot = landAng;
          p.vy = terrain.getSlope(p.x) * p.vx;
          p.scaleX = 1.28;
          p.scaleY = 0.74;

          const mult = getRankInfo(save.stars).current.mult;
          const basePts = flips === 1 ? 100 : (flips === 2 ? 250 : 500 + (flips - 3) * 250);
          const pts = basePts * G.combo * mult;
          G.bonusScore += pts;
          G.combo = Math.min(8, G.combo + 1);
          G.maxCombo = Math.max(G.maxCombo, G.combo);
          G.comboTimer = 6.4;
          p.vx += 195 + flips * 80;

          const nextFlame = flips >= 3 ? 3 : Math.min(3, Math.max(p.flameLevel + 1, flips));
          grantFlame(nextFlame, 3.8 + flips * 0.65);

          G.shake = Math.max(G.shake, 0.34 + flips * 0.08);
          G.hitStop = 0.032;
          audio.playFlipSuccess(flips);
          burstSnow(p.x, p.y, 26, 1.4);
          burstSparks(p.x, p.y - 30, 18 + flips * 6, nextFlame === 3 ? '#38bdf8' : '#fde047');

          const label = flips === 1 ? '后空翻加速!!' : (flips === 2 ? '双周后空翻!!' : `${flips}周极限空翻!!!`);
          addFloatText(p.x, p.y - 108, `+${pts} ${label}`, nextFlame === 3 ? '#38bdf8' : '#fde047', flips >= 2 ? 36 : 33, true);

          bumpStat('flips', flips);
          if (flips >= 2) bumpStat('dblFlips', 1);
        }
        // 3) 正常安全着陆（雪花粒子 + 轻微压扁回弹）
        else {
          p.rot = landAng;
          p.vy = terrain.getSlope(p.x) * p.vx;
          p.scaleX = 1.24;
          p.scaleY = 0.78;
          if (flips === 0 && p.airTime > 0.6 && angErr <= DEG_30) {
            const pts = 50 * getRankInfo(save.stars).current.mult;
            G.bonusScore += pts;
            p.vx += 85;
            grantFlame(Math.max(p.flameLevel, 1), 2.0);
            audio.playLand(false);
            burstSnow(p.x, p.y, 16, 1.15);
            addFloatText(p.x, p.y - 84, `+${pts} 丝滑贴坡!`, '#7dd3fc', 22);
          } else {
            audio.playLand(p.airTime > 0.5);
            burstSnow(p.x, p.y, 14, 1.0);
          }
        }
      }
    }
  }

  // Turbo afterimage ghosts during Flame / Snowmobile
  if ((p.flameLevel >= 2 || p.mount === 'snowmobile') && Math.random() < 0.42) {
    G.afterimages.push({ x: p.x, y: p.y, rot: p.rot, key: getCurrentPlayerSpriteKey(), h: getCurrentPlayerSpriteH(), alpha: 0.34 });
  }
  for (let i = G.afterimages.length - 1; i >= 0; i--) {
    G.afterimages[i].alpha -= dt * 1.6;
    if (G.afterimages[i].alpha <= 0) G.afterimages.splice(i, 1);
  }

  updateEntities(dt);

  // ---- 雪崩速度：随距离缓慢加速，开局慢一截，2000m后逐渐逼近，摔倒不减速 ----
  const targetAv = G.distance < 2000
    ? 340 + (G.distance / 2000) * 190
    : Math.min(820, 530 + (G.distance - 2000) * 0.12);
  G.avalancheSpeed = lerp(G.avalancheSpeed, targetAv, dt * 0.9);
  G.avalancheX += G.avalancheSpeed * dt;

  const gap = p.x - G.avalancheX;
  const dangerProx = clamp(1 - (gap - 130) / 560, 0, 1);
  if (dangerProx > 0.18) G.shake = Math.max(G.shake, dangerProx * 0.25);

  // Avalanche churning snow mist (denser when approaching!)
  const mistProb = 0.65 + dangerProx * 0.9;
  if (Math.random() < mistProb) {
    const burstCnt = dangerProx > 0.45 ? 4 : 2;
    burstSnow(G.avalancheX + 35, terrain.getHeight(G.avalancheX) - 55 - Math.random() * 110, burstCnt, 1.45, '#e0f2fe');
  }

  audio.updateContinuous({
    avalancheProx: dangerProx,
    skiSpeed01: clamp((p.vx - 260) / 680, 0, 1),
    grounded: p.grounded && !p.heliActive && p.crashTimer <= 0,
    engineMode: p.heliActive ? 'heli' : (p.mount === 'snowmobile' ? 'snowmobile' : 'none')
  });

  if (!p.heliActive && G.avalancheX + 64 >= p.x) {
    triggerGameOver();
    return;
  }

  const newDist = Math.max(0, (p.x - G.startX) / PX_PER_M);
  if (newDist > G.distance) {
    const prevM = Math.floor(G.distance);
    G.distance = newDist;
    const curM = Math.floor(G.distance);
    if (curM > prevM) bumpStat('distance', curM, true);
  }
  populateAhead(p.x + 2800);
  terrain.pruneBefore(Math.min(G.avalancheX, p.x - 1400) - 950);

  const gUnder = terrain.getHeight(p.x);
  const alt = Math.max(0, gUnder - p.y);
  const speed01 = clamp((p.vx - 440) / 560, 0, 1);
  const targetZoom = clamp(1.0 - speed01 * 0.14 - Math.min(0.24, alt / 920) - (p.flameLevel === 3 ? 0.04 : 0), 0.62, 1.02) * viewScale;
  G.camZoom = lerp(G.camZoom, targetZoom, dt * 3.4);

  const leadX = (viewW * 0.18) / G.camZoom + speed01 * 80;
  G.camX = lerp(G.camX, p.x + leadX, Math.min(1, dt * 9));
  G.camY = lerp(G.camY, (p.y * 0.64 + gUnder * 0.36) - (viewH * 0.05) / G.camZoom, Math.min(1, dt * 6.5));
  G.shake = Math.max(0, G.shake - dt * 1.9);

  updateCabinSmoke(dt);
  updateParticles(dt);
  updateFloatTexts(dt);
  updateHud();

  G.justPressed = false;
  G.justReleased = false;
}

function updateEntities(dt) {
  const p = G.p;
  const pruneX = Math.max(G.avalancheX - 850, p.x - 1900);
  const mult = getRankInfo(save.stars).current.mult;
  const magnetR = 96 + (save.upgradeLevels.coin_magnet || 0) * 52 + (p.heliActive ? 70 : 0);

  // Boost pads
  for (const bp of G.boostPads) {
    if (!bp.triggered && p.grounded && !p.heliActive && p.x >= bp.x && p.x <= bp.x + bp.len) {
      bp.triggered = true;
      p.vx += 275;
      grantFlame(Math.max(p.flameLevel + 1, 1), 3.0);
      G.bonusScore += 60 * mult;
      G.shake = Math.max(G.shake, 0.24);
      audio.playBoost();
      burstSparks(p.x, p.y - 20, 14, '#38bdf8');
      addFloatText(p.x, p.y - 84, `+${60 * mult} 冰晶加速带!`, '#38bdf8', 23);
      bumpStat('boosts', 1);
    }
  }
  G.boostPads = G.boostPads.filter(b => b.x + b.len > pruneX);

  // Ramps
  for (const r of G.ramps) {
    if (!r.used && p.grounded && !p.heliActive && p.x >= r.x + r.len * 0.6 && p.x <= r.x + r.len + 28) {
      r.used = true;
      const cr = p.charging ? clamp(p.chargeTime / CHARGE_MAX_SEC, 0, 1) : 0.45;
      performJump(Math.max(1.22, lerp(1.0, CHARGE_BOOST_MULT, cr)), 165);
      addFloatText(p.x, p.y - 96, '超级跳台起飞！按住空翻！', '#fde047', 23);
    }
  }
  G.ramps = G.ramps.filter(r => r.x + r.len > pruneX);

  // Ice tunnels
  for (const tn of G.tunnels) {
    if (!tn.cleared && p.x >= tn.x + tn.len * 0.5 && p.x <= tn.x + tn.len + 30) {
      tn.cleared = true;
      const alt = terrain.getHeight(p.x) - p.y;
      const isTop = alt > 115;
      const pts = (isTop ? 160 : 120) * mult;
      G.bonusScore += pts;
      p.vx += 130;
      burstSparks(p.x, p.y - 36, 14, '#5eead4');
      audio.playBoost();
      addFloatText(p.x, p.y - 94, isTop ? `+${pts} 飞跃冰晶穹顶!` : `+${pts} 穿越极光冰窟!`, '#5eead4', 23);
      bumpStat('tunnels', 1);
    }
  }
  G.tunnels = G.tunnels.filter(t => t.x + t.len > pruneX);

  // Scenic Background-Only Cabins (no collision!)
  G.cabins = G.cabins.filter(c => c.x > Math.min(pruneX, p.x - 1600) - 200);

  // Coins
  const pMidY = p.y - 40;
  for (const c of G.coins) {
    if (c.collected) continue;
    const dx = p.x - c.x;
    const dy = pMidY - c.y;
    const d2 = dx * dx + dy * dy;
    const grabR = p.heliActive ? 82 : (p.mount ? 72 : 58);
    if (d2 < grabR * grabR) {
      c.collected = true;
      G.runCoins += 1;
      audio.playCoin();
      burstSparks(c.x, c.y, 5, '#facc15');
      bumpStat('coins', 1);
    } else if (d2 < magnetR * magnetR) {
      c.x = lerp(c.x, p.x, dt * 10);
      c.y = lerp(c.y, pMidY, dt * 10);
    }
  }
  G.coins = G.coins.filter(c => !c.collected && c.x > pruneX);

  // Rideable Companions
  for (const pk of G.pickups) {
    if (pk.taken) continue;
    pk.x += pk.vx * dt;
    const py = terrain.getHeight(pk.x);
    if (!p.heliActive) {
      const dx = Math.abs(p.x - pk.x);
      const dy = Math.abs(p.y - py);
      if (dx < 72 && dy < 76) {
        if (p.crashTimer > 0) {
          // Bumped into 凑企鹅 while crashed -> couldn't mount, play sad voice once!
          if (pk.kind === 'penguin' && !pk.missed) {
            pk.missed = true;
            audio.playPenguinSad();
          }
        } else {
          pk.taken = true;
          mountCompanion(pk.kind);
        }
      }
    }
  }
  G.pickups = G.pickups.filter(pk => !pk.taken && pk.x > pruneX);

  // Patrolling 牢奶直升机
  for (const h of G.helis) {
    if (h.grabbed) continue;
    h.x += h.vx * dt;
    const gY = terrain.getHeight(h.x);
    const dP = h.x - p.x;
    const dip = (dP > -60 && dP < 500) ? 72 : 0;
    const targetY = gY - 190 + dip + Math.sin(G.time * 4 + h.phase) * 14;
    h.y = lerp(h.y, targetY, dt * 3.6);
    if (!p.heliActive && p.crashTimer <= 0) {
      if (Math.abs(p.x - h.x) < 88 && Math.abs((p.y - 40) - h.y) < 96) {
        grabByHeli(h);
      }
    }
  }
  G.helis = G.helis.filter(h => !h.grabbed && h.x > pruneX);

  // Obstacles (pine.png / rock.png)
  for (const ob of G.obstacles) {
    if (ob.smashed) {
      ob.x += ob.vx * dt;
      ob.yOff += ob.vy * dt;
      ob.vy += 980 * dt;
      ob.rot += ob.vrot * dt;
      continue;
    }
    const obY = terrain.getHeight(ob.x);
    if (!p.heliActive && p.crashTimer <= 0) {
      const dx = Math.abs(p.x - ob.x);
      const alt = obY - p.y;
      if (dx < ob.hitW && alt < ob.hitH * 0.70 && alt > -32) {
        const invincible = !!p.mount || p.flameLevel >= 2 || (p.flameLevel >= 1 && ob.variant === 'pine');
        ob.smashed = true;
        ob.vx = p.vx + 240;
        ob.vy = -440;
        ob.vrot = 8.5;

        if (invincible) {
          const pts = 80 * mult;
          G.bonusScore += pts;
          G.shake = Math.max(G.shake, 0.34);
          G.hitStop = 0.028;
          audio.playSmash(ob.variant === 'pine');
          burstDebris(ob.x, obY - 30, 12, ob.variant === 'pine' ? '#15803d' : '#94a3b8');
          burstSnow(ob.x, obY - 32, 16, 1.3);
          addFloatText(ob.x, obY - 96, `+${pts} 霸气撞碎!`, '#86efac', 23);
          bumpStat('smashes', 1);
        } else {
          p.crashTimer = CRASH_DUR;
          p.vx = Math.max(190, p.vx * 0.45);
          p.grounded = true;
          p.charging = false;
          p.chargeTime = 0;
          p.y = terrain.getHeight(p.x);
          p.flameLevel = 0;
          p.flameTimer = 0;
          G.combo = 1;
          G.comboTimer = 0;
          G.shake = 0.72;
          G.hitStop = 0.05;
          audio.playCrash();
          burstSnow(p.x, p.y - 18, 24, 1.4);
          addFloatText(p.x, p.y - 88, '撞到障碍啦！狂点起身！', '#f87171', 23);
        }
      }
    }
  }
  G.obstacles = G.obstacles.filter(o => o.x > pruneX && o.yOff < 650);

  for (const e of G.ejected) {
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    if (e.kind !== 'heli') e.vy += 880 * dt;
    e.rot += e.vrot * dt;
    e.life -= dt;
  }
  G.ejected = G.ejected.filter(e => e.life > 0);
  G.signs = G.signs.filter(s => s.x > pruneX);
}

function updateCabinSmoke(dt) {
  for (const c of G.cabins) {
    c.smokeTimer -= dt;
    if (c.smokeTimer <= 0) {
      c.smokeTimer = 0.25 + Math.random() * 0.2;
      const cy = terrain.getHeight(c.x);
      G.particles.push({
        x: c.x + 36, y: cy - 154,
        vx: -20 + Math.random() * 14, vy: -46 - Math.random() * 24,
        r: 6 + Math.random() * 5,
        life: 1.5, maxLife: 1.5,
        color: 'rgba(255,255,255,0.72)', gravity: -14, kind: 'smoke'
      });
    }
  }
}

function updateParticles(dt) {
  for (let i = G.particles.length - 1; i >= 0; i--) {
    const pt = G.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += pt.gravity * dt;
    pt.life -= dt;
    if (pt.kind === 'smoke') pt.r += dt * 7;
    if (pt.kind === 'plank') pt.rot += pt.vrot * dt;
    if (pt.life <= 0) G.particles.splice(i, 1);
  }
}

function updateFloatTexts(dt) {
  const drift = G.mode === 'playing' ? G.p.vx * 0.45 : 0;
  for (let i = G.floatTexts.length - 1; i >= 0; i--) {
    const ft = G.floatTexts[i];
    ft.x += drift * dt;
    ft.y += ft.vy * dt;
    ft.vy *= Math.pow(0.2, dt);
    ft.life -= dt;
    if (ft.life <= 0) G.floatTexts.splice(i, 1);
  }
}

// ============================================================================
// 6. COMPLETE 6-LAYER 2D RENDER PIPELINE (100% v3 Sprites + Illustrated World)
// ============================================================================
function getCurrentPlayerSpriteKey() {
  const p = G.p;
  if (p.heliActive) return 'heli-4';
  if (p.crashTimer > 0) {
    const progress = clamp(1 - p.crashTimer / CRASH_DUR, 0, 0.999);
    const frame = Math.min(4, Math.floor(progress * 4) + 1);
    return `hero-crash-${frame}`;
  }
  if (p.mount === 'penguin') return 'penguin-4';
  if (p.mount === 'feidudu') {
    if (!p.grounded) return 'feidudu-ride-2';
    return `feidudu-ride-${(Math.floor(G.time * 10) % 4) + 1}`;
  }
  if (p.mount === 'snowmobile') return `snowmobile-${(Math.floor(G.time * 12) % 4) + 1}`;
  if (!p.grounded) return p.isFlipping ? 'hero-ski-4' : 'hero-ski-3';
  if (p.charging) return 'hero-ski-2';
  return 'hero-ski-1';
}

function getCurrentPlayerSpriteH() {
  const p = G.p;
  if (p.heliActive) return 154;
  if (p.crashTimer > 0) return 86;
  if (p.mount === 'penguin') return 84;
  if (p.mount === 'feidudu') return 118;
  if (p.mount === 'snowmobile') return 94;
  if (p.grounded && p.charging) return 72;
  return 88;
}

function render() {
  ctx.save();
  ctx.scale(dpr, dpr);

  const mapCfg = getCurrentMap();
  const biome = sampleBiome(mapCfg.biomeMode, G.distance);
  backdrop.drawSkyAndMountains(ctx, viewW, viewH, G.camX, G.time, biome, sprites.background, mapCfg.biomeMode, sprites.sun);

  const shakeMag = G.shake * 14;
  const sx = (Math.random() - 0.5) * shakeMag;
  const sy = (Math.random() - 0.5) * shakeMag;

  ctx.save();
  ctx.translate(viewW * 0.5 + sx, viewH * 0.52 + sy);
  ctx.scale(G.camZoom, G.camZoom);
  ctx.translate(-G.camX, -G.camY);

  const halfW = (viewW * 0.64) / G.camZoom;
  const halfH = (viewH * 0.74) / G.camZoom;
  const viewLeft = G.camX - halfW;
  const viewRight = G.camX + halfW;
  const viewBottom = G.camY + halfH + 920;

  drawTunnels(viewLeft, viewRight, 'back');

  // Scenic Background-Only 奶蛙小木屋 (cabin.png, non-colliding!)
  for (const c of G.cabins) {
    if (c.x < viewLeft - 240 || c.x > viewRight + 240) continue;
    ctx.save();
    ctx.translate(c.x, terrain.getHeight(c.x) + 14);
    drawSprite(ctx, 'cabin', 176, { rot: terrain.getAngle(c.x) * 0.4 });
    ctx.restore();
  }

  for (const s of G.signs) {
    if (s.x < viewLeft - 100 || s.x > viewRight + 100) continue;
    drawSignpost2D(s.x, terrain.getHeight(s.x), s.label);
  }

  backdrop.drawSnowSlope(ctx, terrain, viewLeft - 60, viewRight + 80, viewBottom, G.camX, biome);
  drawSkiTracks();
  drawBoostPads(viewLeft, viewRight);
  drawRamps(viewLeft, viewRight);

  // Obstacles (pine.png / rock.png)
  for (const ob of G.obstacles) {
    if (ob.x < viewLeft - 180 || ob.x > viewRight + 180) continue;
    const oy = terrain.getHeight(ob.x);
    const h = (ob.variant === 'pine' ? 102 : 76) * ob.scale;
    if (!ob.smashed) drawShadow(ob.x, oy + 2, 42 * ob.scale, 0.22);
    ctx.save();
    ctx.translate(ob.x, oy + ob.yOff + 4);
    drawSprite(ctx, ob.variant, h, {
      rot: ob.smashed ? ob.rot : terrain.getAngle(ob.x) * 0.55,
      rotateAroundCenter: ob.smashed
    });
    ctx.restore();
  }

  // Spinning Coins (coin-1..4.png sequence!)
  for (const c of G.coins) {
    if (c.collected || c.x < viewLeft - 60 || c.x > viewRight + 60) continue;
    const bob = Math.sin(G.time * 5 + c.phase) * 5;
    const frame = (Math.floor(G.time * 7.5 + c.phase) % 4) + 1;
    ctx.save();
    ctx.translate(c.x, c.y + bob);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
    ctx.beginPath();
    ctx.arc(0, -19, 23, 0, Math.PI * 2);
    ctx.fill();
    drawSprite(ctx, `coin-${frame}`, 38);
    ctx.restore();
  }

  // Rideable Companions on slope (penguin-1..3, feidudu-1..3, snowmobile-1..4!)
  for (const pk of G.pickups) {
    if (pk.taken || pk.x < viewLeft - 160 || pk.x > viewRight + 160) continue;
    const py = terrain.getHeight(pk.x);
    const hop = Math.abs(Math.sin(G.time * 5 + pk.phase)) * 4;
    drawShadow(pk.x, py + 2, 44, 0.16);
    ctx.save();
    ctx.translate(pk.x, py - hop + 3);
    const ang = terrain.getAngle(pk.x);
    let key, h;
    if (pk.kind === 'penguin') {
      key = `penguin-${(Math.floor(G.time * 8 + pk.phase) % 3) + 1}`;
      h = 66;
    } else if (pk.kind === 'feidudu') {
      key = `feidudu-${(Math.floor(G.time * 9 + pk.phase) % 3) + 1}`;
      h = 94;
    } else {
      key = `snowmobile-${(Math.floor(G.time * 12 + pk.phase) % 4) + 1}`;
      h = 84;
    }
    drawSprite(ctx, key, h, { rot: ang });

    // Clean golden chevron marker floating above rideables
    const chevY = -(h + 16) + Math.sin(G.time * 7 + pk.phase) * 5;
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#231815';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, chevY + 12);
    ctx.lineTo(-9, chevY);
    ctx.lineTo(9, chevY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Patrolling 牢奶直升机 (heli-1..3.png sequence!)
  for (const h of G.helis) {
    if (h.grabbed || h.x < viewLeft - 220 || h.x > viewRight + 220) continue;
    const frame = (Math.floor(G.time * 12 + h.phase) % 3) + 1;
    ctx.save();
    ctx.translate(h.x, h.y);
    const pulse = 0.22 + 0.14 * Math.sin(G.time * 7);
    ctx.fillStyle = `rgba(192, 132, 252, ${pulse})`;
    ctx.beginPath();
    ctx.arc(0, -10, 32, 0, Math.PI * 2);
    ctx.fill();
    drawSprite(ctx, `heli-${frame}`, 132, { rot: 0.06 });
    ctx.restore();
  }

  // Ejected mounts hopping away
  for (const e of G.ejected) {
    ctx.save();
    ctx.globalAlpha = clamp(e.life, 0, 1);
    ctx.translate(e.x, e.y);
    const key = e.kind === 'penguin' ? 'penguin-1'
      : (e.kind === 'feidudu' ? 'feidudu-1'
        : (e.kind === 'snowmobile' ? 'snowmobile-1' : 'heli-1'));
    const h = e.kind === 'heli' ? 128 : (e.kind === 'feidudu' ? 92 : 76);
    drawSprite(ctx, key, h, { rot: e.rot, rotateAroundCenter: e.kind !== 'heli' });
    ctx.restore();
  }

  // Speed Flame Afterimages
  for (const ai of G.afterimages) {
    ctx.save();
    ctx.globalAlpha = ai.alpha * 0.36;
    ctx.translate(ai.x, ai.y);
    drawSprite(ctx, ai.key, ai.h, { rot: ai.rot, rotateAroundCenter: true });
    ctx.restore();
  }

  // Main Player Sprite (+ Mounted Sequence Frame or Helicopter Frame 4!)
  drawMainPlayer(biome.night);

  drawTunnels(viewLeft, viewRight, 'front');

  // Roaring Avalanche (avalanche.png!)
  drawAvalancheWave(ctx, G.avalancheX, x => terrain.getHeight(x), x => terrain.getAngle(x), viewLeft, G.time);

  drawParticles();
  drawFloatTexts();

  ctx.restore();

  backdrop.drawForegroundFX(ctx, viewW, viewH, G.camX, G.mode === 'playing' ? G.p.vx : 120, G.p.flameLevel, G.time, biome);
  ctx.restore();
}

function drawShadow(x, y, rx, alpha = 0.22) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(terrain.getAngle(x));
  ctx.fillStyle = `rgba(30, 58, 138, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, Math.max(10, rx), Math.max(3, rx * 0.2), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMainPlayer(nightAlpha) {
  const p = G.p;
  const gY = terrain.getHeight(p.x);
  const alt = Math.max(0, gY - p.y);
  const shadScale = clamp(1 - alt / 460, 0.25, 1);
  drawShadow(p.x, gY + 2, (p.mount ? 52 : 36) * shadScale, 0.24 * shadScale);

  // Ground charge meter directly beneath skis while holding!
  if (p.charging && p.grounded && p.chargeTime > 0.025) {
    const cr = clamp(p.chargeTime / CHARGE_MAX_SEC, 0, 1);
    ctx.save();
    ctx.translate(p.x, p.y + 10);
    ctx.rotate(terrain.getAngle(p.x));
    ctx.fillStyle = 'rgba(15, 35, 66, 0.58)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-38, 2, 76, 11, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = cr > 0.8 ? '#f97316' : '#facc15';
    ctx.beginPath();
    ctx.roundRect(-35, 4.5, 70 * cr, 6, 3);
    ctx.fill();
    ctx.restore();
  }

  const key = getCurrentPlayerSpriteKey();
  const h = getCurrentPlayerSpriteH();

  // Calibrate built-in ski tilt of hero-ski-1/2 so skis sit dead-flush on snow slopes!
  let tiltComp = 0;
  let anchorShiftY = 4;
  if (key === 'hero-ski-1') { tiltComp = -0.19; anchorShiftY = 6; }
  else if (key === 'hero-ski-2') { tiltComp = -0.12; anchorShiftY = 5; }
  else if (key === 'penguin-4') { anchorShiftY = 4; }
  else if (key.startsWith('feidudu-ride-')) { anchorShiftY = 5; }
  else if (key.startsWith('snowmobile-')) { anchorShiftY = 5; }

  ctx.save();
  ctx.translate(p.x, p.heliActive ? p.y + 42 : p.y);

  // Pure VFX Flame aura & Night headlight beam behind sprite
  if (p.flameLevel > 0 && p.crashTimer <= 0 && !p.heliActive) {
    ctx.save();
    ctx.rotate(p.rot);
    drawSpeedFlameAura(ctx, p.flameLevel, G.time);
    ctx.restore();
  }
  if (p.mount === 'snowmobile' && !p.heliActive) {
    ctx.save();
    ctx.rotate(p.rot);
    drawHeadlightBeam(ctx, nightAlpha);
    ctx.restore();
  }

  const spinCenter = !p.grounded || p.heliActive;
  drawSprite(ctx, key, h, {
    rot: p.rot + (p.grounded ? tiltComp : 0),
    rotateAroundCenter: spinCenter,
    scaleX: p.scaleX,
    scaleY: p.scaleY,
    anchorShiftY
  });

  ctx.restore();
}

function drawSkiTracks() {
  if (G.skiTrack.length < 2) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 185, 240, 0.56)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  let penDown = false;
  for (let i = 0; i < G.skiTrack.length; i++) {
    const pt = G.skiTrack[i];
    if (!penDown) { ctx.moveTo(pt.x, pt.y); penDown = true; }
    else ctx.lineTo(pt.x, pt.y);
    if (pt.brk) penDown = false;
  }
  ctx.stroke();
  ctx.restore();
}

function drawBoostPads(leftX, rightX) {
  for (const bp of G.boostPads) {
    if (bp.x + bp.len < leftX || bp.x > rightX) continue;
    const n = 5;
    const seg = bp.len / n;
    for (let i = 0; i < n; i++) {
      const cx = bp.x + i * seg + seg * 0.5;
      const cy = terrain.getHeight(cx);
      const pulse = 0.45 + 0.55 * Math.sin(G.time * 13 - i * 1.1);
      ctx.save();
      ctx.translate(cx, cy + 2);
      ctx.rotate(terrain.getAngle(cx));
      ctx.fillStyle = `rgba(14, 165, 233, ${0.38 + pulse * 0.34})`;
      ctx.fillRect(-seg * 0.5, -5, seg, 12);
      ctx.strokeStyle = pulse > 0.7 ? '#fef08a' : '#7dd3fc';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-8, -8); ctx.lineTo(6, 0); ctx.lineTo(-8, 8);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawRamps(leftX, rightX) {
  for (const r of G.ramps) {
    if (r.x + r.len < leftX || r.x > rightX) continue;
    const x0 = r.x, y0 = terrain.getHeight(x0);
    const x1 = r.x + r.len, y1G = terrain.getHeight(x1), y1T = y1G - r.h;
    ctx.save();
    const wg = ctx.createLinearGradient(x0, y1T, x0, y1G);
    wg.addColorStop(0, '#b45309');
    wg.addColorStop(1, '#78350f');
    ctx.fillStyle = wg;
    ctx.strokeStyle = '#231815';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + 4);
    ctx.quadraticCurveTo(x0 + r.len * 0.56, lerp(y0, y1G, 0.56) - r.h * 0.22, x1, y1T);
    ctx.lineTo(x1, y1G + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x0, y0 + 2);
    ctx.quadraticCurveTo(x0 + r.len * 0.56, lerp(y0, y1G, 0.56) - r.h * 0.22, x1, y1T);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(x1 - 5, y1T); ctx.lineTo(x1 - 5, y1T - 36);
    ctx.stroke();
    const fl = Math.sin(G.time * 13 + r.x) * 4;
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#231815';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1 - 5, y1T - 36);
    ctx.lineTo(x1 + 22, y1T - 28 + fl);
    ctx.lineTo(x1 - 5, y1T - 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawTunnels(leftX, rightX, pass) {
  for (const tn of G.tunnels) {
    if (tn.x + tn.len < leftX - 80 || tn.x > rightX + 80) continue;
    const x0 = tn.x, y0 = terrain.getHeight(x0);
    const x1 = tn.x + tn.len, y1 = terrain.getHeight(x1);
    const roofH = 142;
    ctx.save();
    if (pass === 'back') {
      const ig = ctx.createLinearGradient(x0, y0 - roofH, x0, y0 + 24);
      ig.addColorStop(0, 'rgba(8, 47, 73, 0.84)');
      ig.addColorStop(0.55, 'rgba(14, 116, 144, 0.62)');
      ig.addColorStop(1, 'rgba(56, 189, 248, 0.38)');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + 28);
      ctx.lineTo(x0, y0 - roofH + 10);
      ctx.quadraticCurveTo((x0 + x1) * 0.5, (y0 + y1) * 0.5 - roofH - 36, x1, y1 - roofH + 10);
      ctx.lineTo(x1, y1 + 28);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(12, 74, 110, 0.78)';
      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 2.6;
      for (const [px, py] of [[x0 + 8, y0], [x1 - 8, y1]]) {
        ctx.beginPath();
        ctx.moveTo(px - 18, py + 18);
        ctx.lineTo(px - 10, py - roofH + 16);
        ctx.lineTo(px + 10, py - roofH + 16);
        ctx.lineTo(px + 18, py + 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else {
      const pg = ctx.createLinearGradient(x0, y0 - roofH, x0, y0 + 20);
      pg.addColorStop(0, '#e0f2fe');
      pg.addColorStop(0.45, '#38bdf8');
      pg.addColorStop(1, '#0369a1');
      ctx.fillStyle = pg;
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 3;
      for (const [px, py] of [[x0, y0], [x1, y1]]) {
        ctx.beginPath();
        ctx.moveTo(px - 22, py + 14);
        ctx.lineTo(px - 14, py - roofH + 14);
        ctx.lineTo(px + 14, py - roofH + 14);
        ctx.lineTo(px + 22, py + 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(px, py + 10, 28, 10, terrain.getAngle(px), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pg;
      }

      const cg = ctx.createLinearGradient(x0, y0 - roofH - 44, x0, y0 - roofH + 34);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.4, '#7dd3fc');
      cg.addColorStop(1, '#0284c7');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(x0 - 20, y0 - roofH + 18);
      ctx.quadraticCurveTo((x0 + x1) * 0.5, (y0 + y1) * 0.5 - roofH - 48, x1 + 20, y1 - roofH + 18);
      ctx.lineTo(x1 + 12, y1 - roofH + 38);
      const teeth = 7;
      for (let i = teeth; i >= 0; i--) {
        const u = i / teeth;
        const tx = lerp(x0, x1, u);
        const ty = lerp(y0, y1, u) - roofH + 24 - Math.sin(u * Math.PI) * 18;
        ctx.lineTo(tx, ty + (i % 2 === 0 ? 22 : 4));
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawSignpost2D(x, y, label) {
  ctx.save();
  ctx.translate(x, y + 4);
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#231815';
  ctx.lineWidth = 2.6;
  ctx.fillRect(-5, -72, 10, 72);
  ctx.strokeRect(-5, -72, 10, 72);
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.roundRect(-36, -98, 72, 32, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#7c2d12';
  ctx.font = '900 16px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -82);
  ctx.restore();
}

function drawParticles() {
  for (const pt of G.particles) {
    const a = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color;
    if (pt.kind === 'star') {
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.life * 8);
      ctx.fillRect(-pt.r, -pt.r * 0.35, pt.r * 2, pt.r * 0.7);
      ctx.fillRect(-pt.r * 0.35, -pt.r, pt.r * 0.7, pt.r * 2);
    } else if (pt.kind === 'plank') {
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.strokeStyle = '#231815';
      ctx.lineWidth = 2;
      ctx.fillRect(-pt.r, -pt.r * 0.4, pt.r * 2, pt.r * 0.8);
      ctx.strokeRect(-pt.r, -pt.r * 0.4, pt.r * 2, pt.r * 0.8);
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawFloatTexts() {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const screenLeft = G.camX - (viewW * 0.5) / G.camZoom;
  const screenRight = G.camX + (viewW * 0.5) / G.camZoom;
  const screenTop = G.camY - (viewH * 0.52) / G.camZoom;
  const pad = 26 / G.camZoom;
  const minY = screenTop + (viewH <= 500 ? 104 : 192) / G.camZoom;
  for (const ft of G.floatTexts) {
    const t = ft.life / ft.maxLife;
    const popMax = ft.prominent ? 1.38 : 1.24;
    const scale = t > 0.84 ? lerp(popMax, 1.0, (1 - t) / 0.16) : 1;
    ctx.font = `900 ${ft.size}px "PingFang SC","Microsoft YaHei",sans-serif`;
    const halfW = (ctx.measureText(ft.text).width * scale) * 0.5;
    const drawX = clamp(ft.x, screenLeft + halfW + pad, screenRight - halfW - pad);
    const drawY = Math.max(minY, ft.y);
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 2.1);
    ctx.translate(drawX, drawY);
    ctx.scale(scale, scale);
    if (ft.prominent) {
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 18;
      ctx.lineWidth = 8;
    } else {
      ctx.lineWidth = 5.5;
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeText(ft.text, 0, 0);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

// ============================================================================
// 7. MISSIONS, RANKS, SHOP, MAPS & UI CONTROLLERS
// ============================================================================
const hudEl = document.getElementById('hud');
const hudDist = document.getElementById('hudDist');
const hudCoins = document.getElementById('hudCoins');
const hudScore = document.getElementById('hudScore');
const hudMult = document.getElementById('hudMult');
const hudCombo = document.getElementById('hudCombo');
const hudBest = document.getElementById('hudBest');
const hudMissions = document.getElementById('hudMissions');
const statusBar = document.getElementById('statusBar');
const statusLabel = document.getElementById('statusLabel');
const statusExtra = document.getElementById('statusExtra');
const statusFill = document.getElementById('statusFill');
const avWarn = document.getElementById('avalancheWarn');
const avWarnText = document.getElementById('avalancheWarnText');
const dangerVignette = document.getElementById('dangerVignette');
const crashPrompt = document.getElementById('crashPrompt');

const startOverlay = document.getElementById('startOverlay');
const shopModal = document.getElementById('shopModal');
const mapModal = document.getElementById('mapModal');
const rankModal = document.getElementById('rankModal');
const pauseOverlay = document.getElementById('pauseOverlay');
const overOverlay = document.getElementById('overOverlay');
const btnStart = document.getElementById('btnStart');

function bumpStat(statKey, val = 1, isAbs = false) {
  if (isAbs) G.stats[statKey] = Math.max(G.stats[statKey], val);
  else G.stats[statKey] += val;

  let changed = false;
  let completedNow = false;
  for (const m of save.activeMissions) {
    if (m.done || m.stat !== statKey) continue;
    const curVal = Math.max(0, G.stats[statKey] - (m.base || 0));
    const np = Math.min(m.target, curVal);
    if (np !== m.progress) { m.progress = np; changed = true; }
    if (m.progress >= m.target) {
      m.done = true;
      changed = true;
      completedNow = true;
      const oldRank = getRankInfo(save.stars).current.level;
      G.bonusScore += m.reward * getRankInfo(save.stars).current.mult;
      save.coins += 40;
      save.stars += 1;
      const newRank = getRankInfo(save.stars).current;
      audio.playMissionDone();
      showToast(`★ 任务完成：${m.text} (+1★ & +40金币)`);
      if (G.p) addFloatText(G.p.x, G.p.y - 126, `★ 任务完成：${m.text}！`, '#86efac', 29, true);
      if (newRank.level > oldRank) {
        audio.playRankUp();
        showToast(`🎖️ 军衔晋升 Lv.${newRank.level} ${newRank.title}！永久得分 ×${newRank.mult}！`, true);
      }
      persistSave(save);
    }
  }
  if (completedNow && !G.missionRefreshTimer && save.activeMissions.every(m => m.done)) {
    const used = save.activeMissions.map(m => m.id);
    G.missionRefreshTimer = setTimeout(() => {
      G.missionRefreshTimer = null;
      if (G.mode !== 'playing' && G.mode !== 'paused') return;
      const fresh = pickFreshMissions(used, 3);
      fresh.forEach(m => { m.base = G.stats ? (G.stats[m.stat] || 0) : 0; });
      save.activeMissions = fresh;
      persistSave(save);
      renderMissionHUD();
    }, 1800);
  }
  if (changed) renderMissionHUD();
}

function renderMissionHUD() {
  hudMissions.innerHTML = save.activeMissions.map(m => `
    <div class="mission-item ${m.done ? 'done' : ''}">
      <span>${m.done ? '★ ' : '❄ '}${m.text}</span>
      <span class="mission-prog">${Math.floor(m.progress)}/${m.target}</span>
    </div>
  `).join('');
}

function updateHud(force = false) {
  const rank = getRankInfo(save.stars).current;
  G.totalScore = Math.floor(G.distance * rank.mult) + G.runCoins * 10 * rank.mult + G.bonusScore;

  hudDist.textContent = `${Math.floor(G.distance)} m`;
  hudCoins.textContent = String(G.runCoins);
  hudScore.textContent = `${G.totalScore.toLocaleString()} 分`;
  hudMult.textContent = `×${rank.mult}`;
  hudBest.textContent = `最高 ${Math.max(save.bestScore, G.totalScore).toLocaleString()}`;

  if (G.combo > 1) { hudCombo.textContent = `连击 x${G.combo}`; hudCombo.classList.add('active'); }
  else hudCombo.classList.remove('active');

  const p = G.p;
  crashPrompt.classList.toggle('show', G.mode === 'playing' && p.crashTimer > 0);

  if (p.heliActive) {
    statusBar.classList.add('active');
    statusLabel.textContent = '🚁 牢奶直升机护航 · 按住挂钩空翻';
    statusExtra.textContent = `${Math.max(0, p.heliTimer).toFixed(1)}s`;
    statusFill.style.width = `${clamp((p.heliTimer / p.heliMax) * 100, 0, 100)}%`;
    statusFill.style.background = 'linear-gradient(90deg, #a855f7, #facc15)';
  } else if (p.mount) {
    const cfg = MOUNT_CFG[p.mount];
    statusBar.classList.add('active');
    statusLabel.textContent = `${cfg.name} · 无敌冲刺`;
    statusExtra.textContent = `${Math.max(0, p.mountTimer).toFixed(1)}s`;
    statusFill.style.width = `${clamp((p.mountTimer / p.mountMax) * 100, 0, 100)}%`;
    statusFill.style.background = `linear-gradient(90deg, ${cfg.color}, #f97316)`;
  } else if (p.flameLevel > 0) {
    const flameNames = ['', '🟡 金焰加速', '🔥 烈焰破障', '💙 极寒蓝焰'];
    statusBar.classList.add('active');
    statusLabel.textContent = flameNames[p.flameLevel];
    statusExtra.textContent = `${Math.max(0, p.flameTimer).toFixed(1)}s`;
    statusFill.style.width = `${clamp((p.flameTimer / 4.5) * 100, 5, 100)}%`;
    statusFill.style.background = p.flameLevel === 3
      ? 'linear-gradient(90deg, #38bdf8, #e0f2fe)'
      : p.flameLevel === 2 ? 'linear-gradient(90deg, #ef4444, #facc15)' : 'linear-gradient(90deg, #facc15, #fb923c)';
  } else if (force || statusBar.classList.contains('active')) {
    statusBar.classList.remove('active');
  }

  if (G.mode === 'playing') {
    const gapPx = Math.max(0, p.x - (G.avalancheX + 64));
    const gapM = Math.round(gapPx / PX_PER_M);
    if (gapPx < 820) {
      avWarn.classList.add('visible');
      avWarn.classList.toggle('calm', gapPx > 390);
      avWarnText.textContent = gapPx <= 390 ? `雪崩逼近 ${gapM}m!` : `雪崩距离 ${gapM}m`;
    } else avWarn.classList.remove('visible');
    dangerVignette.style.opacity = (clamp(1 - (gapPx - 120) / 380, 0, 1) * 0.65).toFixed(2);
  } else {
    avWarn.classList.remove('visible');
    dangerVignette.style.opacity = '0';
  }
}

function refreshTitleMeta() {
  const { current, next } = getRankInfo(save.stars);
  document.getElementById('titleRankBadge').textContent = `Lv.${current.level} ${current.title} · 倍率 ×${current.mult}`;
  document.getElementById('titleCoinWallet').textContent = save.coins.toLocaleString();
  document.getElementById('titleBestVal').textContent = save.bestScore.toLocaleString();
  document.getElementById('titleMapName').textContent = getCurrentMap().name;
  document.getElementById('titleMissions').innerHTML = save.activeMissions.map(m =>
    `<li>${m.done ? '★ ' : '❄ '}${m.text}</li>`
  ).join('');
  document.getElementById('shopWallet').textContent = save.coins.toLocaleString();
  document.getElementById('mapWallet').textContent = save.coins.toLocaleString();
  document.getElementById('rankProgressText').textContent = next
    ? `距离 Lv.${next.level} ${next.title}（×${next.mult}）还差 ${next.starsNeed - save.stars} ★`
    : '已达到最高传说军衔！';
}

let shopTab = 'skis';
function renderShop() {
  refreshTitleMeta();
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === shopTab));
  const list = document.getElementById('shopGrid');
  if (shopTab === 'skis') {
    list.innerHTML = SKIS.map(item => {
      const owned = save.ownedSkis.includes(item.id);
      const eq = save.selectedSki === item.id;
      const hex = '#' + item.color.toString(16).padStart(6, '0');
      return `<div class="shop-item ${eq ? 'equipped' : ''}">
        <div class="shop-swatch" style="background:${hex}">🎿</div>
        <div class="shop-info"><div class="shop-name">${item.name}</div><div class="shop-desc">${item.desc}</div></div>
        <button class="shop-action ${eq ? 'is-eq' : ''}" data-kind="ski" data-id="${item.id}">${eq ? '已装备' : (owned ? '装备' : `🪙 ${item.price}`)}</button>
      </div>`;
    }).join('');
  } else {
    list.innerHTML = UPGRADES.map(u => {
      const lv = save.upgradeLevels[u.id] || 0;
      const maxed = lv >= u.maxLevel;
      const nextP = maxed ? 0 : u.prices[lv];
      let label = maxed ? '已满级' : `升级 🪙 ${nextP}`;
      let activeStart = false;
      if (u.toggleable && maxed) {
        const key = u.id === 'start_penguin' ? 'penguin' : 'snowmobile';
        activeStart = save.startMountPref === key;
        label = activeStart ? '开局启用中 ✓' : '点击启用开局';
      }
      return `<div class="shop-item ${activeStart ? 'equipped' : ''}">
        <div class="shop-swatch" style="background:linear-gradient(135deg,#38bdf8,#facc15)">Lv${lv}</div>
        <div class="shop-info"><div class="shop-name">${u.name} ${!u.toggleable ? `(${lv}/${u.maxLevel})` : ''}</div><div class="shop-desc">${u.desc}</div></div>
        <button class="shop-action ${activeStart ? 'is-eq' : ''}" data-kind="upgrade" data-id="${u.id}">${label}</button>
      </div>`;
    }).join('');
  }
}

document.getElementById('shopGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('.shop-action');
  if (!btn) return;
  audio.unlock();
  const { kind, id } = btn.dataset;
  if (kind === 'ski') {
    const it = SKIS.find(x => x.id === id);
    if (!save.ownedSkis.includes(id)) {
      if (save.coins < it.price) { showToast('金币不足！'); return; }
      save.coins -= it.price; save.ownedSkis.push(id); audio.playBuy();
    }
    save.selectedSki = id; persistSave(save); renderShop();
  } else if (kind === 'upgrade') {
    const u = UPGRADES.find(x => x.id === id);
    const lv = save.upgradeLevels[id] || 0;
    if (lv < u.maxLevel) {
      const price = u.prices[lv];
      if (save.coins < price) { showToast('金币不足！'); return; }
      save.coins -= price; save.upgradeLevels[id] = lv + 1;
      if (u.toggleable) save.startMountPref = id === 'start_penguin' ? 'penguin' : 'snowmobile';
      audio.playBuy(); persistSave(save); renderShop();
    } else if (u.toggleable) {
      const key = id === 'start_penguin' ? 'penguin' : 'snowmobile';
      save.startMountPref = save.startMountPref === key ? 'none' : key;
      persistSave(save); renderShop();
    }
  }
});

function renderMaps() {
  refreshTitleMeta();
  document.getElementById('mapGrid').innerHTML = MAPS.map(m => {
    const owned = save.ownedMaps.includes(m.id);
    const sel = save.selectedMap === m.id;
    return `<div class="map-card ${sel ? 'selected' : ''}" data-map="${m.id}">
      <div class="map-banner" style="background:${m.previewGrad}"><span class="map-tag">${m.badge}</span></div>
      <div class="map-body">
        <div class="map-title">${m.name}</div>
        <div class="map-sub">${m.subtitle}</div>
        <button class="shop-action ${sel ? 'is-eq' : ''}" style="margin-top:10px;width:100%">${sel ? '当前地图 ✓' : (owned ? '切换地图' : `解锁 🪙 ${m.price}`)}</button>
      </div>
    </div>`;
  }).join('');
}

document.getElementById('mapGrid').addEventListener('click', (e) => {
  const card = e.target.closest('.map-card');
  if (!card) return;
  audio.unlock();
  const id = card.dataset.map;
  const m = MAPS.find(x => x.id === id);
  if (!save.ownedMaps.includes(id)) {
    if (save.coins < m.price) { showToast('金币不足，先在奶蛙雪峰多攒些金币吧！'); return; }
    save.coins -= m.price; save.ownedMaps.push(id); audio.playBuy();
  }
  save.selectedMap = id; persistSave(save); resetWorld(false); renderMaps();
});

function renderRanks() {
  refreshTitleMeta();
  const { current } = getRankInfo(save.stars);
  document.getElementById('rankStarsTotal').textContent = `${save.stars} ★`;
  document.getElementById('rankMissionsBox').innerHTML = save.activeMissions.map(m => `
    <div class="rank-mission-row ${m.done ? 'done' : ''}">
      <span>${m.done ? '★' : '❄'} ${m.text}</span>
      <strong>${Math.floor(m.progress)} / ${m.target}</strong>
    </div>
  `).join('');
  document.getElementById('rankLadder').innerHTML = RANKS.map(r => `
    <div class="ladder-chip ${r.level === current.level ? 'cur' : (r.level < current.level ? 'past' : '')}">
      <span>Lv.${r.level} ${r.title}</span><b>×${r.mult}</b>
    </div>
  `).join('');
}

function openModal(el) {
  [shopModal, mapModal, rankModal].forEach(m => m.classList.remove('visible'));
  if (el) el.classList.add('visible');
}

function isMobileTouch() {
  return window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

function tryLandscapeFullscreen(toggle = false) {
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (toggle && fsEl) {
    (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
    return;
  }
  const root = document.documentElement;
  const reqFs = root.requestFullscreen || root.webkitRequestFullscreen;
  const lockLand = () => {
    try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch {}
  };
  const onFail = () => {
    lockLand();
    if (toggle && forceLandscape && !(document.fullscreenElement || document.webkitFullscreenElement)) {
      landscapeFlipCcw = !landscapeFlipCcw;
      stageEl.classList.toggle('flip-ccw', landscapeFlipCcw);
      showToast('已切换横屏方向');
    }
  };
  if (reqFs && !fsEl) {
    try {
      const p = reqFs.call(root);
      if (p && typeof p.then === 'function') p.then(lockLand).catch(onFail);
      else lockLand();
    } catch {
      onFail();
    }
  } else {
    onFail();
  }
}

function startRun() {
  if (!G.assetsReady) return;
  audio.unlock();
  audio.setPaused(false);
  if (isMobileTouch()) tryLandscapeFullscreen(false);
  openModal(null);
  startOverlay.classList.remove('visible');
  pauseOverlay.classList.remove('visible');
  overOverlay.classList.remove('visible');
  resetWorld(true);
  renderMissionHUD();
  G.mode = 'intro';
  G.introTimer = 0.72;
  G.shake = 0.45;
  audio.playSmash(true);
}

function returnToTitle() {
  if (G.missionRefreshTimer) { clearTimeout(G.missionRefreshTimer); G.missionRefreshTimer = null; }
  G.mode = 'title';
  audio.updateContinuous({});
  hudEl.classList.remove('visible');
  crashPrompt.classList.remove('show');
  pauseOverlay.classList.remove('visible');
  overOverlay.classList.remove('visible');
  startOverlay.classList.add('visible');
  resetWorld(false);
  refreshTitleMeta();
}

function togglePause(force) {
  if (G.mode === 'playing' && force !== false) {
    G.mode = 'paused';
    G.holding = false;
    audio.setPaused(true);
    pauseOverlay.classList.add('visible');
  } else if (G.mode === 'paused' && force !== true) {
    G.mode = 'playing';
    audio.setPaused(false);
    pauseOverlay.classList.remove('visible');
  }
}

function triggerGameOver() {
  if (G.mode === 'gameover') return;
  if (G.missionRefreshTimer) { clearTimeout(G.missionRefreshTimer); G.missionRefreshTimer = null; }
  G.mode = 'gameover';
  G.overLockedUntil = performance.now() + 500;
  G.holding = false;
  audio.updateContinuous({});
  audio.playGameOver();
  G.shake = 0.95;
  burstSnow(G.p.x, G.p.y - 24, 46, 1.85, '#ffffff');
  burstSnow(G.p.x, G.p.y - 16, 20, 1.45, '#bae6fd');

  updateHud(true);
  save.coins += G.runCoins;
  const isNewRecord = G.totalScore > save.bestScore;
  if (isNewRecord) save.bestScore = G.totalScore;
  if (G.distance > save.bestDist) save.bestDist = Math.floor(G.distance);
  persistSave(save);

  const rank = getRankInfo(save.stars).current;
  document.getElementById('overDist').textContent = `${Math.floor(G.distance)} m`;
  document.getElementById('overCoins').textContent = `+${G.runCoins}`;
  document.getElementById('overFlips').textContent = `${G.stats.flips} 次 (x${G.maxCombo})`;
  document.getElementById('overScore').textContent = G.totalScore.toLocaleString();
  document.getElementById('overBest').textContent = save.bestScore.toLocaleString();
  document.getElementById('overRankLine').textContent = `当前军衔：Lv.${rank.level} ${rank.title}（×${rank.mult} 倍率）· 总金币 ${save.coins.toLocaleString()}`;
  document.getElementById('newRecordBadge').classList.toggle('show', isNewRecord);
  document.getElementById('overMissions').innerHTML = save.activeMissions.map(m => `
    <div class="${m.done ? 'done' : ''}">${m.done ? '★' : '⬜'} ${m.text} (${Math.floor(m.progress)}/${m.target})</div>
  `).join('');

  hudEl.classList.remove('visible');
  crashPrompt.classList.remove('show');
  setTimeout(() => { if (G.mode === 'gameover') overOverlay.classList.add('visible'); }, 460);
}

// ---- INPUT ----
function pressDown() {
  if (G.mode === 'gameover' && performance.now() > G.overLockedUntil) { startRun(); return; }
  if (G.mode !== 'playing') return;
  audio.unlock();
  if (!G.holding) {
    G.holding = true;
    G.justPressed = true;
  }
}
function pressUp() {
  if (G.holding) {
    G.holding = false;
    G.justReleased = true;
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    e.preventDefault();
    if (e.repeat) return;
    const modalOpen = [shopModal, mapModal, rankModal].some(m => m.classList.contains('visible'));
    if (G.mode === 'title' && !modalOpen && G.assetsReady) { startRun(); return; }
    if (G.mode === 'paused') { togglePause(false); return; }
    pressDown();
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if ([shopModal, mapModal, rankModal].some(m => m.classList.contains('visible'))) openModal(null);
    else if (G.mode === 'playing' || G.mode === 'paused') togglePause();
  } else if (e.code === 'KeyM') {
    document.getElementById('btnMute').textContent = audio.toggleMute() ? '🔇' : '🔊';
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') pressUp();
});
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  pressDown();
});
window.addEventListener('pointerup', pressUp);
window.addEventListener('pointercancel', pressUp);
window.addEventListener('contextmenu', (e) => e.preventDefault());

btnStart.addEventListener('click', startRun);
document.getElementById('btnFsTitle').addEventListener('click', (e) => { e.stopPropagation(); tryLandscapeFullscreen(true); });
document.getElementById('btnFsHud').addEventListener('click', (e) => { e.stopPropagation(); tryLandscapeFullscreen(true); });
document.getElementById('btnOpenShop').addEventListener('click', () => { renderShop(); openModal(shopModal); });
document.getElementById('btnOpenMap').addEventListener('click', () => { renderMaps(); openModal(mapModal); });
document.getElementById('btnOpenRank').addEventListener('click', () => { renderRanks(); openModal(rankModal); });
document.querySelectorAll('.close-modal').forEach(b => b.addEventListener('click', () => openModal(null)));
document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => { shopTab = b.dataset.tab; renderShop(); }));
document.getElementById('btnMute').addEventListener('click', (e) => { e.stopPropagation(); e.currentTarget.textContent = audio.toggleMute() ? '🔇' : '🔊'; });
document.getElementById('btnPause').addEventListener('click', (e) => { e.stopPropagation(); togglePause(true); });
document.getElementById('btnResume').addEventListener('click', () => togglePause(false));
document.getElementById('btnPauseHome').addEventListener('click', returnToTitle);
document.getElementById('btnRestart').addEventListener('click', startRun);
document.getElementById('btnOverShop').addEventListener('click', () => { returnToTitle(); renderShop(); openModal(shopModal); });
document.getElementById('btnOverHome').addEventListener('click', returnToTitle);

// Responsive Resize + Automatic Mobile Landscape Stage Rotation
function handleResize() {
  const vv = window.visualViewport;
  const rawW = Math.round(vv ? vv.width : window.innerWidth);
  const rawH = Math.round(vv ? vv.height : window.innerHeight);

  // Auto-rotate 90° into true widescreen landscape when mobile/narrow browser is stuck in portrait
  forceLandscape = rawH > rawW && (rawW <= 600 || (isMobileTouch() && rawW <= 900));
  viewW = forceLandscape ? rawH : rawW;
  viewH = forceLandscape ? rawW : rawH;
  viewScale = clamp(Math.min(viewW / 1180, viewH / 640), 0.52, 1.0);

  stageEl.style.width = `${viewW}px`;
  stageEl.style.height = `${viewH}px`;
  stageEl.classList.toggle('force-landscape', forceLandscape);
  stageEl.classList.toggle('flip-ccw', forceLandscape && landscapeFlipCcw);
  stageEl.classList.toggle('compact-h', viewH <= 500);
  const fsIcon = (forceLandscape && !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) ? '🔄' : '⛶';
  document.getElementById('btnFsTitle').textContent = fsIcon;
  document.getElementById('btnFsHud').textContent = fsIcon;

  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
}
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => {
  handleResize();
  setTimeout(handleResize, 120);
  setTimeout(handleResize, 360);
});
document.addEventListener('fullscreenchange', () => {
  handleResize();
  setTimeout(handleResize, 120);
});
window.visualViewport?.addEventListener('resize', handleResize);
handleResize();

// ---- PRELOAD ALL 32 SPRITES & START LOOP ----
resetWorld(false);
refreshTitleMeta();

btnStart.disabled = true;
btnStart.textContent = '加载素材中 (0/38)...';
preloadAllSprites(
  (ratio, done, total) => {
    btnStart.textContent = `加载素材中 (${done}/${total})...`;
  },
  () => {
    G.assetsReady = true;
    btnStart.disabled = false;
    btnStart.textContent = '开始滑雪！';
  }
);

let lastTs = 0;
function loop(ts) {
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  updateSimulation(dt);
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
