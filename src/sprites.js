// ============================================================================
// 《奶蛙大冒险》— 38-Sprite Sequence Preloader & Renderer
// 100% uses sprites/*.png verbatim (no code-drawn characters!), preserves
// natural aspect ratio, bottom-center anchor on slopes & center pivot on flips.
// ============================================================================

export const SPRITE_LIST = [
  'hero-ski-1', 'hero-ski-2', 'hero-ski-3', 'hero-ski-4',
  'hero-crash-1', 'hero-crash-2', 'hero-crash-3', 'hero-crash-4',
  'penguin-1', 'penguin-2', 'penguin-3', 'penguin-4',
  'feidudu-1', 'feidudu-2', 'feidudu-3', 'feidudu-4',
  'feidudu-ride-1', 'feidudu-ride-2', 'feidudu-ride-3', 'feidudu-ride-4',
  'snowmobile-1', 'snowmobile-2', 'snowmobile-3', 'snowmobile-4',
  'heli-1', 'heli-2', 'heli-3', 'heli-4',
  'coin-1', 'coin-2', 'coin-3', 'coin-4',
  'cabin', 'pine', 'rock', 'avalanche', 'sun', 'background'
];

const SPRITE_EXT = { background: 'jpg' };

const FALLBACK_COLORS = {
  hero: '#facc15',
  penguin: '#38bdf8',
  feidudu: '#fbbf24',
  snowmobile: '#f59e0b',
  heli: '#7c3aed',
  coin: '#eab308',
  cabin: '#b45309',
  pine: '#15803d',
  rock: '#64748b',
  avalanche: '#e0f2fe'
};

export const sprites = {};

export function preloadAllSprites(onProgress, onDone) {
  let done = 0;
  const total = SPRITE_LIST.length;

  for (const key of SPRITE_LIST) {
    const ext = SPRITE_EXT[key] || 'png';
    const src = `sprites/${key}.${ext}`;
    const img = new Image();
    const prefix = key.split('-')[0];
    const entry = {
      key,
      src,
      img,
      ok: false,
      w: 256,
      h: 256,
      fallback: FALLBACK_COLORS[prefix] || '#facc15'
    };
    sprites[key] = entry;

    const finish = () => {
      done++;
      if (onProgress) onProgress(done / total, done, total);
      if (done >= total && onDone) onDone();
    };

    img.onload = () => {
      entry.ok = true;
      entry.w = img.naturalWidth || 256;
      entry.h = img.naturalHeight || 256;
      finish();
    };
    img.onerror = () => {
      console.error(`[奶蛙大冒险] 精灵图加载失败，已使用占位矩形代替: ${src}`);
      entry.ok = false;
      finish();
    };
    img.src = src;
  }
}

