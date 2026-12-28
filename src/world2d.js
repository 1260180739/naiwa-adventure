// ============================================================================
// 《奶蛙大冒险》— Panoramic Alpine World, Terrain, Biomes & VFX
// ============================================================================

const lerp = (a, b, t) => a + (b - a) * t;
function lerpRGB(c1, c2, t) {
  return `rgb(${Math.round(lerp(c1[0], c2[0], t))},${Math.round(lerp(c1[1], c2[1], t))},${Math.round(lerp(c1[2], c2[2], t))})`;
}

const BIOME_PALETTES = {
  day: {
    skyTop: [24, 118, 224], skyMid: [96, 192, 250], skyBot: [228, 246, 255],
    sun: [255, 252, 218],
    farLit: [176, 216, 248], farShad: [122, 174, 226],
    midLit: [148, 200, 242], midShad: [88, 146, 206],
    hill: [198, 232, 252], hillTree: [46, 118, 152],
    snowCrust: [255, 255, 255], snowSub: [204, 234, 252], snowBody: [132, 192, 238], snowDeep: [66, 126, 194],
    stars: 0, aurora: 0, night: 0, ember: 0
  },
  sunset: {
    skyTop: [46, 42, 116], skyMid: [212, 102, 126], skyBot: [255, 198, 142],
    sun: [255, 212, 130],
    farLit: [212, 146, 176], farShad: [108, 76, 144],
    midLit: [184, 116, 156], midShad: [84, 62, 126],
    hill: [236, 188, 206], hillTree: [82, 54, 114],
    snowCrust: [255, 244, 235], snowSub: [244, 208, 224], snowBody: [164, 136, 198], snowDeep: [84, 72, 146],
    stars: 0.35, aurora: 0, night: 0.38, ember: 0
  },
  aurora: {
    skyTop: [8, 20, 56], skyMid: [18, 48, 98], skyBot: [46, 112, 148],
    sun: [224, 246, 255],
    farLit: [76, 136, 178], farShad: [28, 62, 106],
    midLit: [56, 112, 156], midShad: [20, 48, 92],
    hill: [118, 182, 212], hillTree: [18, 66, 92],
    snowCrust: [236, 252, 255], snowSub: [164, 222, 242], snowBody: [88, 154, 198], snowDeep: [32, 74, 128],
    stars: 1.0, aurora: 1.0, night: 0.92, ember: 0
  },
  blizzard: {
    skyTop: [62, 106, 146], skyMid: [136, 182, 214], skyBot: [222, 238, 250],
    sun: [244, 250, 255],
    farLit: [162, 198, 226], farShad: [108, 150, 188],
    midLit: [134, 176, 210], midShad: [82, 124, 168],
    hill: [192, 222, 242], hillTree: [68, 112, 146],
    snowCrust: [248, 252, 255], snowSub: [196, 224, 244], snowBody: [122, 168, 210], snowDeep: [56, 98, 148],
    stars: 0, aurora: 0, night: 0.15, ember: 0
  },
  magma: {
    skyTop: [40, 12, 28], skyMid: [164, 46, 32], skyBot: [252, 152, 66],
    sun: [254, 240, 138],
    farLit: [192, 92, 72], farShad: [86, 34, 48],
    midLit: [158, 72, 62], midShad: [68, 28, 44],
    hill: [224, 154, 132], hillTree: [78, 30, 38],
    snowCrust: [255, 240, 228], snowSub: [242, 186, 156], snowBody: [164, 96, 92], snowDeep: [76, 34, 46],
    stars: 0.25, aurora: 0, night: 0.52, ember: 1.0
  }
};

const CYCLE_LIST = [BIOME_PALETTES.day, BIOME_PALETTES.sunset, BIOME_PALETTES.aurora, BIOME_PALETTES.blizzard];

