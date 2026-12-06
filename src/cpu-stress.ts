// Rasterize the same live stress state into one reusable bitmap, not one draw call per entity.
type Marker = {x: number; y: number};
const WIDTH = 600;
const HEIGHT = 380;
const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
function rgba(rgb: number): number {
  const r = (rgb >>> 16) & 255, g = (rgb >>> 8) & 255, b = rgb & 255;
  return littleEndian ? (255 << 24) | (b << 16) | (g << 8) | r : (r << 24) | (g << 16) | (b << 8) | 255;
}
const ENEMIES = {scout: rgba(0xd9e8c1), runner: rgba(0xef8c79), brute: rgba(0xb997ef), warden: rgba(0x82c8ee)};
const TOWERS = {pulse: rgba(0x6fe0c0), mortar: rgba(0xf2c878), cryo: rgba(0x80cafa)};
const PROJECTILE = rgba(0xe7f6ff);
const EFFECT = rgba(0xff9855);
const OUTLINE = rgba(0x101b23);

export function makeCpuStressRenderer(map: HTMLCanvasElement) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH; canvas.height = HEIGHT;
  canvas.style.objectFit = 'contain';
  canvas.setAttribute('aria-label', 'CPU stress view of the live battlefield');
  const ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: true});
  if (!ctx) return null;
  ctx.drawImage(map, 0, 0, WIDTH, HEIGHT);
  const staticPixels = new Uint32Array(ctx.getImageData(0, 0, WIDTH, HEIGHT).data.buffer);
  const frame = ctx.createImageData(WIDTH, HEIGHT);
  const pixels = new Uint32Array(frame.data.buffer);
  const sx = WIDTH / map.width, sy = HEIGHT / map.height;
  function mark(x: number, y: number, radius: number, color: number) {
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return;
    const col = Math.floor(x * sx);
    const row = Math.floor(y * sy);
    const loX = Math.max(0, col - radius), hiX = Math.min(WIDTH - 1, col + radius);
    const loY = Math.max(0, row - radius), hiY = Math.min(HEIGHT - 1, row + radius);
    for (let j = loY; j <= hiY; j++) for (let i = loX; i <= hiX; i++) pixels[j * WIDTH + i] = color;
  }
  return {
    canvas,
    render(enemies: readonly (Marker & {kind: keyof typeof ENEMIES; active: boolean})[],
      towers: readonly (Marker & {kind: keyof typeof TOWERS; sold: boolean})[],
      projectiles: readonly (Marker & {active: boolean})[], effects: readonly Marker[]) {
      pixels.set(staticPixels);
      for (const e of enemies) if (e.active) mark(e.x, e.y, e.kind === 'brute' ? 2 : 1, ENEMIES[e.kind]);
      for (const p of projectiles) if (p.active) mark(p.x, p.y, 0, PROJECTILE);
      for (const fx of effects) mark(fx.x, fx.y, 1, EFFECT);
      for (const t of towers) if (!t.sold) { mark(t.x, t.y, 4, OUTLINE); mark(t.x, t.y, 3, TOWERS[t.kind]); }
      ctx.putImageData(frame, 0, 0);
    },
  };
}