// Draw sprite preserving exact natural aspect ratio, anchored at bottom-center (0, 0)
// When rotateAroundCenter=true, rotates around visual sprite center (0, -drawH/2)
export function drawSprite(ctx, key, targetH, opts = {}) {
  const s = sprites[key];
  const ratio = s ? (s.w / s.h) : 1;
  const drawH = targetH;
  const drawW = targetH * ratio;
  const rot = opts.rot || 0;
  const sx = opts.scaleX ?? 1;
  const sy = opts.scaleY ?? 1;
  const anchorShiftY = opts.anchorShiftY || 0;
  const rotateAroundCenter = !!opts.rotateAroundCenter;

  ctx.save();
  if (rotateAroundCenter) {
    ctx.translate(0, -drawH * 0.5 + anchorShiftY);
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    if (s && s.ok) {
      ctx.drawImage(s.img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    } else {
      drawFallback(ctx, -drawW * 0.5, -drawH * 0.5, drawW, drawH, s);
    }
  } else {
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    if (s && s.ok) {
      ctx.drawImage(s.img, -drawW * 0.5, -drawH + anchorShiftY, drawW, drawH);
    } else {
      drawFallback(ctx, -drawW * 0.5, -drawH + anchorShiftY, drawW, drawH, s);
    }
  }
  ctx.restore();
  return { w: drawW, h: drawH };
}

function drawFallback(ctx, x, y, w, h, s) {
  const r = Math.min(14, w * 0.2, h * 0.2);
  ctx.fillStyle = s ? s.fallback : '#f59e0b';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.stroke();
}

// Pure VFX speed-flame aura behind sprite (not a character)
export function drawSpeedFlameAura(ctx, level, time) {
  if (level <= 0) return;
  ctx.save();
  const isBlue = level === 3;
  const isOrange = level === 2;
  const outerCol = isBlue ? 'rgba(56, 189, 248, 0.52)' : (isOrange ? 'rgba(239, 68, 68, 0.48)' : 'rgba(250, 204, 21, 0.44)');
  const midCol = isBlue ? 'rgba(186, 230, 253, 0.72)' : (isOrange ? 'rgba(251, 146, 60, 0.68)' : 'rgba(254, 240, 138, 0.6)');
  const len = (isBlue ? 148 : (isOrange ? 112 : 84)) + Math.sin(time * 36) * 16;

  const g = ctx.createLinearGradient(34, -42, -len, -42);
  g.addColorStop(0, midCol);
  g.addColorStop(0.5, outerCol);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(36, -42);
  ctx.quadraticCurveTo(16, -94, -len * 0.55, -76 + Math.sin(time * 28) * 9);
  ctx.lineTo(-len, -44 + Math.cos(time * 34) * 7);
  ctx.lineTo(-len * 0.62, -10 + Math.sin(time * 30 + 1) * 7);
  ctx.quadraticCurveTo(16, 6, 36, -42);
  ctx.closePath();
  ctx.fill();

  if (isBlue) {
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(16, -42, 54 + Math.sin(time * 32) * 4, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
  }
  ctx.restore();
}

// Pure VFX volumetric headlight beam for Snowmobile at night
export function drawHeadlightBeam(ctx, nightAlpha) {
  const alpha = 0.14 + nightAlpha * 0.42;
  const g = ctx.createLinearGradient(44, -36, 330, -10);
  g.addColorStop(0, `rgba(254, 249, 195, ${alpha})`);
  g.addColorStop(0.65, `rgba(254, 240, 138, ${alpha * 0.32})`);
  g.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(44, -42);
  ctx.lineTo(330, -102);
  ctx.lineTo(330, 36);
  ctx.lineTo(44, -26);
  ctx.closePath();
  ctx.fill();
}

// Render chasing avalanche using avalanche.png (tiled seamlessly + surging motion)
export function drawAvalancheWave(ctx, leadX, getGroundY, getAngle, viewLeft, time) {
  const s = sprites.avalanche;
  const waveH = 228;
  const waveW = waveH * (s ? (s.w / s.h) : 2.56);
  const stepX = waveW * 0.62; // generous overlap so wave crest forms a continuous roaring wall

  ctx.save();
  // Back foam mist glow behind avalanche front
  const leadY = getGroundY(leadX);
  const mist = ctx.createRadialGradient(leadX - 40, leadY - 105, 30, leadX - 40, leadY - 105, 250);
  mist.addColorStop(0, 'rgba(224, 242, 254, 0.68)');
  mist.addColorStop(1, 'rgba(224, 242, 254, 0)');
  ctx.fillStyle = mist;
  ctx.beginPath();
  ctx.arc(leadX - 40, leadY - 105, 250, 0, Math.PI * 2);
  ctx.fill();

  // Tile avalanche.png backward across left side of screen, then draw bold leading crest last!
  const positions = [];
  let wx = leadX;
  let guard = 0;
  while (wx + waveW * 0.5 > viewLeft - 260 && guard < 12) {
    positions.push({ x: wx, idx: guard });
    wx -= stepX;
    guard++;
  }
  for (let i = positions.length - 1; i >= 0; i--) {
    const { x, idx } = positions[i];
    const gy = getGroundY(x) + 18;
    const ang = getAngle(x) * 0.65;
    const surge = Math.sin(time * 7.8 + idx * 1.25) * 12;
    const scaleBoost = idx === 0 ? 1.12 : (1.0 + (idx % 2) * 0.08);
    ctx.save();
    ctx.translate(x - waveW * 0.24, gy + surge);
    drawSprite(ctx, 'avalanche', waveH * scaleBoost, { rot: ang });
    ctx.restore();
  }
  ctx.restore();
}
