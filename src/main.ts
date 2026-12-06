import { Application, Container, Sprite, Texture, Graphics, Particle, ParticleContainer } from 'pixi.js';
import './style.css';
import { makeCpuStressRenderer } from './cpu-stress';

type TowerKind = 'pulse' | 'mortar' | 'cryo';
type EnemyKind = 'scout' | 'runner' | 'brute' | 'warden';
type Point = { x: number; y: number };
type Tower = { id: number; kind: TowerKind; x: number; y: number; level: number; cooldown: number; sprite: Sprite; sold: boolean };
type Enemy = { kind: EnemyKind; x: number; y: number; hp: number; maxHp: number; speed: number; progress: number; segment: number; slowTimer: number; slowFactor: number; radius: number; sprite: Sprite; healthSprite: Sprite; stressParticle: Particle | null; active: boolean; bounty: number; id: number };
type Projectile = { x: number; y: number; vx: number; vy: number; speed: number; damage: number; target: Enemy | null; towerKind: TowerKind; splash: number; slow: number; slowDuration: number; life: number; sprite: Sprite; active: boolean };
type BenchResult = { avg: number; fps: number; pct45: number; pct33: number; p50: number; p95: number; p99: number; max: number; frames: number; samples: BenchFrame[] };
type BenchFrame = { rafMs: number; simMs: number; renderMs: number; movementMs: number; gridMs: number; targetingMs: number; projectileMs: number; maintenanceMs: number; cullingMs: number; steps: number; droppedMs: number; visible: boolean; focused: boolean };

const WORLD_W = 1200;
const WORLD_H = 760;
const MAX_TOWERS = 100;
const FIXED_MS = 1000 / 60;
const STEP_EPSILON_MS = 1e-7;
const PATH: Point[] = [
  { x: -30, y: 315 }, { x: 150, y: 315 }, { x: 150, y: 155 }, { x: 355, y: 155 },
  { x: 355, y: 535 }, { x: 590, y: 535 }, { x: 590, y: 245 }, { x: 835, y: 245 },
  { x: 835, y: 610 }, { x: 1060, y: 610 }, { x: 1060, y: 390 }, { x: 1230, y: 390 },
];
const TOWERS: Record<TowerKind, { name: string; cost: number; range: number; rate: number; damage: number; splash: number; slow: number; slowDuration: number; color: number; upgrade: number }> = {
  pulse: { name: 'Pulse Array', cost: 120, range: 174, rate: 0.42, damage: 18, splash: 0, slow: 0, slowDuration: 0, color: 0x7fe6bc, upgrade: 150 },
  mortar: { name: 'Siege Mortar', cost: 180, range: 218, rate: 1.38, damage: 68, splash: 62, slow: 0, slowDuration: 0, color: 0xf3c36f, upgrade: 210 },
  cryo: { name: 'Frost Beacon', cost: 150, range: 194, rate: 0.92, damage: 12, splash: 0, slow: 0.52, slowDuration: 1.7, color: 0x83cbf4, upgrade: 180 },
};
const ENEMY: Record<EnemyKind, { hp: number; speed: number; radius: number; bounty: number; color: string; label: string }> = {
  scout: { hp: 64, speed: 55, radius: 10, bounty: 9, color: '#d9e8c1', label: 'Scout' },
  runner: { hp: 44, speed: 91, radius: 8, bounty: 11, color: '#ef8c79', label: 'Runner' },
  brute: { hp: 260, speed: 34, radius: 14, bounty: 25, color: '#c5a4f5', label: 'Brute' },
  warden: { hp: 160, speed: 43, radius: 12, bounty: 22, color: '#82c8ee', label: 'Warden' },
};
const STRESS_COLOR: Record<EnemyKind, number> = { scout: 0xd9e8c1, runner: 0xef8c79, brute: 0xb997ed, warden: 0x82c8ee };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const perfVariant = new URLSearchParams(window.location.search).get('tdPerf') ?? 'all';
const cpuRequested = perfVariant === 'cpu';
const allRuntimeChanges = perfVariant === 'all' || cpuRequested;
const optimizeCullCadence = perfVariant === 'cull' || allRuntimeChanges;
const optimizeRouteAngles = perfVariant === 'angles' || allRuntimeChanges;
const optimizePathAllocations = perfVariant === 'scratch' || allRuntimeChanges;
const canvasHost = $('game-canvas');
const app = new Application();
let cpuRenderer: ReturnType<typeof makeCpuStressRenderer> = null;
let cpuWasVisible = false;
const cpuStressActive = () => cpuRenderer !== null && stressMode && useBatchedStress;
const world = new Container();
const enemyLayer = new Container();
const stressEnemyLayer = new ParticleContainer({ texture: Texture.WHITE, dynamicProperties: { position: true, rotation: true, color: true } });
const projectileLayer = new Container();
const towerLayer = new Container();
const effectLayer = new Container();
const rangeLayer = new Graphics();
const enemies: Enemy[] = [];
const enemyPool: Enemy[] = [];
const enemySpritePool: Sprite[] = [];
const healthSpritePool: Sprite[] = [];
const projectiles: Projectile[] = [];
const projectilePool: Projectile[] = [];
const projectileSpritePool: Sprite[] = [];
const towers: Tower[] = [];
const activeTowers = new Set<number>();
const gridHeads = new Int32Array(48 * 30);
const enemyNext = new Int32Array(12000);
const GRID_SIZE = 32;
const GRID_W = 48;
let towerId = 0;
let enemyId = 0;
let selectedKind: TowerKind = 'pulse';
let selectedTower: Tower | null = null;
let gold = 420;
let health = 20;
let score = 0;
let wave = 0;
let speed = 1;
let paused = false;
let campaignStarted = false;
let campaignEnded = false;
let gameOver = false;
let waveSpawning = false;
let spawnTimer = 0;
let spawnedThisWave = 0;
let waveTarget = 0;
let elapsed = 0;
let seed = 170617;
let placementMode = true;
let stressMode = false;
let stressMultiplier = 1;
let benchStep = 0;
let benchPhase: 'idle' | 'warmup' | 'measure' | 'done' = 'idle';
let benchCountdown = 0;
let benchDeadline = 0;
let benchSampleCount = 0;
let benchAt45 = 0;
let benchOver33 = 0;
const MAX_BENCH_SAMPLES = 10000;
const BENCH_MEASUREMENT_MS = 15000;
let benchSamples: BenchFrame[] = [];
let benchSampleOverflow = 0;
const benchResults: Array<BenchResult | null> = [null, null, null, null];
let useSpatialGrid = true;
let usePool = true;
let useCull = true;
let useBatchedStress = false;
let accumulator = 0;
let frameClock = 0;
let totalFrames = 0;
let over33 = 0;
let atLeast45 = 0;
let recentFrameTimes = new Float32Array(600);
let frameIndex = 0;
let sampleCount = 0;
let simMs = 0;
let renderMs = 0;
let renderMark = 0;
let frameMovementMs = 0;
let frameGridMs = 0;
let frameTargetingMs = 0;
let frameProjectileMs = 0;
let frameMaintenanceMs = 0;
let frameCullingMs = 0;
let frameSimSteps = 0;
let frameDroppedMs = 0;
let lastHud = 0;
let effectTimer = 0;
let currentFx: { x: number; y: number; life: number; sprite: Sprite; kind: string }[] = [];
const fxPool: { sprite: Sprite; kind: string }[] = [];
let pointerWorld: Point = { x: 0, y: 0 };
let viewportScale = 1;
let viewOffsetX = 0;
let viewOffsetY = 0;
let toastTimer = 0;
let soundOn = false;
let audioContext: AudioContext | null = null;

