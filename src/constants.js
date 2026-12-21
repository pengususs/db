export const CANVAS_W = 480;
export const CANVAS_H = 270;

// 2.5D Court Geometry (x = horizontal, z = ground depth, y = height above ground)
export const COURT = {
  left: 44,
  right: 436,
  midX: 240,
  topZ: 112,
  bottomZ: 236,
  outTopZ: 98,
  outBottomZ: 250,
  outLeftX: 24,
  outRightX: 456,
  infieldMargin: 12,
};

export const PHYSICS = {
  gravity: 0.42,
  ballGravity: 0.22,
  ballBounce: 0.62,
  ballGroundFriction: 0.94,
  jumpVel: 6.4,
  diveBoost: 2.15,
  diveDuration: 18,
  diveCooldown: 38,
  catchWindowPerfect: 8,     // frames (~133ms at 60fps)
  catchWindowPerfectUlt: 5,  // frames (~83ms) — Ultimates are brutally hard to catch!
  catchWindowNormal: 14,     // frames (~233ms at 60fps)
  catchRecovery: 44,         // frames (~733ms) whiff penalty before you can try again
  passSpeed: 6.6,
  baseThrowSpeed: 6.2,
  diveThrowBonus: 2.2,
  jumpThrowBonus: 0.9,
  maxChargeFrames: 45,       // ~0.75s to reach 100% full charge
  specialCost: 25,           // Ground (25%) & Air (25%) Specials
  ultCost: 75,               // 75% Stylish Ultimate Special
  maxAura: 100,
  startAura: 15,
  combinedCatchRadius: 34,
};

export const TEAM = {
  BLUE: 0,
  RED: 1,
};

export const ROLE = {
  INFIELD: 'infield',
  OUT_TOP: 'out_top',
  OUT_BOTTOM: 'out_bottom',
  OUT_BACK: 'out_back',
};

export const MODE = {
  AI: 'ai',
  ONLINE_HOST: 'online_host',
  ONLINE_GUEST: 'online_guest',
};

export const DIFFICULTY = {
  easy: { reactionDelay: 20, catchChance: 0.26, specialChance: 0.25, passChance: 0.22, speedScale: 0.78 },
  normal: { reactionDelay: 10, catchChance: 0.52, specialChance: 0.55, passChance: 0.45, speedScale: 0.94 },
  hard: { reactionDelay: 4, catchChance: 0.74, specialChance: 0.82, passChance: 0.68, speedScale: 1.04 },
};