export function sampleBiome(mode, distMeters) {
  let a, b, s;
  if (mode === 'aurora') { a = b = BIOME_PALETTES.aurora; s = 0; }
  else if (mode === 'magma') { a = b = BIOME_PALETTES.magma; s = 0; }
  else {
    const cycle = 2800;
    const pos = ((Math.max(0, distMeters) % cycle) / cycle) * CYCLE_LIST.length;
    const i0 = Math.floor(pos) % CYCLE_LIST.length;
    const i1 = (i0 + 1) % CYCLE_LIST.length;
    const t = pos - Math.floor(pos);
    s = t * t * (3 - 2 * t);
    a = CYCLE_LIST[i0];
    b = CYCLE_LIST[i1];
  }
  return {
    skyTop: lerpRGB(a.skyTop, b.skyTop, s),
    skyMid: lerpRGB(a.skyMid, b.skyMid, s),
    skyBot: lerpRGB(a.skyBot, b.skyBot, s),
    sun: lerpRGB(a.sun, b.sun, s),
    farLit: lerpRGB(a.farLit, b.farLit, s),
    farShad: lerpRGB(a.farShad, b.farShad, s),
    midLit: lerpRGB(a.midLit, b.midLit, s),
    midShad: lerpRGB(a.midShad, b.midShad, s),
    hill: lerpRGB(a.hill, b.hill, s),
    hillTree: lerpRGB(a.hillTree, b.hillTree, s),
    snowCrust: lerpRGB(a.snowCrust, b.snowCrust, s),
    snowSub: lerpRGB(a.snowSub, b.snowSub, s),
    snowBody: lerpRGB(a.snowBody, b.snowBody, s),
    snowDeep: lerpRGB(a.snowDeep, b.snowDeep, s),
    stars: lerp(a.stars, b.stars, s),
    aurora: lerp(a.aurora, b.aurora, s),
    night: lerp(a.night, b.night, s),
    ember: lerp(a.ember, b.ember, s)
  };
}

// ============================================================================
// INFINITE SMOOTH 2D ALPINE TERRAIN (Downhill Y-down canvas coordinates)
// ============================================================================
export class Terrain2D {
  constructor() {
    this.step = 48; // px per height sample
    this.reset(0.27);
  }

  reset(slopeBase = 0.27) {
    this.slopeBase = slopeBase;
    this.originIdx = -30;
    this.samples = [];
    this.curY = 0;
    this.pA = Math.random() * Math.PI * 2;
    this.pB = Math.random() * Math.PI * 2;
    this.pC = Math.random() * Math.PI * 2;
    this.featStart = -30;
    this.featEnd = 20;
    this.featType = 'start';
    this.ensureUpTo(5200);
  }

  _sampleSlope(idx) {
    if (idx < 14) return this.slopeBase * 0.6 + 0.03 * Math.sin(idx * 0.16);

    if (idx >= this.featEnd) {
      this.featStart = idx;
      const r = Math.random();
      if (r < 0.25) { this.featType = 'chute'; this.featEnd = idx + 22 + Math.floor(Math.random() * 14); }
      else if (r < 0.48) { this.featType = 'roller'; this.featEnd = idx + 28 + Math.floor(Math.random() * 16); }
      else if (r < 0.68) { this.featType = 'kicker'; this.featEnd = idx + 26; }
      else { this.featType = 'flow'; this.featEnd = idx + 26 + Math.floor(Math.random() * 18); }
    }

    const t = (idx - this.featStart) / Math.max(1, this.featEnd - this.featStart);
    let slope = this.slopeBase
      + 0.115 * Math.sin(idx * 0.055 + this.pA)
      + 0.072 * Math.sin(idx * 0.125 + this.pB)
      + 0.042 * Math.cos(idx * 0.23 + this.pC);

    if (this.featType === 'chute') slope += 0.18 * Math.sin(t * Math.PI);
    else if (this.featType === 'roller') slope += 0.19 * Math.sin(t * Math.PI * 2);
    else if (this.featType === 'kicker') {
      slope += t < 0.28 ? -0.22 * Math.sin((t / 0.28) * Math.PI) : 0.21 * Math.sin(((t - 0.28) / 0.72) * Math.PI);
    }

    return Math.max(-0.16, Math.min(0.58, slope));
  }

  ensureUpTo(worldX) {
    const needIdx = Math.ceil(worldX / this.step) + 16;
    let lastIdx = this.originIdx + this.samples.length - 1;
    if (this.samples.length === 0) {
      this.samples.push(0);
      lastIdx = this.originIdx;
    }
    while (lastIdx < needIdx) {
      lastIdx++;
      this.curY += this._sampleSlope(lastIdx) * this.step;
      this.samples.push(this.curY);
    }
  }

