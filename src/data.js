// ============================================================================
// 《奶蛙大冒险》— 军衔、任务、雪山地图与装备升级存档数据
// ============================================================================

export const SAVE_KEY = 'naixue_v3_safari_save_v1';

export const RANKS = [
  { level: 1,  title: '雪坡萌新蛙',   starsNeed: 0,  mult: 1 },
  { level: 2,  title: '双板学徒蛙',   starsNeed: 3,  mult: 2 },
  { level: 3,  title: '飞檐走壁蛙',   starsNeed: 6,  mult: 3 },
  { level: 4,  title: '企鹅好搭档',   starsNeed: 9,  mult: 4 },
  { level: 5,  title: '空翻特技星',   starsNeed: 12, mult: 5 },
  { level: 6,  title: '肥嘟嘟驯兽师', starsNeed: 15, mult: 6 },
  { level: 7,  title: '雪地摩托手',   starsNeed: 18, mult: 7 },
  { level: 8,  title: '牢奶空降兵',   starsNeed: 21, mult: 8 },
  { level: 9,  title: '烈焰破冰王',   starsNeed: 24, mult: 9 },
  { level: 10, title: '蓝焰音爆侠',   starsNeed: 27, mult: 10 },
  { level: 11, title: '雪崩冲浪神',   starsNeed: 30, mult: 11 },
  { level: 12, title: '极光征服者',   starsNeed: 33, mult: 12 },
  { level: 13, title: '雪峰征服王',   starsNeed: 36, mult: 13 },
  { level: 14, title: '雪山传奇蛙',   starsNeed: 39, mult: 14 },
  { level: 15, title: '奶蛙大冒险王', starsNeed: 42, mult: 15 }
];

export const MAPS = [
  {
    id: 'naixue_peak',
    name: '奶蛙雪峰',
    subtitle: '经典阿尔卑斯 · 晴空 / 日落 / 极光昼夜轮转',
    price: 0,
    badge: '经典',
    previewGrad: 'linear-gradient(135deg, #38bdf8 0%, #93c5fd 52%, #f8fafc 100%)',
    slopeBase: 0.27,
    rampRate: 1.0,
    tunnelRate: 1.0,
    biomeMode: 'cycle',
    iceTint: 0x7dd3fc
  },
  {
    id: 'aurora_glacier',
    name: '极光冰窟',
    subtitle: '常驻翡翠极光星空 · 更多冰晶隧道与大跳台',
    price: 300,
    badge: '极光',
    previewGrad: 'linear-gradient(135deg, #0f172a 0%, #0d9488 55%, #38bdf8 100%)',
    slopeBase: 0.295,
    rampRate: 1.25,
    tunnelRate: 1.65,
    biomeMode: 'aurora',
    iceTint: 0x2dd4bf
  },
  {
    id: 'magma_ridge',
    name: '火山奶泉',
    subtitle: '熔岩余晖陡坡 · 极限俯冲滑道与双倍空翻狂潮',
    price: 600,
    badge: '极限',
    previewGrad: 'linear-gradient(135deg, #450a0a 0%, #ea580c 52%, #fde047 100%)',
    slopeBase: 0.33,
    rampRate: 1.4,
    tunnelRate: 0.9,
    biomeMode: 'magma',
    iceTint: 0xfb923c
  }
];

export const SKIS = [
  {
    id: 'classic_blue',
    name: '经典蓝雪板',
    desc: '稳定均衡的经典双板手感',
    price: 0,
    speedBonus: 1.0,
    flipBonus: 1.0,
    flameBonus: 1.0,
    color: 0x2563eb
  },
  {
    id: 'carbon_pro',
    name: '极速碳纤板',
    desc: '滑行速度 +10%，空中后空翻旋转更灵敏',
    price: 220,
    speedBonus: 1.1,
    flipBonus: 1.12,
    flameBonus: 1.05,
    color: 0x0284c7
  },
  {
    id: 'rocket_gold',
    name: '黄金火箭板',
    desc: '滑行速度 +14%，烈焰/蓝焰持续时间 +35%',
    price: 480,
    speedBonus: 1.14,
    flipBonus: 1.15,
    flameBonus: 1.35,
    color: 0xf59e0b
  }
];

export const UPGRADES = [
  {
    id: 'start_penguin',
    name: '凑企鹅开局出发',
    desc: '解锁后可勾选：开局直接骑着凑企鹅无敌滑行！',
    maxLevel: 1,
    prices: [250],
    toggleable: true
  },
  {
    id: 'start_snowmobile',
    name: '雪地摩托开局',
    desc: '解锁后可勾选：开局直接驾驶奶蛙雪地摩托无敌轰鸣！',
    maxLevel: 1,
    prices: [650],
    toggleable: true
  },
  {
    id: 'coin_magnet',
    name: '奶蛙磁铁光环',
    desc: '永久扩大自动吸附周围奶蛙金币的范围（最多 3 级）',
    maxLevel: 3,
    prices: [180, 360, 600],
    toggleable: false
  },
  {
    id: 'flame_boost',
    name: '极寒蓝焰核心',
    desc: '永久延长金焰/烈焰/蓝焰加速状态持续时间（最多 3 级）',
    maxLevel: 3,
    prices: [200, 400, 650],
    toggleable: false
  }
];

