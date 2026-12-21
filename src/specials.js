// Library of Ground (25%), Air (25%), and Ultimate (75%) Special Shots
// Inspired by mainstream shonen & sports anime archetypes with original names

export const GROUND_SPECIALS = [
  {
    id: 'spiral_vortex',
    name: 'SPIRAL VORTEX',
    desc: 'High-speed spinning cyan orb that drills straight through with heavy knockback.',
    color: '#38e8ff',
    speed: 9.8,
    dmgBonus: 12,
    knockback: 5.8,
  },
  {
    id: 'crescent_slash',
    name: 'CRESCENT SLASH',
    desc: 'Wide sweeping dark-crimson energy wave with a huge horizontal hitbox.',
    color: '#ff3b5c',
    speed: 8.6,
    dmgBonus: 11,
    knockback: 4.8,
  },
  {
    id: 'ignite_drive',
    name: 'IGNITE DRIVE',
    desc: 'Blazing striker knuckle-curve that bends sharply mid-flight into a dive.',
    color: '#ff7a29',
    speed: 8.2,
    dmgBonus: 13,
    knockback: 5.0,
  },
  {
    id: 'shadow_mirage',
    name: 'SHADOW MIRAGE',
    desc: 'Splits into 3 glowing spheres (1 real + 2 decoys) that fan out and converge.',
    color: '#42f59b',
    speed: 7.6,
    dmgBonus: 10,
    knockback: 4.2,
  },
  {
    id: 'thunder_flash',
    name: 'THUNDER FLASH',
    desc: 'Crackling yellow-cyan lightning zig-zag that briefly stuns on hit.',
    color: '#ffd447',
    speed: 8.8,
    dmgBonus: 9,
    knockback: 4.0,
  },
  {
    id: 'frost_bank',
    name: 'FROST BANK',
    desc: 'Banks sharply off the sideline to flank enemies and chills speed for 3s.',
    color: '#67e8f9',
    speed: 8.8,
    dmgBonus: 10,
    knockback: 4.2,
  },
];

export const AIR_SPECIALS = [
  {
    id: 'meteor_dive',
    name: 'METEOR DIVE',
    desc: 'Fiery diagonal air-spike that bursts into splash damage on impact.',
    color: '#ff7a29',
    speed: 8.6,
    dmgBonus: 13,
    knockback: 5.2,
  },
  {
    id: 'warp_snipe',
    name: 'WARP SNIPE',
    desc: 'Phase-blinks 85px forward mid-flight to slip past early catchers.',
    color: '#818cf8',
    speed: 8.2,
    dmgBonus: 12,
    knockback: 4.6,
  },
  {
    id: 'boomerang_arc',
    name: 'BOOMERANG ARC',
    desc: 'Elastic aerial curve that snaps back for a second strike if dodged.',
    color: '#ff4de8',
    speed: 7.6,
    dmgBonus: 10,
    knockback: 4.4,
  },
  {
    id: 'gravity_drop',
    name: 'GRAVITY DROP',
    desc: 'Hovers high above the target, then slams straight down with an AoE ring.',
    color: '#a855f7',
    speed: 7.0,
    dmgBonus: 13,
    knockback: 5.4,
  },
  {
    id: 'helix_volley',
    name: 'HELIX VOLLEY',
    desc: 'Tight corkscrew spiral weaving in both height and depth.',
    color: '#fb7185',
    speed: 7.8,
    dmgBonus: 11,
    knockback: 4.4,
  },
  {
    id: 'phantom_lob',
    name: 'PHANTOM LOB',
    desc: 'Turns nearly invisible mid-air before reappearing in a sudden dive!',
    color: '#cbd5e1',
    speed: 8.0,
    dmgBonus: 12,
    knockback: 4.6,
  },
];

export const ULT_SPECIALS = [
  {
    id: 'ult_supernova',
    name: 'SUPERNOVA CANNON',
    desc: '75% ULT: Massive golden plasma orb that erupts in a giant AoE blast!',
    color: '#ffd447',
    speed: 9.2,
    dmgBonus: 26,
    knockback: 8.2,
  },
  {
    id: 'ult_singularity',
    name: 'HOLLOW SINGULARITY',
    desc: '75% ULT: Giant violet void that pulls enemies inward as it crushes through!',
    color: '#c026d3',
    speed: 5.6,
    dmgBonus: 28,
    knockback: 7.8,
  },
  {
    id: 'ult_dragon_tempest',
    name: 'DRAGON TEMPEST',
    desc: '75% ULT: Blazing emerald-gold spiral dragon blast that homes & spikes!',
    color: '#10b981',
    speed: 9.6,
    dmgBonus: 25,
    knockback: 7.5,
  },
  {
    id: 'ult_blade_storm',
    name: 'BLADE STORM',
    desc: '75% ULT: Splits into 5 razor-sharp crimson-pink orbs converging across the court!',
    color: '#fb7185',
    speed: 8.8,
    dmgBonus: 24,
    knockback: 6.8,
  },
  {
    id: 'ult_celestial_meteor',
    name: 'CELESTIAL METEOR',
    desc: '75% ULT: Sky-high starfall that slams down with a massive half-court shockwave!',
    color: '#f59e0b',
    speed: 7.8,
    dmgBonus: 27,
    knockback: 8.4,
  },
];

export const ALL_SPECIALS = [...GROUND_SPECIALS, ...AIR_SPECIALS, ...ULT_SPECIALS];

export function getSpecialById(id) {
  return ALL_SPECIALS.find((s) => s.id === id) || GROUND_SPECIALS[0];
}