  pruneBefore(worldX) {
    const targetOrigin = Math.floor(worldX / this.step) - 36;
    const drop = targetOrigin - this.originIdx;
    if (drop > 64) {
      this.samples.splice(0, drop);
      this.originIdx += drop;
    }
  }

  getHeight(x) {
    const f = x / this.step - this.originIdx;
    const i = Math.floor(f);
    if (i <= 0) return this.samples[0] || 0;
    if (i >= this.samples.length - 1) return this.samples[this.samples.length - 1] || 0;
    const t = f - i;
    const y0 = this.samples[Math.max(0, i - 1)];
    const y1 = this.samples[i];
    const y2 = this.samples[i + 1];
    const y3 = this.samples[Math.min(this.samples.length - 1, i + 2)];
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (
      (2 * y1) +
      (-y0 + y2) * t +
      (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 +
      (-y0 + 3 * y1 - 3 * y2 + y3) * t3
    );
  }

  getSlope(x) {
    const d = 14;
    return (this.getHeight(x + d) - this.getHeight(x - d)) / (d * 2);
  }

  getAngle(x) {
    return Math.atan(this.getSlope(x));
  }
}

// ============================================================================
// 6-LAYER ILLUSTRATED ALPINE BACKDROP RENDERER
// ============================================================================
export class BackdropRenderer {
  constructor() {
    this.stars = Array.from({ length: 90 }, () => ({
      x: Math.random(), y: Math.random() * 0.56,
      r: 0.9 + Math.random() * 2.1, phase: Math.random() * 6.28
    }));
    this.clouds = Array.from({ length: 8 }, (_, i) => ({
      x: (i / 8) * 1.35 + Math.random() * 0.1,
      y: 0.08 + Math.random() * 0.22,
      scale: 0.72 + Math.random() * 0.85,
      speed: 0.004 + Math.random() * 0.006
    }));
    this.windFlakes = Array.from({ length: 85 }, () => ({
      x: Math.random() * 1600, y: Math.random() * 900,
      r: 1.6 + Math.random() * 3.2, depth: 0.35 + Math.random() * 0.85
    }));
  }

  update(dt, viewW, viewH, speed) {
    for (const c of this.clouds) {
      c.x -= c.speed * dt;
      if (c.x < -0.25) c.x = 1.25;
    }
    for (const f of this.windFlakes) {
      f.x -= (75 + speed * 0.56) * f.depth * dt;
      f.y += (52 + speed * 0.08) * f.depth * dt;
      if (f.x < -25) { f.x = viewW + 25; f.y = Math.random() * viewH; }
      if (f.y > viewH + 25) { f.y = -15; f.x = Math.random() * viewW; }
    }
  }