export const MISSION_POOL = [
  { id: 'flips_3',      text: '单局完成 3 次后空翻',        stat: 'flips',       target: 3,    reward: 220 },
  { id: 'flips_6',      text: '单局完成 6 次后空翻',        stat: 'flips',       target: 6,    reward: 380 },
  { id: 'dbl_flip_1',   text: '完成 1 次双周后空翻',        stat: 'dblFlips',    target: 1,    reward: 280 },
  { id: 'ride_penguin', text: '骑乘凑企鹅 1 次',            stat: 'ridePenguin', target: 1,    reward: 200 },
  { id: 'ride_feidudu', text: '骑乘肥嘟嘟 1 次',            stat: 'rideFeidudu', target: 1,    reward: 220 },
  { id: 'ride_moto',    text: '驾驶奶蛙雪地摩托 1 次',      stat: 'rideMoto',    target: 1,    reward: 260 },
  { id: 'ride_heli',    text: '乘坐牢奶直升机起飞 1 次',    stat: 'rideHeli',    target: 1,    reward: 260 },
  { id: 'mounts_2',     text: '单局骑乘伙伴或载具 2 次',    stat: 'mounts',      target: 2,    reward: 240 },
  { id: 'coins_30',     text: '单局收集 30 枚奶蛙金币',     stat: 'coins',       target: 30,   reward: 220 },
  { id: 'coins_70',     text: '单局收集 70 枚奶蛙金币',     stat: 'coins',       target: 70,   reward: 360 },
  { id: 'dist_600',     text: '滑行距离达到 600 米',        stat: 'distance',    target: 600,  reward: 240 },
  { id: 'dist_1500',    text: '滑行距离达到 1500 米',       stat: 'distance',    target: 1500, reward: 420 },
  { id: 'smash_3',      text: '无敌/烈焰撞碎 3 个障碍',     stat: 'smashes',     target: 3,    reward: 240 },
  { id: 'blue_flame',   text: '进入极寒蓝焰冲刺状态 1 次',  stat: 'blueFlames',  target: 1,    reward: 320 },
  { id: 'boost_3',      text: '触发极速加速带 3 次',        stat: 'boosts',      target: 3,    reward: 200 },
  { id: 'tunnel_1',     text: '穿越冰晶隧道 1 次',          stat: 'tunnels',     target: 1,    reward: 240 }
];

export function defaultSave() {
  return {
    coins: 120,
    bestScore: 0,
    bestDist: 0,
    stars: 0,
    ownedMaps: ['naixue_peak'],
    selectedMap: 'naixue_peak',
    ownedSkis: ['classic_blue'],
    selectedSki: 'classic_blue',
    upgradeLevels: {
      start_penguin: 0,
      start_snowmobile: 0,
      coin_magnet: 0,
      flame_boost: 0
    },
    startMountPref: 'none', // 'none' | 'penguin' | 'snowmobile'
    activeMissions: pickFreshMissions([], 3)
  };
}

export function pickFreshMissions(excludeIds = [], count = 3, excludeStats = []) {
  const pool = MISSION_POOL.filter(m => !excludeIds.includes(m.id));
  const src = (pool.length >= count ? pool : MISSION_POOL).slice();
  for (let i = src.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [src[i], src[j]] = [src[j], src[i]];
  }
  const picked = [];
  const usedStats = new Set(excludeStats);
  for (const m of src) {
    if (picked.length >= count) break;
    if (usedStats.has(m.stat)) continue;
    usedStats.add(m.stat);
    picked.push({ ...m, progress: 0, done: false });
  }
  for (const m of src) {
    if (picked.length >= count) break;
    if (picked.some(p => p.id === m.id)) continue;
    picked.push({ ...m, progress: 0, done: false });
  }
  return picked;
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw);
    const def = defaultSave();
    const merged = {
      ...def,
      ...parsed,
      upgradeLevels: { ...def.upgradeLevels, ...(parsed.upgradeLevels || {}) }
    };
    if (!Array.isArray(merged.activeMissions) || merged.activeMissions.length !== 3) {
      merged.activeMissions = pickFreshMissions([], 3);
    }
    return merged;
  } catch {
    return defaultSave();
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {}
}

export function getRankInfo(stars) {
  let current = RANKS[0];
  let next = RANKS[1] || null;
  for (let i = 0; i < RANKS.length; i++) {
    if (stars >= RANKS[i].starsNeed) {
      current = RANKS[i];
      next = RANKS[i + 1] || null;
    }
  }
  return { current, next };
}