function makeTexture(draw: (ctx: CanvasRenderingContext2D) => void, size = 64): Texture {
  const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d')!; draw(ctx); return Texture.from(canvas);
}
const enemyTextures: Record<EnemyKind, Texture> = {
  scout: makeTexture(ctx => { ctx.translate(32, 32); ctx.fillStyle = '#d9e8c1'; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(16, -2); ctx.lineTo(12, 13); ctx.lineTo(0, 18); ctx.lineTo(-12, 13); ctx.lineTo(-16, -2); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#31453d'; ctx.fillRect(-7, -3, 14, 6); ctx.fillStyle = '#baf588'; ctx.fillRect(-4, -2, 8, 4); }),
  runner: makeTexture(ctx => { ctx.translate(32, 32); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#ef8c79'; ctx.fillRect(-12, -12, 24, 24); ctx.fillStyle = '#4c3433'; ctx.fillRect(-6, -5, 12, 10); ctx.fillStyle = '#ffd4a7'; ctx.fillRect(-3, -2, 6, 4); }),
  brute: makeTexture(ctx => { ctx.translate(32, 32); ctx.fillStyle = '#9871d1'; ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#d2b7ff'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#534376'; ctx.fillRect(-6, -4, 12, 8); }),
  warden: makeTexture(ctx => { ctx.translate(32, 32); ctx.fillStyle = '#63a8d1'; ctx.beginPath(); ctx.moveTo(0, -21); ctx.lineTo(18, -10); ctx.lineTo(14, 13); ctx.lineTo(0, 21); ctx.lineTo(-14, 13); ctx.lineTo(-18, -10); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#c3edff'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#24415b'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); }),
};
const towerTextures: Record<TowerKind, Texture> = {
  pulse: makeTexture(ctx => { ctx.translate(32, 32); ctx.fillStyle = '#142b29'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#54b797'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 21, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = '#71dcb6'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#daf78f'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#a0ebc9'; ctx.fillRect(-3, -30, 6, 11); ctx.fillRect(-3, 19, 6, 11); ctx.fillRect(-30, -3, 11, 6); ctx.fillRect(19, -3, 11, 6); }),
  mortar: makeTexture(ctx => { ctx.translate(32, 32); ctx.fillStyle = '#30291d'; ctx.beginPath(); ctx.arc(0, 0, 25, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#c49b53'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#e2b65f'; ctx.beginPath(); ctx.moveTo(-4, 7); ctx.lineTo(-2, -15); ctx.lineTo(7, -20); ctx.lineTo(11, -15); ctx.lineTo(5, 8); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#6a5530'; ctx.beginPath(); ctx.arc(0, 7, 11, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#eed18d'; ctx.beginPath(); ctx.arc(0, 7, 5, 0, Math.PI * 2); ctx.fill(); }),
  cryo: makeTexture(ctx => { ctx.translate(32, 32); ctx.fillStyle = '#192b3d'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#6caed4'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#80cafa'; for (let i = 0; i < 6; i++) { ctx.rotate(Math.PI / 3); ctx.fillRect(-2, -20, 4, 15); ctx.beginPath(); ctx.arc(0, -19, 4, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = '#d3f3ff'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); }),
};
const bulletTexture: Record<TowerKind, Texture> = {
  pulse: makeTexture(ctx => { ctx.fillStyle = '#baf78a'; ctx.shadowColor = '#8cf8ce'; ctx.shadowBlur = 18; ctx.beginPath(); ctx.arc(32, 32, 8, 0, Math.PI * 2); ctx.fill(); }),
  mortar: makeTexture(ctx => { ctx.fillStyle = '#ffd281'; ctx.shadowColor = '#ffd281'; ctx.shadowBlur = 18; ctx.beginPath(); ctx.arc(32, 32, 11, 0, Math.PI * 2); ctx.fill(); }),
  cryo: makeTexture(ctx => { ctx.fillStyle = '#b8eaff'; ctx.shadowColor = '#83d6ff'; ctx.shadowBlur = 17; ctx.beginPath(); ctx.moveTo(32, 15); ctx.lineTo(45, 32); ctx.lineTo(32, 49); ctx.lineTo(19, 32); ctx.closePath(); ctx.fill(); }),
};
const ringTexture = makeTexture(ctx => { ctx.strokeStyle = '#94edc5'; ctx.lineWidth = 2; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.arc(32, 32, 27, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = '#c6ed8e'; ctx.beginPath(); ctx.arc(32, 32, 4, 0, Math.PI * 2); ctx.fill(); });
const fxTexture = makeTexture(ctx => { const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 29); g.addColorStop(0, 'rgba(255,244,176,.95)'); g.addColorStop(.35, 'rgba(255,166,97,.65)'); g.addColorStop(1, 'rgba(255,112,87,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); });

function addMapBackground() {
  const c = document.createElement('canvas'); c.width = WORLD_W; c.height = WORLD_H;
  const ctx = c.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H); bg.addColorStop(0, '#101e28'); bg.addColorStop(.54, '#15232b'); bg.addColorStop(1, '#13211f'); ctx.fillStyle = bg; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  for (let y = 32; y < WORLD_H; y += 32) for (let x = 32; x < WORLD_W; x += 32) { ctx.fillStyle = (Math.floor(x / 32 + y / 32) % 2) ? '#ffffff04' : '#00000006'; ctx.fillRect(x, y, 30, 30); }
  let s = 170617; const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 210; i++) { const x = rand() * WORLD_W, y = rand() * WORLD_H, r = 1 + rand() * 2.2; ctx.fillStyle = rand() > .5 ? '#a8c6b013' : '#7facc20e'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  // Route underlay and center markings.
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); PATH.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.strokeStyle = '#263239'; ctx.lineWidth = 72; ctx.stroke();
  ctx.beginPath(); PATH.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.strokeStyle = '#455047'; ctx.lineWidth = 56; ctx.stroke();
  ctx.beginPath(); PATH.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.strokeStyle = '#78806c'; ctx.globalAlpha = .2; ctx.lineWidth = 2; ctx.setLineDash([8, 12]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  // Landing strip, landmarks, and perimeter glyphs.
  ctx.fillStyle = '#1d2c31'; ctx.strokeStyle = '#678c78'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(1003, 390, 42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#91deb8'; ctx.globalAlpha = .5; ctx.beginPath(); ctx.arc(1003, 390, 32, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = '#b8e8c6'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center'; ctx.fillText('OUTPOST', 1003, 385); ctx.fillText('17', 1003, 400);
  for (const [x, y, label] of [[255, 90, 'SECTOR A'], [705, 656, 'DRY CREEK'], [1090, 170, 'RIDGE 04']] as [number, number, string][]) { ctx.strokeStyle = '#6c9485'; ctx.globalAlpha = .4; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 18, y); ctx.lineTo(x + 18, y); ctx.moveTo(x, y - 18); ctx.lineTo(x, y + 18); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = '#799286'; ctx.font = '8px monospace'; ctx.fillText(label, x, y + 27); }
  const bgSprite = new Sprite(Texture.from(c)); bgSprite.width = WORLD_W; bgSprite.height = WORLD_H; world.addChild(bgSprite);
  // Route edge shimmer, cached as a single overlay.
  const edge = document.createElement('canvas'); edge.width = WORLD_W; edge.height = WORLD_H; const e = edge.getContext('2d')!; e.beginPath(); PATH.forEach((p, i) => i ? e.lineTo(p.x, p.y) : e.moveTo(p.x, p.y)); e.strokeStyle = '#decf9d'; e.globalAlpha = .22; e.lineWidth = 2; e.setLineDash([2, 9]); e.stroke(); e.setLineDash([]); const edgeSprite = new Sprite(Texture.from(edge)); edgeSprite.alpha = .65; world.addChild(edgeSprite);
  if (cpuRequested) cpuRenderer = makeCpuStressRenderer(c);
}

function pathMetrics() {
  const cumulative: number[] = [0]; let total = 0;
  for (let i = 1; i < PATH.length; i++) { total += Math.hypot(PATH[i].x - PATH[i - 1].x, PATH[i].y - PATH[i - 1].y); cumulative.push(total); }
  return { cumulative, total };
}
const PATH_METRICS = pathMetrics();
const PATH_SEGMENT_ANGLES = new Float32Array(PATH.length);
for (let i = 1; i < PATH.length; i++) PATH_SEGMENT_ANGLES[i] = Math.atan2(PATH[i].y - PATH[i - 1].y, PATH[i].x - PATH[i - 1].x);
const pointAtResult = { point: { x: 0, y: 0 }, segment: 1 };
function pointAt(distance: number, fromSegment = 1): { point: Point; segment: number } {
  let seg = Math.max(1, Math.min(fromSegment, PATH.length - 1));
  while (seg < PATH.length - 1 && distance >= PATH_METRICS.cumulative[seg]) seg++;
  while (seg > 1 && distance < PATH_METRICS.cumulative[seg - 1]) seg--;
  const a = PATH[seg - 1], b = PATH[seg], span = PATH_METRICS.cumulative[seg] - PATH_METRICS.cumulative[seg - 1];
  const t = Math.max(0, Math.min(1, (distance - PATH_METRICS.cumulative[seg - 1]) / span));
  const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
  if (!optimizePathAllocations) return { point: { x, y }, segment: seg };
  // Callers consume this private scratch result immediately, avoiding two short-lived objects per movement step.
  pointAtResult.point.x = x; pointAtResult.point.y = y; pointAtResult.segment = seg;
  return pointAtResult;
}
function createEnemySprite(kind: EnemyKind): Sprite { const s = new Sprite(enemyTextures[kind]); s.anchor.set(.5); s.width = s.height = ENEMY[kind].radius * 2.1; s.eventMode = 'none'; return s; }
function createHealthSprite(): Sprite { const s = new Sprite(Texture.WHITE); s.anchor.set(.5); s.tint = 0x91e3aa; s.width = 24; s.height = 3; s.eventMode = 'none'; return s; }
type FrameBudget = { steps: number; accumulatorMs: number; droppedMs: number };
function frameBudget(observedDeltaMs: number, accumulatedMs: number, timeScale: number): FrameBudget {
  const observed = Math.max(0, Number.isFinite(observedDeltaMs) ? observedDeltaMs : 0);
  const accepted = Math.min(100, observed);
  let accumulatorMs = Math.max(0, accumulatedMs) + accepted * Math.max(0, timeScale);
  let steps = 0;
  while (accumulatorMs + STEP_EPSILON_MS >= FIXED_MS && steps < 6) { accumulatorMs = Math.max(0, accumulatorMs - FIXED_MS); steps++; }
  let droppedMs = (observed - accepted) * Math.max(0, timeScale);
  if (steps === 6 && accumulatorMs > FIXED_MS) {
    droppedMs += accumulatorMs - FIXED_MS;
    accumulatorMs = FIXED_MS;
  }
  return { steps, accumulatorMs, droppedMs };
}
function spawnEnemy(kind: EnemyKind, progress = 0): Enemy {
  const config = ENEMY[kind];
  let e: Enemy;
  if (usePool && enemyPool.length) {
    e = enemyPool.pop()!; e.kind = kind; e.maxHp = config.hp * (1 + Math.max(0, wave - 1) * .105); e.hp = e.maxHp; e.speed = config.speed * (1 + Math.max(0, wave - 1) * .012); e.progress = progress; e.segment = 1; e.slowTimer = 0; e.slowFactor = 1; e.radius = config.radius; e.active = true; e.bounty = config.bounty + Math.floor(wave / 5); e.sprite.texture = enemyTextures[kind]; e.sprite.width = e.sprite.height = config.radius * 2.1; e.sprite.visible = !stressMode || !useBatchedStress; e.healthSprite.visible = !stressMode || !useBatchedStress; e.stressParticle = null;
  } else {
    const sprite = enemySpritePool.pop() ?? createEnemySprite(kind), healthSprite = healthSpritePool.pop() ?? createHealthSprite(); sprite.texture = enemyTextures[kind]; sprite.visible = !stressMode || !useBatchedStress; healthSprite.visible = !stressMode || !useBatchedStress; e = { kind, x: 0, y: 0, hp: config.hp, maxHp: config.hp, speed: config.speed, progress, segment: 1, slowTimer: 0, slowFactor: 1, radius: config.radius, sprite, healthSprite, stressParticle: null, active: true, bounty: config.bounty, id: ++enemyId }; if (!stressMode || !useBatchedStress) { enemyLayer.addChild(sprite); enemyLayer.addChild(healthSprite); }
  }
  const spriteMode = !stressMode || !useBatchedStress;
  if (spriteMode) { e.sprite.visible = true; e.healthSprite.visible = true; if (!useCull) { e.sprite.renderable = true; e.healthSprite.renderable = true; } if (e.sprite.parent !== enemyLayer) enemyLayer.addChild(e.sprite); if (e.healthSprite.parent !== enemyLayer) enemyLayer.addChild(e.healthSprite); }
  const p = pointAt(progress); e.x = p.point.x; e.y = p.point.y; e.segment = p.segment;
  if (stressMode && useBatchedStress && !e.stressParticle) { e.stressParticle = new Particle({ texture: Texture.WHITE, x: e.x, y: e.y, scaleX: config.radius * 1.35, scaleY: config.radius * 1.35, anchorX: .5, anchorY: .5, tint: STRESS_COLOR[kind] }); stressEnemyLayer.addParticle(e.stressParticle); }
  enemies.push(e); return e;
}
function removeEnemy(enemy: Enemy, leaked = false) {
  if (!enemy.active) return; enemy.active = false;
  if (leaked) { if (!stressMode) { health = Math.max(0, health - (enemy.kind === 'brute' ? 2 : 1)); updateHealth(); if (health <= 0) finishGame(false); } }
  else { score += Math.round(enemy.bounty * 10); gold += enemy.bounty; updateEconomy(); }
  enemy.sprite.visible = false; enemy.healthSprite.visible = false; if (enemy.stressParticle) enemy.stressParticle.scaleX = enemy.stressParticle.scaleY = 0;
}
function createProjectileSprite(kind: TowerKind): Sprite { const s = new Sprite(bulletTexture[kind]); s.anchor.set(.5); s.width = s.height = kind === 'mortar' ? 22 : 15; s.eventMode = 'none'; return s; }
function fire(tower: Tower, target: Enemy) {
  if (stressMode && projectiles.length >= Math.round(1000 * stressMultiplier)) return;
  const cfg = TOWERS[tower.kind], dx = target.x - tower.x, dy = target.y - tower.y, length = Math.max(1, Math.hypot(dx, dy));
  let p: Projectile;
  if (usePool && projectilePool.length) { p = projectilePool.pop()!; p.x = tower.x; p.y = tower.y; p.vx = dx / length; p.vy = dy / length; p.speed = tower.kind === 'mortar' ? 300 : 440; p.damage = cfg.damage * (1 + (tower.level - 1) * .42); p.target = target; p.towerKind = tower.kind; p.splash = cfg.splash * (1 + (tower.level - 1) * .16); p.slow = cfg.slow; p.slowDuration = cfg.slowDuration; p.life = 2; p.active = true; p.sprite.texture = bulletTexture[tower.kind]; p.sprite.visible = true; }
  else { const sprite = projectileSpritePool.pop() ?? createProjectileSprite(tower.kind); sprite.texture = bulletTexture[tower.kind]; sprite.visible = true; projectileLayer.addChild(sprite); p = { x: tower.x, y: tower.y, vx: dx / length, vy: dy / length, speed: tower.kind === 'mortar' ? 300 : 440, damage: cfg.damage * (1 + (tower.level - 1) * .42), target, towerKind: tower.kind, splash: cfg.splash * (1 + (tower.level - 1) * .16), slow: cfg.slow, slowDuration: cfg.slowDuration, life: 2, sprite, active: true }; }
  projectiles.push(p);
}
function retireProjectile(p: Projectile) { if (!p.active) return; p.active = false; p.sprite.visible = false; p.target = null; }
function compactProjectiles() {
  let write = 0;
  for (let read = 0; read < projectiles.length; read++) {
    const projectile = projectiles[read];
    if (projectile.active) projectiles[write++] = projectile;
    else if (usePool) projectilePool.push(projectile);
    else projectileSpritePool.push(projectile.sprite);
  }
  projectiles.length = write;
}

function buildGrid() {
  gridHeads.fill(-1);
  for (let i = 0; i < enemies.length; i++) { const e = enemies[i]; if (!e.active) continue; const x = Math.max(0, Math.min(GRID_W - 1, Math.floor(e.x / GRID_SIZE))), y = Math.max(0, Math.min(29, Math.floor(e.y / GRID_SIZE))), bucket = y * GRID_W + x; enemyNext[i] = gridHeads[bucket]; gridHeads[bucket] = i; }
}
function findTarget(tower: Tower): Enemy | null {
  const cfg = TOWERS[tower.kind], range2 = Math.pow(cfg.range * (1 + (tower.level - 1) * .08), 2); let best: Enemy | null = null, bestProgress = -1;
  if (!useSpatialGrid) {
    for (let i = 0; i < enemies.length; i++) { const e = enemies[i]; if (!e.active) continue; const dx = e.x - tower.x, dy = e.y - tower.y; if (dx * dx + dy * dy <= range2 && e.progress > bestProgress) { best = e; bestProgress = e.progress; } }
    return best;
  }
  const r = Math.ceil(Math.sqrt(range2) / GRID_SIZE), cx = Math.floor(tower.x / GRID_SIZE), cy = Math.floor(tower.y / GRID_SIZE);
  for (let y = Math.max(0, cy - r); y <= Math.min(29, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(GRID_W - 1, cx + r); x++) {
    let idx = gridHeads[y * GRID_W + x]; while (idx !== -1) { const e = enemies[idx]; if (e && e.active) { const dx = e.x - tower.x, dy = e.y - tower.y; if (dx * dx + dy * dy <= range2 && e.progress > bestProgress) { best = e; bestProgress = e.progress; } } idx = enemyNext[idx]; }
  }
  return best;
}
function applyDamage(enemy: Enemy, damage: number, slow = 0, slowDuration = 0) {
  if (!enemy.active) return; enemy.hp -= damage; if (slow && enemy.slowTimer <= 0) { enemy.slowTimer = slowDuration; enemy.slowFactor = slow; }
  if (enemy.hp <= 0) removeEnemy(enemy);
}
function blast(x: number, y: number, radius: number, damage: number) {
  const r2 = radius * radius;
  if (useSpatialGrid) {
    const cx = Math.floor(x / GRID_SIZE), cy = Math.floor(y / GRID_SIZE), cells = Math.ceil(radius / GRID_SIZE);
    for (let gy = Math.max(0, cy - cells); gy <= Math.min(29, cy + cells); gy++) for (let gx = Math.max(0, cx - cells); gx <= Math.min(GRID_W - 1, cx + cells); gx++) { let idx = gridHeads[gy * GRID_W + gx]; while (idx !== -1) { const e = enemies[idx]; if (e?.active) { const dx = e.x - x, dy = e.y - y; if (dx * dx + dy * dy <= r2) applyDamage(e, damage); } idx = enemyNext[idx]; } }
  } else { for (const e of enemies) { const dx = e.x - x, dy = e.y - y; if (e.active && dx * dx + dy * dy <= r2) applyDamage(e, damage); } }
}

function buildWave(n: number): EnemyKind[] {
  const count = Math.min(18 + n * 3, 185); const list: EnemyKind[] = [];
  for (let i = 0; i < count; i++) {
    const roll = (i * 17 + n * 23 + Math.floor(n / 3)) % 100;
    if (n >= 12 && roll < Math.min(10 + n * .55, 34)) list.push('warden');
    else if (n >= 8 && roll < Math.min(25 + n * .65, 50)) list.push('brute');
    else if (n >= 3 && roll < Math.min(39 + n * .75, 65)) list.push('runner');
    else list.push('scout');
  }
  return list;
}
let waveQueue: EnemyKind[] = [];
function beginWave() {
  if (stressMode || campaignEnded || paused || waveSpawning || enemies.length) return;
  if (wave >= 50) { finishGame(true); return; }
  wave++; waveQueue = buildWave(wave); waveTarget = waveQueue.length; spawnedThisWave = 0; spawnTimer = .25; waveSpawning = true; campaignStarted = true;
  $('wave-value').textContent = String(wave); $('wave-state').textContent = `WAVE ${String(wave).padStart(2, '0')} INBOUND`; $('wave-button-label').textContent = 'Wave in progress'; $('wave-button').setAttribute('disabled', 'true'); $('mission-text').textContent = `Wave ${wave} · ${waveQueue.length} hostiles inbound.`;
  toast(`WAVE ${String(wave).padStart(2, '0')} · HOSTILES DETECTED`); playTone(440, .07, 'triangle');
}
function updateWave(dt: number) {
  if (!waveSpawning || stressMode) return;
  spawnTimer -= dt;
  while (spawnTimer <= 0 && spawnedThisWave < waveQueue.length) { spawnEnemy(waveQueue[spawnedThisWave]); spawnedThisWave++; spawnTimer += Math.max(.16, .52 - wave * .005); }
  if (spawnedThisWave >= waveQueue.length && enemies.length === 0) {
    waveSpawning = false; gold += 45 + wave * 4; score += 100 + wave * 20; updateEconomy();
    if (wave >= 50) { finishGame(true); return; }
    $('wave-state').textContent = 'SECTOR CLEAR'; $('wave-button-label').textContent = `Begin wave ${wave + 1}`; $('wave-button').removeAttribute('disabled'); $('mission-text').textContent = `Sector clear. Reinforcement supply +${45 + wave * 4} credits.`; toast(`WAVE ${wave} CLEAR · SUPPLIES RECEIVED`);
  }
}

function updateEnemies(dt: number) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i]; if (!e.active) continue;
    if (e.slowTimer > 0) { e.slowTimer -= dt; if (e.slowTimer <= 0) e.slowFactor = 1; }
    e.progress += e.speed * e.slowFactor * dt;
    if (e.progress >= PATH_METRICS.total) {
      if (stressMode) { e.progress = 0; e.segment = 1; const start = pointAt(0); e.x = start.point.x; e.y = start.point.y; if (e.stressParticle) { e.stressParticle.x = e.x; e.stressParticle.y = e.y; } }
      else removeEnemy(e, true);
      continue;
    }
    const loc = pointAt(e.progress, e.segment); e.x = loc.point.x; e.y = loc.point.y; e.segment = loc.segment;
    const angle = optimizeRouteAngles ? PATH_SEGMENT_ANGLES[e.segment] : Math.atan2(PATH[e.segment].y - PATH[e.segment - 1].y, PATH[e.segment].x - PATH[e.segment - 1].x);
    if (e.stressParticle) { e.stressParticle.x = e.x; e.stressParticle.y = e.y; e.stressParticle.rotation = angle; }
    else { e.sprite.position.set(e.x, e.y); e.sprite.rotation = angle; if (!useCull || e.hp < e.maxHp) { e.healthSprite.position.set(e.x, e.y - e.radius - 7); e.healthSprite.width = 23 * Math.max(0, e.hp / e.maxHp); e.healthSprite.tint = e.hp / e.maxHp > .55 ? 0x91e3aa : e.hp / e.maxHp > .25 ? 0xf1ca72 : 0xec8275; } if (e.slowTimer > 0) e.sprite.alpha = .64 + Math.sin(elapsed * 12) * .12; else e.sprite.alpha = 1; }
  }
}
function updateTowers(dt: number) {
  for (const tower of towers) {
    if (tower.sold) continue; tower.cooldown -= dt; if (tower.cooldown > 0) continue;
    const target = findTarget(tower); if (!target) continue; fire(tower, target); tower.cooldown = TOWERS[tower.kind].rate * Math.pow(.91, tower.level - 1);
    const angle = Math.atan2(target.y - tower.y, target.x - tower.x); tower.sprite.rotation = angle * .12;
  }
}
function updateProjectiles(dt: number) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i]; if (!p.active) continue; p.life -= dt;
    if (p.target?.active) { const dx = p.target.x - p.x, dy = p.target.y - p.y, dist = Math.hypot(dx, dy), step = p.speed * dt; if (dist <= step + p.target.radius + 3) { const hitX = p.target.x, hitY = p.target.y; if (p.splash > 0) { blast(hitX, hitY, p.splash, p.damage); spawnFx(hitX, hitY, 'burst'); } else { applyDamage(p.target, p.damage, p.slow, p.slowDuration); if (p.slow) spawnFx(hitX, hitY, 'frost'); } retireProjectile(p); continue; } p.vx = dx / Math.max(1, dist); p.vy = dy / Math.max(1, dist); }
    p.x += p.vx * p.speed * dt; p.y += p.vy * p.speed * dt; p.sprite.position.set(p.x, p.y); p.sprite.rotation += dt * 6;
    if (p.life <= 0 || p.x < -30 || p.x > WORLD_W + 30 || p.y < -30 || p.y > WORLD_H + 30) retireProjectile(p);
  }
}
function spawnFx(x: number, y: number, kind: string) { const reusable = usePool ? fxPool.pop() : undefined; const sprite = reusable?.sprite ?? new Sprite(fxTexture); sprite.anchor.set(.5); sprite.position.set(x, y); sprite.width = sprite.height = 24; sprite.alpha = .8; sprite.visible = true; effectLayer.addChild(sprite); currentFx.push({ x, y, life: kind === 'frost' ? .28 : .36, sprite, kind }); }
function updateEffects(dt: number) { for (let i = currentFx.length - 1; i >= 0; i--) { const fx = currentFx[i]; fx.life -= dt; const scale = 1 + (1 - Math.max(0, fx.life) / .36) * 2.2; fx.sprite.width = fx.sprite.height = 22 * scale; fx.sprite.alpha = Math.max(0, fx.life / .36); if (fx.life <= 0) { effectLayer.removeChild(fx.sprite); if (usePool) { fx.sprite.visible = false; fxPool.push({ sprite: fx.sprite, kind: fx.kind }); } else fx.sprite.destroy(); currentFx.splice(i, 1); } } }
function updateStress(_dt: number) {
  if (!stressMode) return;
  // Keep the fixture at its requested live count while every unit still moves, takes damage, and renders normally.
  const targetEnemies = Math.round(5000 * stressMultiplier);
  while (enemies.length < targetEnemies) { const i = enemies.length; const enemy = spawnEnemy((i % 23 === 0 ? 'brute' : i % 17 === 0 ? 'warden' : i % 7 === 0 ? 'runner' : 'scout'), (i / Math.max(1, targetEnemies)) * PATH_METRICS.total); enemy.maxHp = enemy.hp = 100000; }
  const targetProjectiles = Math.round(1000 * stressMultiplier);
  while (projectiles.length < targetProjectiles && towers.length) { const i = projectiles.length, tower = towers[i % towers.length], target = enemies[(i * 7) % enemies.length]; if (tower && target) fire(tower, target); else break; }
  while (projectiles.length > targetProjectiles) retireProjectile(projectiles[projectiles.length - 1]);
}
function compactEnemies() {
  let write = 0;
  for (let read = 0; read < enemies.length; read++) {
    const enemy = enemies[read];
    if (enemy.active) { enemies[write++] = enemy; continue; }
    if (usePool) enemyPool.push(enemy);
    else { enemySpritePool.push(enemy.sprite); healthSpritePool.push(enemy.healthSprite); }
  }
  enemies.length = write;
}
function updateCull() {
  if (!useCull) { if (!optimizeCullCadence) { for (const e of enemies) { e.sprite.renderable = true; e.healthSprite.renderable = true; } for (const p of projectiles) p.sprite.renderable = true; } return; }
  const left = -viewOffsetX / viewportScale, top = -viewOffsetY / viewportScale, right = left + canvasHost.clientWidth / viewportScale, bottom = top + canvasHost.clientHeight / viewportScale, pad = 36;
  // The stress ParticleContainer does not render these per-enemy sprites, so visiting them here is wasted CPU work.
  if (!optimizeCullCadence || !useBatchedStress) for (const e of enemies) { const visible = e.x > left - pad && e.x < right + pad && e.y > top - pad && e.y < bottom + pad; e.sprite.renderable = visible; e.healthSprite.renderable = visible && e.hp < e.maxHp; }
  for (const p of projectiles) p.sprite.renderable = p.x > left - pad && p.x < right + pad && p.y > top - pad && p.y < bottom + pad;
}
function simStep(dt: number) {
  frameSimSteps++;
  let mark = performance.now();
  elapsed += dt; if (!stressMode) updateWave(dt);
  updateEnemies(dt); frameMovementMs += performance.now() - mark;
  mark = performance.now(); if (useSpatialGrid) buildGrid(); frameGridMs += performance.now() - mark;
  mark = performance.now(); updateTowers(dt); frameTargetingMs += performance.now() - mark;
  mark = performance.now(); updateProjectiles(dt); frameProjectileMs += performance.now() - mark;
  mark = performance.now(); compactProjectiles(); updateEffects(dt); compactEnemies(); updateStress(dt); frameMaintenanceMs += performance.now() - mark;
  if (!optimizeCullCadence) { mark = performance.now(); updateCull(); frameCullingMs += performance.now() - mark; }
}

function resetMetrics() { totalFrames = 0; over33 = 0; atLeast45 = 0; recentFrameTimes.fill(0); frameIndex = 0; sampleCount = 0; frameClock = 0; }
function recordFrame(ms: number) {
  recentFrameTimes[frameIndex] = ms; frameIndex = (frameIndex + 1) % recentFrameTimes.length; sampleCount = Math.min(recentFrameTimes.length, sampleCount + 1); totalFrames++;
  if (ms > 33) over33++; if (ms <= 1000 / 45) atLeast45++;
  if (stressMode && benchPhase === 'measure') {
    if (benchSamples.length < MAX_BENCH_SAMPLES) {
      benchSamples.push({ rafMs: ms, simMs, renderMs, movementMs: frameMovementMs, gridMs: frameGridMs, targetingMs: frameTargetingMs, projectileMs: frameProjectileMs, maintenanceMs: frameMaintenanceMs, cullingMs: frameCullingMs, steps: frameSimSteps, droppedMs: frameDroppedMs, visible: document.visibilityState === 'visible', focused: document.hasFocus() });
      benchSampleCount++;
      if (ms > 33) benchOver33++;
      if (ms <= 1000 / 45) benchAt45++;
    } else benchSampleOverflow++;
  }
}
function metrics() {
  let sum = 0, max = 0; for (let i = 0; i < sampleCount; i++) { const v = recentFrameTimes[i]; sum += v; if (v > max) max = v; }
  return { avg: sampleCount ? sum / sampleCount : 0, fps: sampleCount ? 1000 / (sum / sampleCount) : 0, max, pct45: totalFrames ? atLeast45 / totalFrames * 100 : 0, pct33: totalFrames ? over33 / totalFrames * 100 : 0 };
}
function finishBenchMeasurement() {
  const values = benchSamples.map(sample => sample.rafMs).sort((a, b) => a - b); const sum = values.reduce((a, b) => a + b, 0); const avg = values.length ? sum / values.length : 0;
  const percentile = (p: number) => values.length ? values[Math.max(0, Math.ceil(values.length * p) - 1)] : 0;
  const result: BenchResult = { avg, fps: avg ? 1000 / avg : 0, pct45: benchSampleCount ? benchAt45 / benchSampleCount * 100 : 0, pct33: benchSampleCount ? benchOver33 / benchSampleCount * 100 : 0, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), max: values.length ? values[values.length - 1] : 0, frames: benchSampleCount, samples: benchSamples.slice() };
  benchResults[benchStep] = result; benchPhase = 'done'; $<HTMLButtonElement>('next-optimization').disabled = benchStep >= 3;
}
// A small read-only hook lets the local Playwright runner save raw samples rather than scraping the HUD.
(window as unknown as { __towerDefenseBench?: () => unknown }).__towerDefenseBench = () => ({
  phase: benchPhase,
  step: benchStep,
  multiplier: stressMultiplier,
  counts: { enemies: enemies.length, towers: towers.filter(t => !t.sold).length, projectiles: projectiles.length },
  healthBarsRenderable: enemies.reduce((count, enemy) => count + Number(enemy.healthSprite.renderable), 0),
  sampleOverflow: benchSampleOverflow,
  visibility: document.visibilityState,
  focused: document.hasFocus(),
  renderer: cpuStressActive() ? 'canvas2d' : 'pixi-webgl',
  results: benchResults.map(result => result ? { ...result } : null),
});
(window as unknown as { __towerDefenseBenchStart?: (step: number, multiplier: number) => void }).__towerDefenseBenchStart = applyBenchmarkStep;
(window as unknown as { __towerDefenseBenchFrameBudget?: typeof frameBudget }).__towerDefenseBenchFrameBudget = frameBudget;
function updatePerfHud() {
  const m = metrics(); $('fps-value').textContent = sampleCount ? Math.round(m.fps).toString() : '—'; $('frame-value').textContent = sampleCount ? `${m.avg.toFixed(1)}` : '—'; $('pass-value').textContent = sampleCount ? `${m.pct45.toFixed(0)}%` : '—'; $('lab-bar-fill').style.width = `${Math.max(0, Math.min(100, m.pct45))}%`;
  const phase = benchPhase === 'warmup' ? `Warm-up ${benchCountdown.toFixed(1)}s` : benchPhase === 'measure' ? `Live sample ${benchCountdown.toFixed(1)}s` : benchPhase === 'done' ? `15s result · ${benchResults[benchStep]?.frames ?? 0} frames` : 'Live';
  const result = benchResults[benchStep]; const prior = benchStep > 0 ? benchResults[benchStep - 1] : null; const delta = benchStep > 0 && result && prior ? ` · ${((result.avg / prior.avg - 1) * 100).toFixed(0)}% vs previous step` : '';
  const stats = benchPhase === 'done' && result ? `45+ FPS ${result.pct45.toFixed(1)}% · >33ms ${result.pct33.toFixed(1)}% · p95 ${result.p95.toFixed(1)}ms · p99 ${result.p99.toFixed(1)}ms` : `45+ FPS ${m.pct45.toFixed(1)}% · >33ms ${m.pct33.toFixed(1)}%`;
  $('lab-detail').textContent = `${benchLabel()}${cpuStressActive() ? ' (CPU Canvas)' : ''} · ${phase} · ${enemies.length.toLocaleString()} enemies · ${towers.filter(t => !t.sold).length.toLocaleString()} towers · ${projectiles.length.toLocaleString()} projectiles · ${stats}${delta}`;
  $('load-level').textContent = `${Math.round(stressMultiplier * 100)}%`;
  document.querySelectorAll('.optimization-steps .step').forEach((el, i) => { el.classList.toggle('active', i === benchStep); el.classList.toggle('done', i < benchStep); });
}
function benchLabel() { return ['Baseline', 'Spatial grid', 'Grid + projectile and effect pools', 'Grid + pools + batched stress rendering'][benchStep] ?? 'Campaign'; }
function updateHud() {
  $('health-value').textContent = String(health); $('health-bar').style.width = `${health / 20 * 100}%`; $('gold-value').textContent = Math.floor(gold).toLocaleString(); $('score-value').textContent = String(score).padStart(4, '0'); $('build-count').textContent = `${towers.filter(t => !t.sold).length} / ${MAX_TOWERS}`;
  $('hostile-count').textContent = enemies.length ? `${enemies.length.toLocaleString()} ${stressMode ? 'active test entities' : 'hostiles active'}` : waveSpawning ? 'Hostile signatures incoming' : 'No hostiles detected';
  if (selectedTower) { $('selected-tower-panel').classList.remove('hidden'); $('placement-note').classList.add('hidden'); $('selected-tower-name').textContent = TOWERS[selectedTower.kind].name; $('selected-tower-level').textContent = `LEVEL ${selectedTower.level} · ${Math.max(0, selectedTower.cooldown).toFixed(1)}s reload`; const price = TOWERS[selectedTower.kind].upgrade + (selectedTower.level - 1) * 120; $('upgrade-cost').textContent = `◈ ${price}`; $('upgrade-button').toggleAttribute('disabled', selectedTower.level >= 4 || gold < price); $('sell-value').textContent = `◈ ${Math.floor(TOWERS[selectedTower.kind].cost * (.5 + (selectedTower.level - 1) * .2))}`; }
  else { $('selected-tower-panel').classList.add('hidden'); $('placement-note').classList.remove('hidden'); }
  updatePerfHud();
}
function updateHealth() { $('health-value').textContent = String(health); $('health-bar').style.width = `${health / 20 * 100}%`; }
function updateEconomy() { $('gold-value').textContent = Math.floor(gold).toLocaleString(); $('score-value').textContent = String(score).padStart(4, '0'); }
function toast(message: string) { const el = $('toast'); el.textContent = message; el.classList.add('show'); toastTimer = 2; }
function playTone(freq: number, duration: number, type: OscillatorType = 'sine') { if (!soundOn) return; try { audioContext ??= new AudioContext(); const osc = audioContext.createOscillator(), gain = audioContext.createGain(); osc.type = type; osc.frequency.value = freq; gain.gain.setValueAtTime(.035, audioContext.currentTime); gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration); osc.connect(gain); gain.connect(audioContext.destination); osc.start(); osc.stop(audioContext.currentTime + duration); } catch { /* Audio is optional and local. */ } }
function finishGame(won: boolean) { if (campaignEnded) return; campaignEnded = true; gameOver = !won; waveSpawning = false; paused = true; $('end-overlay').classList.remove('hidden'); $('end-eyebrow').textContent = won ? 'CAMPAIGN COMPLETE' : 'OUTPOST LOST'; $('end-title').textContent = won ? 'The frontier holds.' : 'The line was breached.'; $('end-copy').textContent = won ? 'Fifty waves repelled. Outpost 17 is secure.' : `Outpost 17 fell in wave ${wave}. The frontier remembers.`; $('end-score').textContent = String(score).padStart(4, '0'); }

function nearPath(x: number, y: number, radius = 53) { const radius2 = radius * radius; for (let i = 1; i < PATH.length; i++) { const a = PATH[i - 1], b = PATH[i], vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy))), dx = x - (a.x + t * vx), dy = y - (a.y + t * vy); if (dx * dx + dy * dy < radius2) return true; } return false; }
function canPlace(x: number, y: number) { if (x < 35 || x > WORLD_W - 35 || y < 45 || y > WORLD_H - 35 || nearPath(x, y)) return false; for (const t of towers) if (!t.sold && Math.hypot(t.x - x, t.y - y) < 52) return false; return true; }
function placeTower(x: number, y: number) {
  if (!canPlace(x, y)) { toast('INVALID SITE · KEEP CLEAR OF THE ROUTE'); return; }
  if (towers.filter(t => !t.sold).length >= MAX_TOWERS) { toast('TOWER LIMIT REACHED'); return; }
  const cfg = TOWERS[selectedKind]; if (gold < cfg.cost) { toast('INSUFFICIENT SUPPLY CREDITS'); return; }
  gold -= cfg.cost; const sprite = new Sprite(towerTextures[selectedKind]); sprite.anchor.set(.5); sprite.width = sprite.height = 54; sprite.position.set(x, y); sprite.eventMode = 'none';
  const tower: Tower = { id: ++towerId, kind: selectedKind, x, y, level: 1, cooldown: .2, sprite, sold: false }; towerLayer.addChild(sprite); towers.push(tower); activeTowers.add(tower.id); updateHud(); toast(`${cfg.name.toUpperCase()} DEPLOYED`); playTone(540, .08, 'triangle');
}
function selectTower(tower: Tower | null) { selectedTower = tower; placementMode = !tower; drawRange(); updateHud(); }
function drawRange() { rangeLayer.clear(); if (!selectedTower) return; const radius = TOWERS[selectedTower.kind].range * (1 + (selectedTower.level - 1) * .08); rangeLayer.circle(selectedTower.x, selectedTower.y, radius).stroke({ color: TOWERS[selectedTower.kind].color, alpha: .22, width: 1.5 }); rangeLayer.circle(selectedTower.x, selectedTower.y, 21).fill({ color: TOWERS[selectedTower.kind].color, alpha: .08 }); }
function upgradeSelected() { if (!selectedTower || selectedTower.level >= 4) return; const cost = TOWERS[selectedTower.kind].upgrade + (selectedTower.level - 1) * 120; if (gold < cost) { toast('INSUFFICIENT SUPPLY CREDITS'); return; } gold -= cost; selectedTower.level++; selectedTower.sprite.width += 3; selectedTower.sprite.height += 3; drawRange(); updateHud(); toast(`${TOWERS[selectedTower.kind].name.toUpperCase()} · LEVEL ${selectedTower.level}`); playTone(720, .12, 'sine'); }
function sellSelected() { if (!selectedTower) return; const tower = selectedTower; gold += Math.floor(TOWERS[tower.kind].cost * (.5 + (tower.level - 1) * .2)); tower.sold = true; towerLayer.removeChild(tower.sprite); tower.sprite.destroy(); activeTowers.delete(tower.id); towers.splice(towers.indexOf(tower), 1); selectedTower = null; drawRange(); updateHud(); toast('INSTALLATION RECOVERED'); }

function applyBenchmarkStep(step: number, multiplier = 1) {
  if (step === 0) benchResults.fill(null);
  benchStep = step; useSpatialGrid = step >= 1; usePool = step >= 2; useCull = step >= 3; useBatchedStress = step >= 3; stressMode = true; stressMultiplier = multiplier; paused = false; campaignEnded = false; waveSpawning = false; wave = 0;
  for (const e of enemies) { e.active = false; e.sprite.visible = false; e.healthSprite.visible = false; if (e.stressParticle) { e.stressParticle.scaleX = e.stressParticle.scaleY = 0; e.stressParticle = null; } if (usePool) enemyPool.push(e); else { enemySpritePool.push(e.sprite); healthSpritePool.push(e.healthSprite); } }
  if (useBatchedStress) for (const e of enemyPool) if (e.sprite.parent === enemyLayer) enemyLayer.removeChild(e.sprite, e.healthSprite);
  stressEnemyLayer.removeParticles();
  enemies.length = 0;
  for (const p of projectiles) { p.active = false; p.sprite.visible = false; if (usePool) projectilePool.push(p); else projectileSpritePool.push(p.sprite); }
  projectiles.length = 0;
  for (const t of towers) { towerLayer.removeChild(t.sprite); t.sprite.destroy(); } towers.length = 0; activeTowers.clear(); selectedTower = null;
  const targetEnemies = Math.round(5000 * multiplier), targetTowers = Math.round(100 * multiplier), targetProjectiles = Math.round(1000 * multiplier);
  for (let i = 0; i < targetEnemies; i++) { const kind: EnemyKind = i % 23 === 0 ? 'brute' : i % 17 === 0 ? 'warden' : i % 7 === 0 ? 'runner' : 'scout'; const e = spawnEnemy(kind, ((i * 9973) % targetEnemies) / targetEnemies * PATH_METRICS.total); e.maxHp = e.hp = 100000; }
  // Place a grid of active towers beside the route so every tower can acquire real targets.
  let placed = 0; for (let row = 0; row < 10 && placed < targetTowers; row++) for (let col = 0; col < 10 && placed < targetTowers; col++) { const x = 52 + col * 122, y = 54 + row * 72; const kind: TowerKind = placed % 3 === 0 ? 'pulse' : placed % 3 === 1 ? 'mortar' : 'cryo'; const sprite = new Sprite(towerTextures[kind]); sprite.anchor.set(.5); sprite.width = sprite.height = 52; sprite.position.set(x, y); towerLayer.addChild(sprite); towers.push({ id: ++towerId, kind, x, y, level: 1, cooldown: .04, sprite, sold: false }); placed++; }
  for (let i = 0; i < targetProjectiles; i++) { const t = towers[i % towers.length], e = enemies[(i * 7) % enemies.length]; if (t && e) fire(t, e); }
  $('mode-label').textContent = 'PERFORMANCE LAB · STRESS FIXTURE'; $('screen-title').innerHTML = 'Measure the frontier<span>.</span>'; $('sector-label').textContent = 'ENGINE ROOM · DETERMINISTIC LOAD'; $('wave-state').textContent = `BENCH ${step} / 3`; $('wave-button-label').textContent = 'Campaign paused'; $('wave-button').setAttribute('disabled', 'true'); $('mission-text').textContent = 'Stress entities use live movement, targeting, collision, and rendering.'; $('benchmark-button').textContent = step === 0 ? 'Restart baseline' : 'Restart comparison'; $<HTMLButtonElement>('next-optimization').disabled = true; $('next-optimization').textContent = step >= 3 ? 'All steps measured' : `Next: ${['', 'Spatial grid', 'Projectile and effect pools', 'Batched stress rendering'][step + 1]}`;
  benchPhase = 'warmup'; benchCountdown = 5; benchDeadline = performance.now() + 5000; benchSampleCount = 0; benchAt45 = 0; benchOver33 = 0; benchSamples = []; benchSampleOverflow = 0; resetMetrics(); updateHud(); toast(`${targetEnemies.toLocaleString()} ENEMIES · ${targetTowers} TOWERS · ${targetProjectiles.toLocaleString()} PROJECTILES`);
}
function stopBenchmark() { stressMode = false; useSpatialGrid = true; usePool = true; useCull = true; benchStep = 0; for (const e of enemies) { e.active = false; e.sprite.visible = false; e.healthSprite.visible = false; if (usePool) enemyPool.push(e); } enemies.length = 0; for (const p of projectiles) { p.active = false; p.sprite.visible = false; if (usePool) projectilePool.push(p); } projectiles.length = 0; for (const t of towers) { towerLayer.removeChild(t.sprite); t.sprite.destroy(); } towers.length = 0; selectedTower = null; $('mode-label').textContent = 'FRONTIER CAMPAIGN'; $('screen-title').innerHTML = 'Hold the line<span>.</span>'; $('sector-label').textContent = 'SECTOR 01 · THE GLASS FLATS'; $('wave-state').textContent = 'READY'; $('wave-button').removeAttribute('disabled'); $('wave-button-label').textContent = 'Begin wave 1'; $('mission-text').textContent = 'Build a defense. Survive 50 waves.'; resetMetrics(); updateHud(); }

function resize() { const w = canvasHost.clientWidth, h = canvasHost.clientHeight; if (!w || !h) return; app.renderer.resize(w, h); viewportScale = Math.min(w / WORLD_W, h / WORLD_H); viewOffsetX = (w - WORLD_W * viewportScale) / 2; viewOffsetY = (h - WORLD_H * viewportScale) / 2; world.scale.set(viewportScale); world.position.set(viewOffsetX, viewOffsetY); }
function updatePointer(e: PointerEvent) { const rect = canvasHost.getBoundingClientRect(); pointerWorld = { x: (e.clientX - rect.left - viewOffsetX) / viewportScale, y: (e.clientY - rect.top - viewOffsetY) / viewportScale }; }
function togglePause() { if (stressMode || campaignEnded) return; paused = !paused; $('pause-button').textContent = paused ? '▶' : 'Ⅱ'; $('pause-button').title = paused ? 'Resume game' : 'Pause game'; $('wave-state').textContent = paused ? 'SIMULATION PAUSED' : waveSpawning ? `WAVE ${String(wave).padStart(2, '0')} INBOUND` : campaignStarted ? 'SECTOR CLEAR' : 'READY'; }
function resetCampaign() { stressMode = false; useSpatialGrid = true; usePool = true; useCull = true; useBatchedStress = false; benchStep = 0; benchPhase = 'idle'; benchResults.fill(null); $('benchmark-button').textContent = 'Start baseline'; $<HTMLButtonElement>('next-optimization').disabled = true; $('next-optimization').textContent = 'Next optimization'; for (const e of enemies) { e.active = false; e.sprite.visible = false; e.healthSprite.visible = false; e.stressParticle = null; enemyPool.push(e); } stressEnemyLayer.removeParticles(); enemies.length = 0; for (const p of projectiles) { p.active = false; p.sprite.visible = false; projectilePool.push(p); } projectiles.length = 0; for (const t of towers) { towerLayer.removeChild(t.sprite); t.sprite.destroy(); } towers.length = 0; activeTowers.clear(); for (const fx of currentFx) { effectLayer.removeChild(fx.sprite); fx.sprite.destroy(); } currentFx = []; selectedTower = null; gold = 420; health = 20; score = 0; wave = 0; paused = false; campaignStarted = false; campaignEnded = false; gameOver = false; waveSpawning = false; spawnedThisWave = 0; waveQueue = []; spawnTimer = 0; speed = 1; accumulator = 0; $('end-overlay').classList.add('hidden'); $('wave-button').removeAttribute('disabled'); $('wave-button-label').textContent = 'Begin wave 1'; $('wave-state').textContent = 'READY'; $('wave-value').textContent = '0'; $('mode-label').textContent = 'FRONTIER CAMPAIGN'; $('screen-title').innerHTML = 'Hold the line<span>.</span>'; $('sector-label').textContent = 'SECTOR 01 · THE GLASS FLATS'; $('mission-text').textContent = 'Build a defense. Survive 50 waves.'; $('pause-button').textContent = 'Ⅱ'; drawRange(); resetMetrics(); updateHud(); toast('CAMPAIGN RESET · GOOD HUNTING'); }

function bindUI() {
  document.querySelectorAll<HTMLButtonElement>('.tower-card').forEach(btn => btn.addEventListener('click', () => { if (stressMode) return; selectedKind = btn.dataset.tower as TowerKind; selectedTower = null; placementMode = true; document.querySelectorAll('.tower-card').forEach(b => { b.classList.remove('selected'); b.setAttribute('aria-pressed', 'false'); }); btn.classList.add('selected'); btn.setAttribute('aria-pressed', 'true'); drawRange(); updateHud(); }));
  $('game-canvas').addEventListener('pointermove', e => { updatePointer(e); });
  $('game-canvas').addEventListener('pointerdown', e => { if (stressMode) return; updatePointer(e); const hit = [...towers].reverse().find(t => !t.sold && Math.hypot(t.x - pointerWorld.x, t.y - pointerWorld.y) < 26); if (hit) { selectTower(hit); return; } if (selectedTower) { selectTower(null); return; } placeTower(pointerWorld.x, pointerWorld.y); });
  $('upgrade-button').addEventListener('click', upgradeSelected); $('sell-button').addEventListener('click', sellSelected); $('deselect-tower').addEventListener('click', () => selectTower(null));
  $('wave-button').addEventListener('click', beginWave); $('pause-button').addEventListener('click', togglePause); $('restart-button').addEventListener('click', resetCampaign); $('end-restart').addEventListener('click', resetCampaign);
  document.querySelectorAll<HTMLButtonElement>('.speed-button').forEach(b => b.addEventListener('click', () => { speed = Number(b.dataset.speed); document.querySelectorAll('.speed-button').forEach(x => x.classList.toggle('active', x === b)); $('speed-caption').textContent = speed === 1 ? 'TACTICAL' : speed === 2 ? 'FAST FORWARD' : 'RAPID RESPONSE'; }));
  $('benchmark-button').addEventListener('click', () => applyBenchmarkStep(benchStep)); $('next-optimization').addEventListener('click', () => applyBenchmarkStep(Math.min(3, benchStep + 1), stressMultiplier));
  $('load-down').addEventListener('click', () => { stressMultiplier = Math.max(.5, stressMultiplier - .25); benchResults.fill(null); applyBenchmarkStep(0, stressMultiplier); }); $('load-up').addEventListener('click', () => { stressMultiplier = Math.min(2, stressMultiplier + .25); benchResults.fill(null); applyBenchmarkStep(0, stressMultiplier); });
  $('help-button').addEventListener('click', () => { $('modal-backdrop').classList.remove('hidden'); }); $('modal-close').addEventListener('click', () => $('modal-backdrop').classList.add('hidden')); $('manual-start').addEventListener('click', () => $('modal-backdrop').classList.add('hidden')); $('modal-backdrop').addEventListener('click', e => { if (e.target === $('modal-backdrop')) $('modal-backdrop').classList.add('hidden'); });
  $('sound-toggle').addEventListener('click', e => { soundOn = !soundOn; (e.currentTarget as HTMLButtonElement).classList.toggle('active', soundOn); toast(soundOn ? 'AUDIO SIGNAL ENABLED' : 'AUDIO SIGNAL MUTED'); });
  window.addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); togglePause(); } else if (e.key === 'Enter' && !stressMode) beginWave(); else if (e.key === '1' || e.key === '2' || e.key === '3') { const kind = ['pulse', 'mortar', 'cryo'][Number(e.key) - 1] as TowerKind; document.querySelector<HTMLButtonElement>(`[data-tower="${kind}"]`)?.click(); } else if (e.key === 'Escape') selectTower(null); });
  const ro = new ResizeObserver(resize); ro.observe(canvasHost); window.addEventListener('resize', resize);
}

async function start() {
  try { await app.init({ background: '#122029', antialias: false, autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 1.5), preference: 'webgl', hello: false }); }
  catch { canvasHost.innerHTML = '<div style="padding:28px;color:#ffd18a;font:14px sans-serif">WebGL could not start in this browser. Enable hardware acceleration or try a current desktop browser.</div>'; return; }
  addMapBackground(); world.addChild(stressEnemyLayer, enemyLayer, towerLayer, projectileLayer, effectLayer, rangeLayer); app.stage.addChild(world); app.ticker.maxFPS = 60; canvasHost.appendChild(app.canvas);
  if (cpuRenderer) { cpuRenderer.canvas.style.display = 'none'; canvasHost.appendChild(cpuRenderer.canvas); }
  resize(); bindUI(); updateHud();
  // Include the previous render in each observed frame interval. Keep all samples bounded.
  const original = app.renderer.render.bind(app.renderer);
  (app.renderer as unknown as { render: (options: any) => any }).render = (options: any) => {
    renderMark = performance.now();
    const cpuVisible = cpuStressActive();
    if (cpuRenderer && cpuVisible !== cpuWasVisible) {
      cpuRenderer.canvas.style.display = cpuVisible ? 'block' : 'none';
      app.canvas.style.display = cpuVisible ? 'none' : 'block';
      cpuWasVisible = cpuVisible;
    }
    const out = cpuVisible && cpuRenderer ? cpuRenderer.render(enemies, towers, projectiles, currentFx) : original(options);
    renderMs = performance.now() - renderMark;
    return out;
  };
  app.ticker.add(ticker => {
    const observedDelta = Math.max(0, ticker.elapsedMS); recordFrame(observedDelta);
    frameMovementMs = frameGridMs = frameTargetingMs = frameProjectileMs = frameMaintenanceMs = frameCullingMs = frameSimSteps = frameDroppedMs = 0;
    const delta = Math.min(100, observedDelta); const startSim = performance.now();
    if (stressMode && (benchPhase === 'warmup' || benchPhase === 'measure')) { const remaining = Math.max(0, benchDeadline - performance.now()); benchCountdown = remaining / 1000; if (remaining <= 0 && benchPhase === 'warmup') { benchPhase = 'measure'; benchCountdown = BENCH_MEASUREMENT_MS / 1000; benchDeadline = performance.now() + BENCH_MEASUREMENT_MS; benchSampleCount = 0; benchAt45 = 0; benchOver33 = 0; benchSamples = []; benchSampleOverflow = 0; resetMetrics(); toast('15 SECOND MEASUREMENT STARTED'); } else if (remaining <= 0 && benchPhase === 'measure') finishBenchMeasurement(); }
    if (!paused || stressMode) { const budget = frameBudget(observedDelta, accumulator, stressMode ? 1 : speed); frameDroppedMs = budget.droppedMs; accumulator = budget.accumulatorMs; for (let i = 0; i < budget.steps; i++) simStep(FIXED_MS / 1000); }
    if (optimizeCullCadence) { const cullMark = performance.now(); updateCull(); frameCullingMs += performance.now() - cullMark; }
    simMs = performance.now() - startSim; frameClock += observedDelta; lastHud += delta; if (toastTimer > 0) { toastTimer -= delta / 1000; if (toastTimer <= 0) $('toast').classList.remove('show'); }
    if (lastHud > 160) { updateHud(); lastHud = 0; }
    if (frameClock > 1000) { $('lab-detail').title = `Average frame ${metrics().avg.toFixed(2)} ms · Simulation ${simMs.toFixed(2)} ms · Renderer ${renderMs.toFixed(2)} ms · >33 ms ${metrics().pct33.toFixed(1)}%`; frameClock = 0; }
  });
  updateHud();
}

start();