  drawSkyAndMountains(ctx, viewW, viewH, camX, time, biome, bgEntry = null, mapMode = 'cycle', sunEntry = null) {
    // Use v4 panoramic Milkfrog mountain background (sprites/background.jpg) with seamless slow parallax!
    if (bgEntry && bgEntry.ok) {
      const img = bgEntry.img;
      const scale = viewH / (bgEntry.h || 1080);
      const tileW = Math.max(1, (bgEntry.w || 3840) * scale);
      const parallaxScroll = ((camX * 0.14) % tileW + tileW) % tileW;
      let startX = -parallaxScroll;
      while (startX < viewW + 2) {
        ctx.drawImage(img, Math.floor(startX), 0, Math.ceil(tileW) + 1, viewH);
        startX += tileW;
      }

      // Fixed Milkfrog Sun anchored cleanly in the top-right sky (smaller size, never duplicates!)
      if (sunEntry && sunEntry.ok) {
        const sunH = Math.round(Math.max(58, Math.min(132, viewH * 0.172)));
        const sunW = sunH * ((sunEntry.w || 308) / (sunEntry.h || 320));
        const sunX = viewW - Math.max(viewH <= 460 ? 74 : 108, sunW * 0.92);
        const sunY = Math.max(viewH <= 460 ? 64 : 114, viewH * 0.19) + Math.sin(time * 1.4) * 3;

        ctx.save();
        ctx.translate(sunX, sunY);
        // Gentle warm sunlit radial halo behind the Milkfrog Sun
        const halo = ctx.createRadialGradient(0, 0, sunH * 0.25, 0, 0, sunH * 1.15);
        halo.addColorStop(0, 'rgba(255, 250, 210, 0.55)');
        halo.addColorStop(0.55, 'rgba(254, 240, 138, 0.18)');
        halo.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, sunH * 1.15, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(Math.sin(time * 0.65) * 0.045);
        ctx.drawImage(sunEntry.img, -sunW * 0.5, -sunH * 0.5, sunW, sunH);
        ctx.restore();
      }

      // Keep 奶蛙雪峰 crisp original daylight; apply subtle atmospheric tint only on alternate maps
      if (mapMode === 'aurora') {
        ctx.fillStyle = 'rgba(10, 32, 72, 0.42)';
        ctx.fillRect(0, 0, viewW, viewH);
      } else if (mapMode === 'magma') {
        ctx.fillStyle = 'rgba(154, 42, 24, 0.28)';
        ctx.fillRect(0, 0, viewW, viewH);
      }

      if (mapMode === 'aurora') {
        ctx.save();
        for (const s of this.stars) {
          const tw = 0.5 + 0.5 * Math.sin(time * 3 + s.phase);
          ctx.fillStyle = `rgba(255, 255, 255, ${tw * 0.85})`;
          ctx.beginPath();
          ctx.arc(s.x * viewW, s.y * viewH, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 0.44;
        for (let b = 0; b < 2; b++) {
          const ag = ctx.createLinearGradient(0, viewH * 0.03, 0, viewH * 0.42);
          ag.addColorStop(0, 'rgba(16, 185, 129, 0)');
          ag.addColorStop(0.45, b === 1 ? 'rgba(167, 139, 250, 0.78)' : 'rgba(45, 212, 191, 0.85)');
          ag.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = ag;
          ctx.beginPath();
          ctx.moveTo(0, viewH * 0.42);
          for (let sx = 0; sx <= viewW + 40; sx += 36) {
            const w = Math.sin(sx * 0.0045 + time * (0.6 + b * 0.25) + b * 2.1) * 30;
            ctx.lineTo(sx, viewH * (0.11 + b * 0.065) + w);
          }
          ctx.lineTo(viewW, viewH * 0.42);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      return;
    }

    // Fallback sky gradient if background.jpg fails to load
    const skyG = ctx.createLinearGradient(0, 0, 0, viewH);
    skyG.addColorStop(0, biome.skyTop);
    skyG.addColorStop(0.55, biome.skyMid);
    skyG.addColorStop(1, biome.skyBot);
    ctx.fillStyle = skyG;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  _drawFacetedRange(ctx, viewW, viewH, scroll, baseY, amp, span, litCol, shadCol, snowCap) {
    const startIdx = Math.floor(scroll / span) - 2;
    const count = Math.ceil(viewW / span) + 5;

    ctx.save();
    for (let i = 0; i < count; i++) {
      const idx = startIdx + i;
      const cx = idx * span - scroll;
      const h = amp * (0.55 + Math.abs(Math.sin(idx * 1.73 + span)) * 0.55);
      const wL = span * (0.72 + Math.abs(Math.cos(idx * 2.1)) * 0.25);
      const wR = span * (0.75 + Math.abs(Math.sin(idx * 2.7)) * 0.25);
      const ridgeShift = Math.sin(idx * 3.1) * 18;
      const peakY = baseY - h;

      // Left shadow face
      ctx.fillStyle = shadCol;
      ctx.beginPath();
      ctx.moveTo(cx - wL, viewH + 20);
      ctx.lineTo(cx, peakY);
      ctx.lineTo(cx + ridgeShift, viewH + 20);
      ctx.closePath();
      ctx.fill();

      // Right sunlit face (facing right/sun)
      ctx.fillStyle = litCol;
      ctx.beginPath();
      ctx.moveTo(cx, peakY);
      ctx.lineTo(cx + wR, viewH + 20);
      ctx.lineTo(cx + ridgeShift, viewH + 20);
      ctx.closePath();
      ctx.fill();

      // Crisp sunlit snow-cap chevron on the top 30% of each alpine peak!
      if (snowCap) {
        const capH = h * 0.32;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.moveTo(cx, peakY);
        ctx.lineTo(cx + (wR * 0.32), peakY + capH);
        ctx.lineTo(cx + ridgeShift * 0.25, peakY + capH * 0.75);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.beginPath();
        ctx.moveTo(cx, peakY);
        ctx.lineTo(cx - (wL * 0.30), peakY + capH);
        ctx.lineTo(cx + ridgeShift * 0.25, peakY + capH * 0.75);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawForestedHillAndSkiLift(ctx, viewW, viewH, scroll, baseY, time, biome) {
    ctx.save();
    // Smooth rolling snow ridge
    ctx.fillStyle = biome.hill;
    ctx.beginPath();
    ctx.moveTo(-20, viewH + 20);
    for (let sx = -20; sx <= viewW + 40; sx += 32) {
      const wx = sx + scroll;
      const y = baseY - 36 - Math.sin(wx * 0.004) * 32 - Math.cos(wx * 0.009) * 16;
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(viewW + 40, viewH + 20);
    ctx.closePath();
    ctx.fill();

    // Distant silhouette evergreen pines & ski-lift pylons with sagging cable!
    const treeSpan = 54;
    const firstT = Math.floor(scroll / treeSpan) - 2;
    const countT = Math.ceil(viewW / treeSpan) + 4;
    ctx.fillStyle = biome.hillTree;
    for (let i = 0; i < countT; i++) {
      const idx = firstT + i;
      const wx = idx * treeSpan;
      const sx = wx - scroll;
      const hy = baseY - 36 - Math.sin(wx * 0.004) * 32 - Math.cos(wx * 0.009) * 16;
      if ((idx * 17) % 5 !== 0) {
        const th = 22 + Math.abs((idx * 13) % 18);
        ctx.beginPath();
        ctx.moveTo(sx, hy - th);
        ctx.lineTo(sx + th * 0.36, hy + 4);
        ctx.lineTo(sx - th * 0.36, hy + 4);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Distant alpine ski-lift towers & sagging cable
    const pylonSpan = 420;
    const firstP = Math.floor(scroll / pylonSpan) - 1;
    const countP = Math.ceil(viewW / pylonSpan) + 3;
    const tops = [];
    ctx.strokeStyle = biome.hillTree;
    ctx.lineWidth = 3;
    for (let i = 0; i < countP; i++) {
      const idx = firstP + i;
      const wx = idx * pylonSpan;
      const sx = wx - scroll;
      const hy = baseY - 36 - Math.sin(wx * 0.004) * 32 - Math.cos(wx * 0.009) * 16;
      const topY = hy - 68;
      tops.push({ x: sx, y: topY });
      ctx.beginPath();
      ctx.moveTo(sx, hy + 8);
      ctx.lineTo(sx, topY);
      ctx.moveTo(sx - 12, topY + 4);
      ctx.lineTo(sx + 12, topY + 4);
      ctx.stroke();
    }
    // Sagging cable & swinging chairlifts
    ctx.lineWidth = 1.6;
    for (let i = 0; i < tops.length - 1; i++) {
      const a = tops[i], b = tops[i + 1];
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5 + 22;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + 4);
      ctx.quadraticCurveTo(midX, midY, b.x, b.y + 4);
      ctx.stroke();
      // Tiny swinging chairlift Gondola!
      const u = ((time * 0.07 + i * 0.37) % 1);
      const gx = (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * midX + u * u * b.x;
      const gy = (1 - u) * (1 - u) * (a.y + 4) + 2 * (1 - u) * u * midY + u * u * (b.y + 4);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx, gy + 9);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(gx - 5, gy + 8, 10, 6);
    }
    ctx.restore();
  }

  // ---- LAYER 5: RICH ILLUSTRATED 2D SNOW SLOPE WITH STRATA & ICE FACETS ----
  drawSnowSlope(ctx, terrain, leftX, rightX, bottomY, camX, biome) {
    const step = 28;
    const startX = Math.floor(leftX / step) * step;
    const refY = terrain.getHeight(camX);

    // Rich snow body gradient
    const grad = ctx.createLinearGradient(0, refY - 30, 0, bottomY);
    grad.addColorStop(0, biome.snowCrust);
    grad.addColorStop(0.08, biome.snowSub);
    grad.addColorStop(0.32, biome.snowBody);
    grad.addColorStop(1, biome.snowDeep);

    ctx.beginPath();
    ctx.moveTo(startX, bottomY);
    for (let x = startX; x <= rightX + step; x += step) {
      ctx.lineTo(x, terrain.getHeight(x));
    }
    ctx.lineTo(rightX + step, bottomY);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Illustrated subsurface ice-facet strata & sparkling snow crystals!
    ctx.save();
    ctx.clip();
    const strataSpan = 160;
    const firstS = Math.floor(leftX / strataSpan) - 1;
    const lastS = Math.ceil(rightX / strataSpan) + 1;
    for (let i = firstS; i <= lastS; i++) {
      const sx = i * strataSpan + ((i * 37) % 45);
      const gy = terrain.getHeight(sx);
      // Angular glacier facet band beneath snow crust
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(sx, gy + 44 + (i % 3) * 18);
      ctx.lineTo(sx + 84, gy + 26 + (i % 2) * 14);
      ctx.lineTo(sx + 115, gy + 92);
      ctx.lineTo(sx + 20, gy + 116);
      ctx.closePath();
      ctx.fill();

      // Sunlit snow crystal sparkle specks
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.beginPath();
      ctx.ellipse(sx + 40, gy + 26 + Math.abs((i * 23) % 48), 9, 2.6, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Plush white snow crust top ribbon + soft cyan subsurface shadow edge + crisp ink line!
    ctx.beginPath();
    for (let x = startX; x <= rightX + step; x += step) {
      const y = terrain.getHeight(x) + 14;
      if (x === startX) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineWidth = 10;
    ctx.strokeStyle = biome.snowSub;
    ctx.stroke();

    ctx.beginPath();
    for (let x = startX; x <= rightX + step; x += step) {
      const y = terrain.getHeight(x) + 3;
      if (x === startX) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineWidth = 12;
    ctx.strokeStyle = biome.snowCrust;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Subtle crisp alpine outline along top edge of slope
    ctx.beginPath();
    for (let x = startX; x <= rightX + step; x += step) {
      const y = terrain.getHeight(x);
      if (x === startX) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(30, 58, 138, 0.28)';
    ctx.stroke();
  }

  // ---- LAYER 6: FOREGROUND PARALLAX SNOW GUSTS & ANIME SPEEDLINES ----
  drawForegroundFX(ctx, viewW, viewH, camX, speed, flameLevel, time, biome) {
    ctx.save();

    // Subtle soft atmospheric wind-gust ribbons along bottom snow edge (no translucent triangle bleed!)
    const gustScroll = (camX * 1.35) % 420;
    ctx.fillStyle = biome.night > 0.5 ? 'rgba(186, 230, 253, 0.08)' : 'rgba(255, 255, 255, 0.16)';
    for (let x = -420; x < viewW + 420; x += 420) {
      const gx = x - gustScroll;
      ctx.beginPath();
      ctx.ellipse(gx + 180, viewH + 6, 170, 22, -0.06, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wind-driven snowflakes (or fiery volcanic embers on Magma Ridge!)
    const fast = Math.max(0, Math.min(1, (speed - 560) / 380));
    const isEmber = biome.ember > 0.5;
    ctx.strokeStyle = isEmber ? 'rgba(253, 186, 116, 0.85)' : 'rgba(255, 255, 255, 0.82)';
    ctx.fillStyle = isEmber ? 'rgba(251, 146, 60, 0.88)' : 'rgba(255, 255, 255, 0.86)';

    for (const f of this.windFlakes) {
      if (fast > 0.14) {
        const streak = (10 + fast * 32) * f.depth;
        ctx.lineWidth = f.r * 0.78;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.lineTo(f.x + streak, f.y - streak * 0.16);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Dramatic comic speed-lines around screen edges during Flame / Blue Flame!
    if (fast > 0.28 || flameLevel >= 2) {
      const alpha = Math.min(0.45, Math.max(fast - 0.22, flameLevel * 0.14));
      ctx.strokeStyle = flameLevel === 3
        ? `rgba(125, 211, 252, ${alpha})`
        : `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = flameLevel === 3 ? 2.6 : 2;
      for (let i = 0; i < 14; i++) {
        const y = ((i * 89 + time * 480) % viewH);
        const len = 75 + (i % 4) * 42;
        const x0 = i % 2 === 0 ? 0 : viewW - len;
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + len, y);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}
