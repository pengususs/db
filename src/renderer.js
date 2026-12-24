import { CANVAS_W, CANVAS_H, COURT, PHYSICS, TEAM, ROLE } from './constants.js?v=12';
import { getSpecialById } from './specials.js?v=12';

// Helper to darken or lighten hex colors for crisp 16-bit 3-tone shading
function shadeHex(hex, amount) {
  if (!hex || hex[0] !== '#' || hex.length !== 7) return hex || '#888888';
  const num = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (num & 255) + amount));
  return `rgb(${r},${g},${b})`;
}

export class PixelRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
  }

  render(engine, vfx, aimState = null, mirror = false) {
    const ctx = this.ctx;
    ctx.save();
    try {
      // Screen shake
      if (vfx.shake > 0.2) {
        const sx = Math.round((Math.random() - 0.5) * vfx.shake * 2);
        const sy = Math.round((Math.random() - 0.5) * vfx.shake * 2);
        ctx.translate(sx, sy);
      }

      // Mirror world horizontally for Red Team players online so everyone plays Left -> Right!
      if (mirror) {
        ctx.translate(CANVAS_W, 0);
        ctx.scale(-1, 1);
      }

      this._drawArena(ctx, engine.frame);
      this._drawCourt(ctx, engine);

      // Draw sky-drop target reticle if active
      const ballSpec = engine.ball.special ? getSpecialById(engine.ball.special) : null;
      if (engine.ball.state === 'thrown' && ballSpec && ballSpec.behavior === 'sky_drop') {
        this._drawQuakeReticle(ctx, engine.ball, engine.frame);
      }

      // Draw player mouse aim crosshair when active
      if (aimState && aimState.active) {
        this._drawAimReticle(ctx, aimState.x, aimState.z, aimState.color, aimState.qcfReady);
      }

      // Draw Combined Catch aura link preview if catcher has a nearby ally
      this._drawCombinedAuraLinks(ctx, engine);

      // Depth-sorted entities (players + ball + decoys)
      const drawList = [];
      for (const p of engine.players) {
        drawList.push({ z: p.z, kind: 'player', data: p });
      }
      drawList.push({ z: engine.ball.z + 0.5, kind: 'ball', data: engine.ball });
      if (engine.ball.decoys && engine.ball.decoys.length > 0) {
        for (const d of engine.ball.decoys) {
          drawList.push({ z: d.z + 0.4, kind: 'decoy', data: d });
        }
      }
      drawList.sort((a, b) => a.z - b.z);

      for (const item of drawList) {
        if (item.kind === 'player') {
          this._drawPlayer(ctx, item.data, engine, aimState, mirror);
        } else if (item.kind === 'ball') {
          this._drawBall(ctx, item.data, engine.frame);
        } else if (item.kind === 'decoy') {
          this._drawDecoyBall(ctx, item.data, engine.ball.auraColor, engine.frame);
        }
      }

      // VFX Rings, Particles, Floating Callout Texts
      this._drawVFX(ctx, vfx, mirror);

      // Screen Flash
      if (vfx.flash > 0) {
        ctx.fillStyle = vfx.flashColor;
        ctx.globalAlpha = Math.min(0.45, vfx.flash * 0.07);
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        ctx.globalAlpha = 1;
      }
    } finally {
      ctx.restore();
    }

    // Top Arcade HUD (not shaken; swaps left/right teams when mirrored!)
    this._drawHUD(ctx, engine, mirror);
  }

  _drawArena(ctx, frame) {
    // Deep stadium upper backdrop with 16-bit twilight gradient bands
    ctx.fillStyle = '#0c1021';
    ctx.fillRect(0, 0, CANVAS_W, 46);
    ctx.fillStyle = '#131a34';
    ctx.fillRect(0, 46, CANVAS_W, 12);
    ctx.fillStyle = '#1a2346';
    ctx.fillRect(0, 58, CANVAS_W, 12);

    // Subtle overhead arena spotlight cones
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const lx = 68 + i * 114;
      const grad = ctx.createLinearGradient(lx, 38, lx, 160);
      grad.addColorStop(0, i < 2 ? 'rgba(56, 232, 255, 0.10)' : 'rgba(255, 71, 105, 0.10)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(lx - 14, 38);
      ctx.lineTo(lx + 14, 38);
      ctx.lineTo(lx + 54, 155);
      ctx.lineTo(lx - 54, 155);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Stadium bleacher tiers & handrails
    ctx.fillStyle = '#141c38';
    ctx.fillRect(0, 54, CANVAS_W, 2);
    ctx.fillStyle = '#25325e';
    ctx.fillRect(0, 66, CANVAS_W, 2);

    // 16-bit Multi-tone Animated Spectators (two rows!)
    const shirtPalette = ['#2d417a', '#3b4e8f', '#2563eb', '#b91c1c', '#7c3aed', '#0d9488', '#d97706'];
    const skinPalette = ['#e5b593', '#d49a74', '#f3ceb3', '#b87d59'];
    // Back row (dimmer)
    for (let x = 6; x < CANVAS_W; x += 14) {
      const idx = (x * 7) % 13;
      const bob = Math.floor(Math.sin(frame * 0.06 + x * 0.25) * 1.1);
      ctx.fillStyle = '#1c264a';
      ctx.fillRect(x, 48 + bob, 7, 9);
      ctx.fillStyle = '#2b3866';
      ctx.fillRect(x + 1, 44 + bob, 5, 4);
    }
    // Front row (colorful)
    for (let x = 10; x < CANVAS_W; x += 12) {
      const seed = Math.floor(x / 12);
      const bob = Math.floor(Math.sin(frame * 0.09 + seed * 0.7) * 1.3);
      const shirt = shirtPalette[seed % shirtPalette.length];
      const skin = skinPalette[seed % skinPalette.length];
      // Torso + highlight
      ctx.fillStyle = '#0a0d1a';
      ctx.fillRect(x - 1, 56 + bob, 9, 11);
      ctx.fillStyle = shirt;
      ctx.fillRect(x, 57 + bob, 7, 10);
      ctx.fillStyle = shadeHex(shirt, 28);
      ctx.fillRect(x, 57 + bob, 2, 8);
      // Head + hair
      ctx.fillStyle = skin;
      ctx.fillRect(x + 1, 52 + bob, 5, 5);
      ctx.fillStyle = seed % 3 === 0 ? '#ffd447' : seed % 2 === 0 ? '#1e293b' : '#475569';
      ctx.fillRect(x + 1, 51 + bob, 5, 2);
    }

    // Beveled Arena Sponsor / Perimeter Wall
    ctx.fillStyle = '#1b254a';
    ctx.fillRect(0, 68, CANVAS_W, 20);
    ctx.fillStyle = '#475996';
    ctx.fillRect(0, 68, CANVAS_W, 2);
    ctx.fillStyle = '#2b396b';
    ctx.fillRect(0, 70, CANVAS_W, 2);
    ctx.fillStyle = '#0d1226';
    ctx.fillRect(0, 86, CANVAS_W, 2);

    // Glowing LED panel boards along the perimeter wall
    for (let x = 14; x < CANVAS_W; x += 46) {
      const isLeft = x < CANVAS_W / 2;
      ctx.fillStyle = '#0b1022';
      ctx.fillRect(x - 1, 73, 26, 9);
      ctx.fillStyle = isLeft ? '#0ea5e9' : '#e11d48';
      ctx.fillRect(x, 74, 24, 7);
      ctx.fillStyle = isLeft ? '#7dd3fc' : '#fda4af';
      ctx.fillRect(x + 2, 75, 20, 2);
      // Animated pulse pixel
      const px = x + ((Math.floor(frame / 4) + x) % 20);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px, 78, 3, 2);
    }

    // Outer gym floor apron (16-bit tiled synthetic sports mat)
    ctx.fillStyle = '#182038';
    ctx.fillRect(0, 88, CANVAS_W, CANVAS_H - 88);
    // Subtle tile grid lines on apron
    ctx.fillStyle = '#1e2845';
    for (let y = 96; y < CANVAS_H; y += 16) {
      ctx.fillRect(0, y, CANVAS_W, 1);
    }
    for (let x = 16; x < CANVAS_W; x += 24) {
      ctx.fillRect(x, 88, 1, CANVAS_H - 88);
    }
    // Wall drop shadow onto apron
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, 88, CANVAS_W, 5);
  }

  _drawCourt(ctx, engine) {
    const x0 = COURT.left;
    const x1 = COURT.right;
    const y0 = COURT.topZ;
    const y1 = COURT.bottomZ;
    const w = x1 - x0;
    const h = y1 - y0;

    // 3D court bevel / raised hardwood platform shadow
    ctx.fillStyle = '#090d1c';
    ctx.fillRect(x0 - 5, y0 + 5, w + 10, h + 6);
    ctx.fillStyle = '#6b4220';
    ctx.fillRect(x0 - 2, y1, w + 4, 5);
    ctx.fillStyle = '#4a2c14';
    ctx.fillRect(x0 - 2, y1 + 4, w + 4, 2);

    // 16-bit Staggered Hardwood Planks with 3-tone wood grain
    const plankColors = ['#cf9050', '#c48545', '#ba7b3c', '#c98a4a'];
    for (let row = 0; y0 + row * 8 < y1; row++) {
      const py = y0 + row * 8;
      const ph = Math.min(8, y1 - py);
      const offset = (row % 2) * 26;
      for (let x = x0 - offset; x < x1; x += 52) {
        const px = Math.max(x0, x);
        const pw = Math.min(x + 52, x1) - px;
        if (pw <= 0) continue;
        const cIdx = (row * 3 + Math.floor((x + 100) / 52)) % plankColors.length;
        ctx.fillStyle = plankColors[cIdx];
        ctx.fillRect(px, py, pw, ph);
        // Subtle top plank highlight & seam
        ctx.fillStyle = 'rgba(255, 240, 210, 0.12)';
        ctx.fillRect(px, py, pw, 1);
        ctx.fillStyle = 'rgba(70, 35, 10, 0.18)';
        ctx.fillRect(px, py + ph - 1, pw, 1);
        if (x >= x0) {
          ctx.fillRect(x, py, 1, ph);
        }
      }
    }

    // Painted team zone tints + inner court box markings
    ctx.fillStyle = 'rgba(56, 232, 255, 0.10)';
    ctx.fillRect(x0 + 2, y0 + 2, w / 2 - 3, h - 4);
    ctx.fillStyle = 'rgba(255, 71, 105, 0.10)';
    ctx.fillRect(COURT.midX + 1, y0 + 2, w / 2 - 3, h - 4);

    // Glossy overhead gym floor sheen
    const sheen = ctx.createRadialGradient(COURT.midX, (y0 + y1) / 2, 10, COURT.midX, (y0 + y1) / 2, 185);
    sheen.addColorStop(0, 'rgba(255, 252, 235, 0.14)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x0, y0, w, h);

    // Outfield lane track border (dashed 16-bit court lines)
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(
      COURT.outLeftX - 8,
      COURT.outTopZ - 6,
      COURT.outRightX - COURT.outLeftX + 16,
      COURT.outBottomZ - COURT.outTopZ + 12
    );
    ctx.restore();

    // Inner attack zone rectangles (subtle painted lines)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 18, y0 + 16, w / 2 - 36, h - 32);
    ctx.strokeRect(COURT.midX + 18, y0 + 16, w / 2 - 36, h - 32);

    // Crisp white court boundary lines with subtle dark outer trim
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(x0, y0, w, h);

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, y0, w, h);

    // Center dividing line
    ctx.beginPath();
    ctx.moveTo(COURT.midX, y0);
    ctx.lineTo(COURT.midX, y1);
    ctx.stroke();

    // 16-bit Layered Center Court Emblem
    const midZ = (y0 + y1) / 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(COURT.midX, midZ, 26, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(COURT.midX, midZ, 24, 15, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 212, 71, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(COURT.midX, midZ, 15, 9, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Pulsing center core when any fighter on the court has 75% Ultimate ready
    const anyUltReady = engine.players.some((u) => u.alive && u.role === ROLE.INFIELD && u.aura >= PHYSICS.ultCost);
    if (anyUltReady) {
      const pulse = 0.25 + Math.sin(engine.frame * 0.15) * 0.15;
      ctx.fillStyle = `rgba(255, 212, 71, ${pulse})`;
      ctx.beginPath();
      ctx.ellipse(COURT.midX, midZ, 14, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawQuakeReticle(ctx, ball, frame) {
    const isUlt = ball.special === 'ult_celestial_meteor';
    const r = (isUlt ? 28 : 14) + Math.sin(frame * 0.4) * 3;
    ctx.strokeStyle = ball.auraColor;
    ctx.lineWidth = isUlt ? 2.5 : 2;
    ctx.beginPath();
    ctx.ellipse(ball.targetX, ball.targetZ, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (isUlt) {
      ctx.beginPath();
      ctx.ellipse(ball.targetX, ball.targetZ, r * 0.5, r * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  _drawAimReticle(ctx, x, z, color = '#38e8ff', qcfReady = false) {
    const rx = Math.round(x);
    const rz = Math.round(z);
    ctx.save();
    ctx.strokeStyle = '#090c18';
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.55;
    const r = qcfReady ? 8 : 6;
    ctx.beginPath();
    ctx.arc(rx, rz, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = qcfReady ? '#ffd447' : color;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = qcfReady ? 0.95 : 0.8;
    ctx.beginPath();
    ctx.arc(rx, rz, r, 0, Math.PI * 2);
    ctx.stroke();
    // Crosshair ticks + center dot
    ctx.beginPath();
    ctx.moveTo(rx - r - 3, rz);
    ctx.lineTo(rx - r + 2, rz);
    ctx.moveTo(rx + r - 2, rz);
    ctx.lineTo(rx + r + 3, rz);
    ctx.moveTo(rx, rz - r - 3);
    ctx.lineTo(rx, rz - r + 2);
    ctx.moveTo(rx, rz + r - 2);
    ctx.lineTo(rx, rz + r + 3);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx - 1, rz - 1, 2, 2);
    ctx.restore();
  }

  _drawCombinedAuraLinks(ctx, engine) {
    if (engine.ball.state !== 'thrown' || !engine.ball.special) return;
    const defTeam = 1 - engine.ball.team;
    const active = engine.getPlayer(engine.activeId[defTeam]);
    if (!active || !active.alive || active.role !== ROLE.INFIELD) return;

    const allies = engine.getTeamPlayers(defTeam, true, true).filter((a) => a.id !== active.id);
    for (const a of allies) {
      if (Math.hypot(a.x - active.x, a.z - active.z) <= PHYSICS.combinedCatchRadius) {
        ctx.strokeStyle = '#38e8ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(active.x, active.z - active.y - 10);
        ctx.lineTo(a.x, a.z - a.y - 10);
        ctx.stroke();
      }
    }
  }

  _drawPlayer(ctx, p, engine, aimState = null, mirror = false) {
    const hasExplicitMyId = Boolean(aimState && 'myPlayerId' in aimState);
    const isMyUnit = hasExplicitMyId ? p.id === aimState.myPlayerId : engine.activeId[p.team] === p.id;
    const px = Math.round(p.x);
    const py = Math.round(p.z - p.y);

    // 16-bit Soft Layered Ground Shadow
    const shadowScale = Math.max(0.45, 1 - p.y / 80);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(px, Math.round(p.z), 10 * shadowScale, 4.5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(px, Math.round(p.z), 6.5 * shadowScale, 2.8 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Active / Human player ground ring
    if (p.alive && (isMyUnit || p.seatLabel)) {
      ctx.strokeStyle = isMyUnit ? '#ffd447' : p.team === TEAM.BLUE ? '#38e8ff' : '#ff4769';
      ctx.lineWidth = isMyUnit ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.ellipse(px, Math.round(p.z), isMyUnit ? 12 : 10, isMyUnit ? 5.4 : 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Aura glow behind character when THIS fighter has Special (25%) or Ultimate (75%) ready
    if (p.alive && p.role === ROLE.INFIELD && p.aura >= PHYSICS.specialCost) {
      const ultReady = p.aura >= PHYSICS.ultCost;
      const pulse = 1 + Math.sin(engine.frame * (ultReady ? 0.35 : 0.22) + p.id) * 0.2;
      ctx.fillStyle = ultReady ? '#ffd447' : p.auraColor;
      ctx.globalAlpha = ultReady ? 0.3 : 0.15;
      ctx.beginPath();
      ctx.ellipse(px, py - 12, (ultReady ? 12 : 10) * pulse, (ultReady ? 17 : 14) * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      if (ultReady) {
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.16;
        ctx.beginPath();
        ctx.ellipse(px, py - 12, 8 * pulse, 12 * pulse, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 16-bit KO'd Sprite with dual orbiting stars
    if (!p.alive) {
      ctx.globalAlpha = p.koTimer > 0 ? 0.9 : 0.3;
      ctx.fillStyle = '#090c18';
      ctx.fillRect(px - 11, py - 6, 20, 8);
      ctx.fillStyle = p.palette.outfit;
      ctx.fillRect(px - 10, py - 5, 18, 6);
      ctx.fillStyle = p.palette.accent;
      ctx.fillRect(px - 4, py - 5, 4, 6);
      ctx.fillStyle = '#090c18';
      ctx.fillRect(px + (p.facing > 0 ? -13 : 5), py - 8, 8, 8);
      ctx.fillStyle = p.palette.skin;
      ctx.fillRect(px + (p.facing > 0 ? -12 : 6), py - 7, 6, 6);
      // Dual spinning dizzy stars
      const s1 = Math.cos(engine.frame * 0.22) * 8;
      const s2 = Math.cos(engine.frame * 0.22 + Math.PI) * 8;
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(Math.round(px + s1), py - 13, 3, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(px + s2), py - 11, 2, 2);
      ctx.globalAlpha = 1;
      return;
    }

    // Hurt / Invuln blink
    if (p.invulnTimer > 0 && Math.floor(engine.frame / 2) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    const f = p.facing;
    const moving = Math.hypot(p.vx, p.vz) > 0.35;
    const step = moving ? Math.sin(p.animFrame * 2.2) : 0;
    const idleBob = !moving && p.y === 0 ? Math.round(Math.sin(engine.frame * 0.12 + p.id) * 0.6) : 0;
    const chargeShake = p.chargeTimer >= 8 ? Math.round(Math.sin(engine.frame * 1.4)) : 0;
    const bx = px + chargeShake;
    const by = py + idleBob;

    const outfitBase = p.hurtTimer > 0 ? '#ffffff' : p.palette.outfit;
    const outfitDark = p.hurtTimer > 0 ? '#e2e8f0' : shadeHex(p.palette.outfit, -38);
    const outfitLight = p.hurtTimer > 0 ? '#ffffff' : shadeHex(p.palette.outfit, 32);
    const skinBase = p.palette.skin;
    const skinDark = shadeHex(p.palette.skin, -26);
    const hairBase = p.palette.hair;
    const hairLight = shadeHex(p.palette.hair, 36);
    const hairDark = shadeHex(p.palette.hair, -32);

    // 16-bit Athletic Horizontal Dive Pose!
    if (p.diveTimer > 0) {
      const hasIFrames = p.diveTimer >= 10 && p.diveTimer <= 16;
      // Motion afterimage behind diver
      ctx.fillStyle = p.auraColor;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(px - f * 12 - 6, py - 10, 14, 7);
      ctx.globalAlpha = hasIFrames ? 0.9 : 1;

      // Trailing shoes
      ctx.fillStyle = '#090c18';
      ctx.fillRect(f > 0 ? px - 14 : px + 9, py - 9, 5, 5);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(f > 0 ? px - 13 : px + 10, py - 6, 3, 2);

      // Shaded stretched torso
      ctx.fillStyle = '#090c18';
      ctx.fillRect(px - 10, py - 11, 20, 9);
      ctx.fillStyle = hasIFrames ? '#ffffff' : outfitBase;
      ctx.fillRect(px - 9, py - 10, 18, 7);
      ctx.fillStyle = hasIFrames ? p.auraColor : outfitLight;
      ctx.fillRect(px - 9, py - 10, 18, 2);
      ctx.fillStyle = hasIFrames ? '#e2e8f0' : outfitDark;
      ctx.fillRect(px - 9, py - 5, 18, 2);
      ctx.fillStyle = p.palette.accent;
      ctx.fillRect(px - 3, py - 10, 5, 7);

      // Head leading forward with shaded hair
      const headX = f > 0 ? px + 5 : px - 13;
      ctx.fillStyle = '#090c18';
      ctx.fillRect(headX, py - 14, 9, 9);
      ctx.fillStyle = skinBase;
      ctx.fillRect(headX + 1, py - 13, 7, 7);
      ctx.fillStyle = hairBase;
      ctx.fillRect(headX, py - 15, 9, 4);
      ctx.fillStyle = hairLight;
      ctx.fillRect(headX + 2, py - 15, 4, 1);

      // Stretched reaching arm
      ctx.fillStyle = '#090c18';
      ctx.fillRect(f > 0 ? px + 11 : px - 17, py - 10, 6, 5);
      ctx.fillStyle = skinBase;
      ctx.fillRect(f > 0 ? px + 12 : px - 16, py - 9, 4, 3);
      ctx.globalAlpha = 1;
    } else {
      const legOffset = p.y > 4 ? 2 : Math.round(step * 2.5);
      const jumpTuck = p.y > 4 ? -2 : 0;

      // Back Arm (behind torso)
      ctx.fillStyle = '#090c18';
      ctx.fillRect(bx + (f > 0 ? -9 : 5), by - 14 + Math.round(-step * 1.5), 4, 7);
      ctx.fillStyle = skinDark;
      ctx.fillRect(bx + (f > 0 ? -8 : 6), by - 13 + Math.round(-step * 1.5), 2, 5);

      // 16-bit Legs, Shorts & Sneakers with white soles
      // Left leg
      ctx.fillStyle = '#090c18';
      ctx.fillRect(bx - 6 + legOffset, by - 6 + jumpTuck, 5, 6);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx - 5 + legOffset, by - 5 + jumpTuck, 3, 2);
      ctx.fillStyle = p.palette.accent;
      ctx.fillRect(bx - 5 + legOffset, by - 3 + jumpTuck, 3, 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(bx - 5 + legOffset, by - 1 + jumpTuck, 3, 1);

      // Right leg
      ctx.fillStyle = '#090c18';
      ctx.fillRect(bx + 1 - legOffset, by - 6 + jumpTuck, 5, 6);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx + 2 - legOffset, by - 5 + jumpTuck, 3, 2);
      ctx.fillStyle = p.palette.accent;
      ctx.fillRect(bx + 2 - legOffset, by - 3 + jumpTuck, 3, 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(bx + 2 - legOffset, by - 1 + jumpTuck, 3, 1);

      // 16-bit Shaded Jersey / Torso
      ctx.fillStyle = '#090c18';
      ctx.fillRect(bx - 7, by - 16, 14, 11);
      ctx.fillStyle = outfitBase;
      ctx.fillRect(bx - 6, by - 15, 12, 9);
      // Directional 3-tone jersey shading (bright front shoulder, dark back side)
      ctx.fillStyle = outfitLight;
      ctx.fillRect(f > 0 ? bx + 1 : bx - 6, by - 15, 5, 3);
      ctx.fillStyle = outfitDark;
      ctx.fillRect(f > 0 ? bx - 6 : bx + 3, by - 15, 3, 9);
      ctx.fillRect(bx - 6, by - 7, 12, 1);
      // Collar & jersey stripe
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(bx - 2, by - 15, 4, 1);
      ctx.fillStyle = p.palette.accent;
      ctx.fillRect(bx - 6, by - 11, 12, 2);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx - 6, by - 8, 12, 1);

      // 16-bit Head with chin shading & expressive eyes
      ctx.fillStyle = '#090c18';
      ctx.fillRect(bx - 6, by - 25, 12, 10);
      ctx.fillStyle = skinBase;
      ctx.fillRect(bx - 5, by - 24, 10, 8);
      // Subtle cheek/jaw shadow
      ctx.fillStyle = skinDark;
      ctx.fillRect(bx - 5, by - 17, 10, 1);
      ctx.fillRect(f > 0 ? bx - 5 : bx + 3, by - 23, 2, 6);

      // 16-bit Layered Spiky Hair + Headband/Highlight
      ctx.fillStyle = '#090c18';
      ctx.fillRect(bx - 7, by - 28, 14, 5);
      ctx.fillStyle = hairBase;
      ctx.fillRect(bx - 6, by - 27, 12, 5);
      ctx.fillRect(bx - 7, by - 25, 2, 4);
      ctx.fillRect(bx + 5, by - 25, 2, 4);
      // Spiky crown tufts
      ctx.fillRect(bx - 4, by - 29, 3, 2);
      ctx.fillRect(bx + 1, by - 29, 3, 2);
      // Hair specular highlight & shadow
      ctx.fillStyle = hairLight;
      ctx.fillRect(bx - 4, by - 27, 6, 1);
      ctx.fillStyle = hairDark;
      ctx.fillRect(f > 0 ? bx - 6 : bx + 3, by - 26, 3, 4);
      // Headband accent pixel strip
      ctx.fillStyle = p.palette.accent;
      ctx.fillRect(bx - 5, by - 23, 10, 1);

      // Expressive 16-bit Eyes (white sclera + dark pupil)
      const eyeX = f > 0 ? bx + 0 : bx - 4;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(eyeX, by - 21, 2, 2);
      ctx.fillRect(eyeX + 3, by - 21, 2, 2);
      ctx.fillStyle = '#090c18';
      ctx.fillRect(eyeX + (f > 0 ? 1 : 0), by - 21, 1, 2);
      ctx.fillRect(eyeX + 3 + (f > 0 ? 1 : 0), by - 21, 1, 2);

      // Front Arm (Throw follow-through, Catch Guard, or Run Swing)
      if (p.throwAnim > 0) {
        ctx.fillStyle = '#090c18';
        ctx.fillRect(bx + (f > 0 ? 4 : -12), by - 15, 8, 5);
        ctx.fillStyle = skinBase;
        ctx.fillRect(bx + (f > 0 ? 5 : -11), by - 14, 6, 3);
      } else if (p.catchTimer > 0) {
        ctx.fillStyle = '#090c18';
        ctx.fillRect(bx + (f > 0 ? 3 : -10), by - 16, 7, 7);
        ctx.fillStyle = skinBase;
        ctx.fillRect(bx + (f > 0 ? 4 : -9), by - 15, 5, 5);

        // 16-bit Layered Directional Catch Shield Arc!
        const ang = Math.atan2(p.catchAimZ || 0, p.catchAimX || f);
        const sx = bx + Math.cos(ang) * 4;
        const sy = by - 12 + Math.sin(ang) * 3;
        ctx.fillStyle = 'rgba(255, 212, 71, 0.22)';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.arc(sx, sy, 12, ang - 1.15, ang + 1.15);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#ffd447';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, 12, ang - 1.15, ang + 1.15);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, 10, ang - 0.9, ang + 0.9);
        ctx.stroke();
      } else {
        const armY = by - 13 + Math.round(step * 1.5);
        ctx.fillStyle = '#090c18';
        ctx.fillRect(bx + (f > 0 ? 4 : -9), armY - 1, 5, 7);
        ctx.fillStyle = outfitBase;
        ctx.fillRect(bx + (f > 0 ? 5 : -8), armY, 3, 2);
        ctx.fillStyle = skinBase;
        ctx.fillRect(bx + (f > 0 ? 5 : -8), armY + 2, 3, 3);
      }
    }

    // Stun lightning sparks or frost chill tint
    if (p.stunTimer > 0) {
      ctx.fillStyle = '#38e8ff';
      ctx.fillRect(px - 8 + ((engine.frame * 3) % 16), py - 21, 2, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 6 + ((engine.frame * 5) % 12), py - 18, 2, 2);
    }
    if (p.slowTimer > 0) {
      ctx.fillStyle = 'rgba(103, 232, 249, 0.35)';
      ctx.fillRect(px - 6, py - 24, 12, 20);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(px - 5, py - 23, 2, 2);
      ctx.fillRect(px + 3, py - 14, 2, 2);
    }

    ctx.globalAlpha = 1;

    // Charge progress bar beneath character while holding Throw / Special / Ultimate!
    if (p.alive && p.chargeTimer >= 4) {
      const pct = Math.min(1, p.chargeTimer / PHYSICS.maxChargeFrames);
      const cw = 22;
      const cx = px - cw / 2;
      const cy = Math.round(p.z) + 5;
      ctx.fillStyle = '#090c18';
      ctx.fillRect(cx - 1, cy - 1, cw + 2, 5);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(cx, cy, cw, 3);
      ctx.fillStyle = pct >= 0.95 ? '#ffd447' : '#38e8ff';
      ctx.fillRect(cx, cy, Math.round(cw * pct), 3);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(cx, cy, Math.round(cw * pct), 1);
    }

    // Infielder mini HP bar + individual mini Special Bar above head
    if (p.role === ROLE.INFIELD) {
      const bw = 20;
      const bxBar = px - bw / 2;
      const byBar = py - 35;
      const pct = Math.max(0, p.hp / p.maxHp);
      const auraPct = Math.min(1, (p.aura || 0) / PHYSICS.maxAura);

      ctx.fillStyle = '#090c18';
      ctx.fillRect(bxBar - 1, byBar - 1, bw + 2, 7);
      ctx.fillStyle = '#291d2e';
      ctx.fillRect(bxBar, byBar, bw, 3);
      ctx.fillStyle = pct > 0.5 ? '#42f59b' : pct > 0.25 ? '#ffd447' : '#ff4769';
      ctx.fillRect(bxBar, byBar, Math.round(bw * pct), 3);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(bxBar, byBar, Math.round(bw * pct), 1);

      // Individual mini Aura / Special bar right below HP
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bxBar, byBar + 4, bw, 2);
      ctx.fillStyle = p.aura >= PHYSICS.ultCost ? '#ffd447' : p.aura >= PHYSICS.specialCost ? '#38e8ff' : '#64748b';
      ctx.fillRect(bxBar, byBar + 4, Math.round(bw * auraPct), 2);
    }

    // Human seat tag (P1..P8) or Active Player Marker Chevron
    if (p.seatLabel) {
      ctx.save();
      const ty = py - (p.role === ROLE.INFIELD ? 38 : 32);
      ctx.font = 'bold 6px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      if (mirror) {
        ctx.translate(px, ty);
        ctx.scale(-1, 1);
        ctx.fillStyle = '#090c18';
        ctx.fillText(p.seatLabel, 1, 1);
        ctx.fillStyle = isMyUnit ? '#ffd447' : p.team === TEAM.BLUE ? '#38e8ff' : '#ff4769';
        ctx.fillText(p.seatLabel, 0, 0);
      } else {
        ctx.fillStyle = '#090c18';
        ctx.fillText(p.seatLabel, px + 1, ty + 1);
        ctx.fillStyle = isMyUnit ? '#ffd447' : p.team === TEAM.BLUE ? '#38e8ff' : '#ff4769';
        ctx.fillText(p.seatLabel, px, ty);
      }
      ctx.restore();
    } else if (isMyUnit) {
      const bob = Math.round(Math.sin(engine.frame * 0.2) * 1.5);
      const cy = py - (p.role === ROLE.INFIELD ? 42 : 34) + bob;
      ctx.fillStyle = '#090c18';
      ctx.beginPath();
      ctx.moveTo(px, cy + 5);
      ctx.lineTo(px - 5, cy - 1);
      ctx.lineTo(px + 5, cy - 1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.team === TEAM.BLUE ? '#38e8ff' : '#ff4769';
      ctx.beginPath();
      ctx.moveTo(px, cy + 4);
      ctx.lineTo(px - 4, cy);
      ctx.lineTo(px + 4, cy);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawBall(ctx, ball, frame) {
    const bx = Math.round(ball.x);
    const by = Math.round(ball.z - ball.y);

    // 16-bit Ground Shadow
    const sScale = Math.max(0.35, 1 - ball.y / 90);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(bx, Math.round(ball.z), 6.5 * sScale, 3.2 * sScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Motion / Aura Trail
    for (let i = 0; i < ball.trail.length; i++) {
      const t = ball.trail[i];
      const frac = (i + 1) / ball.trail.length;
      ctx.fillStyle = ball.special ? ball.auraColor : '#ffd447';
      ctx.globalAlpha = frac * (ball.special ? 0.58 : 0.26);
      ctx.beginPath();
      ctx.arc(Math.round(t.x), Math.round(t.z - t.y), Math.max(2, (ball.special ? 7.5 : 4.5) * frac), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Special / Ultimate Aura Corona & Stylish Shapes
    if (ball.special) {
      const spec = getSpecialById(ball.special);
      const isPhantomVanish = spec.behavior === 'vanish' && ball.age > 6 && ball.age < 24;
      if (isPhantomVanish) ctx.globalAlpha = 0.2;

      const baseR = ball.isUlt ? 13 : 8;
      const pulse = baseR + Math.sin(frame * 0.6) * (ball.isUlt ? 3.5 : 2.2);
      ctx.fillStyle = ball.auraColor;
      ctx.globalAlpha = isPhantomVanish ? 0.14 : ball.isUlt ? 0.52 : 0.4;
      ctx.beginPath();
      ctx.arc(bx, by, pulse, 0, Math.PI * 2);
      ctx.fill();

      // Wide wave crescent arc
      if (spec.behavior === 'wide_wave') {
        ctx.strokeStyle = ball.auraColor;
        ctx.lineWidth = ball.isUlt ? 4 : 3;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(bx, by, ball.isUlt ? 18 : 14, -1.15, 1.15);
        ctx.stroke();
      }

      // 75% Ultimate orbiting double-ring energy aura!
      if (ball.isUlt) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.ellipse(bx, by, pulse + 4, 5, frame * 0.25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = ball.auraColor;
        ctx.beginPath();
        ctx.ellipse(bx, by, pulse + 4, 5, -frame * 0.25, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = isPhantomVanish ? 0.28 : 1;
    }

    // 16-bit Shaded 3-Tone Dodgeball
    const coreR = ball.isUlt ? 8 : 6;
    ctx.fillStyle = '#090c18';
    ctx.beginPath();
    ctx.arc(bx, by, coreR, 0, Math.PI * 2);
    ctx.fill();

    // Base sphere
    ctx.fillStyle = ball.special ? '#ffffff' : '#e11d48';
    ctx.beginPath();
    ctx.arc(bx, by, coreR - 1, 0, Math.PI * 2);
    ctx.fill();

    // Lower-right shadow crescent
    if (!ball.special) {
      ctx.fillStyle = '#9f1239';
      ctx.beginPath();
      ctx.arc(bx + 1, by + 1, coreR - 2, 0.2, Math.PI * 0.9);
      ctx.fill();
      // Rotating leather seam pixel
      const seamX = Math.round(Math.cos(frame * 0.35) * 2.2);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(bx + seamX - 1, by - 1, 2, 2);
    }

    // Bright upper-left specular highlight
    ctx.fillStyle = ball.special ? ball.auraColor : '#fde68a';
    ctx.fillRect(bx - 3, by - 3, 2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx - 3, by - 3, 1, 1);
    ctx.globalAlpha = 1;
  }

  _drawDecoyBall(ctx, d, color, frame) {
    const bx = Math.round(d.x);
    const by = Math.round(d.z - d.y);
    ctx.globalAlpha = 0.72 + Math.sin(frame * 0.5) * 0.15;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(bx, by, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  _drawVFX(ctx, vfx, mirror = false) {
    // Shockwave rings
    for (const r of vfx.rings) {
      if (!Number.isFinite(r.x) || !Number.isFinite(r.y) || !Number.isFinite(r.r) || r.r <= 0.2) continue;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, Math.min(1, r.life / r.maxLife));
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(Math.round(r.x), Math.round(r.y), r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Pixel particles
    for (const p of vfx.particles) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Floating pixel callouts (un-flipped when mirrored so text reads left-to-right!)
    ctx.font = 'bold 7px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    for (const t of vfx.texts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t.life / 12);
      const tx = Math.round(t.x);
      const ty = Math.round(t.y);
      if (mirror) {
        ctx.translate(tx, ty);
        ctx.scale(-1, 1);
        ctx.fillStyle = '#090c18';
        ctx.fillText(t.text, 1, 1);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, 0, 0);
      } else {
        ctx.fillStyle = '#090c18';
        ctx.fillText(t.text, tx + 1, ty + 1);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, tx, ty);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  _drawHUD(ctx, engine, mirror = false) {
    // 16-bit Beveled Metallic Arcade HUD Bar
    ctx.fillStyle = '#0a0e1d';
    ctx.fillRect(0, 0, CANVAS_W, 38);
    ctx.fillStyle = '#141c36';
    ctx.fillRect(0, 1, CANVAS_W, 35);
    ctx.fillStyle = '#2d3b6b';
    ctx.fillRect(0, 0, CANVAS_W, 1);
    ctx.fillStyle = '#475996';
    ctx.fillRect(0, 37, CANVAS_W, 2);
    ctx.fillStyle = '#060812';
    ctx.fillRect(0, 39, CANVAS_W, 1);

    const leftTeam = mirror ? TEAM.RED : TEAM.BLUE;
    const rightTeam = mirror ? TEAM.BLUE : TEAM.RED;

    this._drawTeamHUD(ctx, engine, leftTeam, 8, false);
    this._drawTeamHUD(ctx, engine, rightTeam, CANVAS_W - 8, true);

    // Center Beveled VS Plate
    ctx.fillStyle = '#0b1024';
    ctx.fillRect(CANVAS_W / 2 - 22, 3, 44, 32);
    ctx.strokeStyle = '#38467a';
    ctx.lineWidth = 1;
    ctx.strokeRect(CANVAS_W / 2 - 22, 3, 44, 32);

    ctx.fillStyle = '#ffd447';
    ctx.font = 'bold 8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('VS', CANVAS_W / 2, 16);

    // Alive counter
    const lAlive = engine.getTeamPlayers(leftTeam, true, true).length;
    const rAlive = engine.getTeamPlayers(rightTeam, true, true).length;
    ctx.fillStyle = '#cbd5f5';
    ctx.font = 'bold 7px "Press Start 2P", monospace';
    ctx.fillText(`${lAlive} - ${rAlive}`, CANVAS_W / 2, 30);
    ctx.textAlign = 'left';
  }

  _drawTeamHUD(ctx, engine, team, anchorX, alignRight) {
    const infield = engine.getTeamPlayers(team, true, false);
    const hpW = 46;
    const auraW = 62;

    infield.forEach((p, idx) => {
      const y = 4 + idx * 8;
      const hpX = alignRight ? anchorX - hpW : anchorX;

      // Beveled Fighter HP bar
      ctx.fillStyle = '#090c18';
      ctx.fillRect(hpX - 1, y - 1, hpW + 2, 7);
      ctx.fillStyle = '#1d2647';
      ctx.fillRect(hpX, y, hpW, 5);
      const pct = Math.max(0, p.hp / p.maxHp);
      const fillW = Math.round(hpW * pct);
      const fillX = alignRight ? hpX + hpW - fillW : hpX;
      ctx.fillStyle = !p.alive ? '#475569' : team === TEAM.BLUE ? '#38e8ff' : '#ff4769';
      ctx.fillRect(fillX, y, fillW, 5);
      if (p.alive && fillW > 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(fillX, y, fillW, 1);
      }

      // Fighter short name
      ctx.font = '6px "Press Start 2P", monospace';
      ctx.fillStyle = p.alive ? '#f1f5ff' : '#64748b';
      ctx.textAlign = alignRight ? 'right' : 'left';
      const nameX = alignRight ? hpX - 4 : hpX + hpW + 4;
      ctx.fillText(p.name.slice(0, 5), nameX, y + 5);

      // Individual Fighter Special / Aura Bar right beside their name!
      const auraX = alignRight ? anchorX - 96 - auraW : anchorX + 96;
      const aura = p.aura || 0;
      const auraPct = Math.min(1, aura / PHYSICS.maxAura);
      const ready = aura >= PHYSICS.specialCost;
      const ultReady = aura >= PHYSICS.ultCost;

      ctx.fillStyle = '#090c18';
      ctx.fillRect(auraX - 1, y - 1, auraW + 2, 7);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(auraX, y, auraW, 5);
      if (p.alive) {
        const aw = Math.round(auraW * auraPct);
        const ax = alignRight ? auraX + auraW - aw : auraX;
        ctx.fillStyle = ultReady ? '#ffd447' : ready ? '#42f59b' : '#64748b';
        ctx.fillRect(ax, y, aw, 5);
        if (aw > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(ax, y, aw, 1);
        }
      }

      // 25% & 75% threshold ticks on each fighter's bar
      ctx.fillStyle = '#ffffff';
      const t25 = alignRight ? auraX + Math.round(auraW * 0.75) : auraX + Math.round(auraW * 0.25);
      const t75 = alignRight ? auraX + Math.round(auraW * 0.25) : auraX + Math.round(auraW * 0.75);
      ctx.fillRect(t25, y, 1, 5);
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(t75, y, 1, 5);
    });
    ctx.textAlign = 'left';
  }
}
