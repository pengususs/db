import { CANVAS_W, CANVAS_H, COURT, PHYSICS, TEAM, ROLE } from './constants.js?v=12';
import { getSpecialById } from './specials.js?v=12';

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

    // Mirror world horizontally for Online Guest so both players play Left -> Right!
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
    // Deep stadium wall
    ctx.fillStyle = '#11162b';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Upper stadium tiers
    ctx.fillStyle = '#182040';
    ctx.fillRect(0, 38, CANVAS_W, 50);

    // Pixel crowd silhouettes subtly bobbing
    for (let x = 8; x < CANVAS_W; x += 12) {
      const bob = Math.floor(Math.sin(frame * 0.08 + x * 0.3) * 1.2);
      ctx.fillStyle = x % 24 === 0 ? '#2a3769' : '#232e59';
      ctx.fillRect(x, 54 + bob, 8, 12);
      ctx.fillStyle = x % 36 === 0 ? '#38e8ff' : x % 24 === 0 ? '#ff4769' : '#50619e';
      ctx.fillRect(x + 2, 50 + bob, 4, 4);
    }

    // Arena banner wall
    ctx.fillStyle = '#1e2952';
    ctx.fillRect(0, 68, CANVAS_W, 20);
    ctx.fillStyle = '#384880';
    ctx.fillRect(0, 68, CANVAS_W, 2);
    ctx.fillRect(0, 86, CANVAS_W, 2);

    // Glowing arena trim lights
    for (let x = 20; x < CANVAS_W; x += 48) {
      ctx.fillStyle = x < CANVAS_W / 2 ? '#38e8ff' : '#ff4769';
      ctx.fillRect(x, 75, 18, 4);
    }

    // Outer gym floor apron (where outfielders run)
    ctx.fillStyle = '#1c243d';
    ctx.fillRect(0, 88, CANVAS_W, CANVAS_H - 88);
  }

  _drawCourt(ctx, engine) {
    // Main hardwood court surface
    const x0 = COURT.left;
    const x1 = COURT.right;
    const y0 = COURT.topZ;
    const y1 = COURT.bottomZ;
    const w = x1 - x0;
    const h = y1 - y0;

    // Court drop shadow
    ctx.fillStyle = '#0e1324';
    ctx.fillRect(x0 - 4, y0 + 4, w + 8, h + 4);

    // Alternating wood planks
    for (let y = y0; y < y1; y += 8) {
      ctx.fillStyle = ((y - y0) / 8) % 2 === 0 ? '#c98a4b' : '#be7f42';
      ctx.fillRect(x0, y, w, 8);
    }

    // Subtle team side tint
    ctx.fillStyle = 'rgba(56, 232, 255, 0.08)';
    ctx.fillRect(x0, y0, w / 2, h);
    ctx.fillStyle = 'rgba(255, 71, 105, 0.08)';
    ctx.fillRect(COURT.midX, y0, w / 2, h);

    // Outfield lane markers (so players clearly see where outfielders roam)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(COURT.outLeftX - 8, COURT.outTopZ - 6, COURT.outRightX - COURT.outLeftX + 16, COURT.outBottomZ - COURT.outTopZ + 12);

    // Crisp white court boundary lines
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, y0, w, h);

    // Center dividing line
    ctx.beginPath();
    ctx.moveTo(COURT.midX, y0);
    ctx.lineTo(COURT.midX, y1);
    ctx.stroke();

    // Center court circle emblem
    ctx.beginPath();
    ctx.ellipse(COURT.midX, (y0 + y1) / 2, 22, 14, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.stroke();

    // Pulsing center core when any fighter on the court has 75% Ultimate ready
    const anyUltReady = engine.players.some((u) => u.alive && u.role === ROLE.INFIELD && u.aura >= PHYSICS.ultCost);
    if (anyUltReady) {
      const pulse = 0.25 + Math.sin(engine.frame * 0.15) * 0.15;
      ctx.fillStyle = `rgba(255, 212, 71, ${pulse})`;
      ctx.beginPath();
      ctx.ellipse(COURT.midX, (y0 + y1) / 2, 16, 10, 0, 0, Math.PI * 2);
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
    ctx.strokeStyle = qcfReady ? '#ffd447' : color;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = qcfReady ? 0.95 : 0.7;
    const r = qcfReady ? 8 : 6;
    ctx.beginPath();
    ctx.arc(rx, rz, r, 0, Math.PI * 2);
    ctx.stroke();
    // Crosshair ticks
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

    // Ground shadow
    const shadowScale = Math.max(0.45, 1 - p.y / 80);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(px, Math.round(p.z), 9 * shadowScale, 4 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Active / Human player ground ring
    if (p.alive && (isMyUnit || p.seatLabel)) {
      ctx.strokeStyle = isMyUnit ? '#ffd447' : p.team === TEAM.BLUE ? '#38e8ff' : '#ff4769';
      ctx.lineWidth = isMyUnit ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.ellipse(px, Math.round(p.z), isMyUnit ? 11.5 : 10, isMyUnit ? 5.2 : 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Aura glow behind character when THIS fighter has Special (25%) or Ultimate (75%) ready
    if (p.alive && p.role === ROLE.INFIELD && p.aura >= PHYSICS.specialCost) {
      const ultReady = p.aura >= PHYSICS.ultCost;
      const pulse = 1 + Math.sin(engine.frame * (ultReady ? 0.35 : 0.22) + p.id) * 0.2;
      ctx.fillStyle = ultReady ? '#ffd447' : p.auraColor;
      ctx.globalAlpha = ultReady ? 0.32 : 0.15;
      ctx.beginPath();
      ctx.ellipse(px, py - 11, (ultReady ? 12 : 10) * pulse, (ultReady ? 16 : 14) * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // KO'd lying down sprite (fades out after koTimer)
    if (!p.alive) {
      ctx.globalAlpha = p.koTimer > 0 ? 0.85 : 0.25;
      ctx.fillStyle = p.palette.outfit;
      ctx.fillRect(px - 10, py - 5, 18, 6);
      ctx.fillStyle = p.palette.skin;
      ctx.fillRect(px + (p.facing > 0 ? -12 : 6), py - 6, 6, 6);
      // Spinning dizzy stars
      const starX = px + Math.cos(engine.frame * 0.2) * 8;
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(Math.round(starX), py - 12, 3, 3);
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

    // Athletic horizontal Dive pose!
    if (p.diveTimer > 0) {
      const hasIFrames = p.diveTimer >= 10 && p.diveTimer <= 16;
      if (hasIFrames) ctx.globalAlpha = 0.85;
      // Stretched horizontal torso
      ctx.fillStyle = '#090c18';
      ctx.fillRect(px - 10, py - 11, 20, 9);
      ctx.fillStyle = hasIFrames ? '#ffffff' : p.palette.outfit;
      ctx.fillRect(px - 9, py - 10, 18, 7);
      ctx.fillStyle = p.palette.accent;
      ctx.fillRect(px - 3, py - 10, 5, 7);
      // Head leading forward
      const headX = f > 0 ? px + 5 : px - 13;
      ctx.fillStyle = '#090c18';
      ctx.fillRect(headX, py - 14, 9, 9);
      ctx.fillStyle = p.palette.skin;
      ctx.fillRect(headX + 1, py - 13, 7, 7);
      ctx.fillStyle = p.palette.hair;
      ctx.fillRect(headX, py - 15, 9, 4);
      // Stretched reaching arms
      ctx.fillStyle = p.palette.skin;
      ctx.fillRect(f > 0 ? px + 11 : px - 16, py - 9, 5, 3);
      ctx.globalAlpha = 1;
    } else {
      // Legs / Shoes
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px - 5 + Math.round(step * 2), py - 4, 4, 4);
      ctx.fillRect(px + 1 - Math.round(step * 2), py - 4, 4, 4);

      // Torso / Jersey
      ctx.fillStyle = '#090c18'; // crisp pixel outline
      ctx.fillRect(px - 7, py - 15, 14, 12);
      ctx.fillStyle = p.hurtTimer > 0 ? '#ffffff' : p.palette.outfit;
      ctx.fillRect(px - 6, py - 14, 12, 10);

      // Jersey accent stripe
      ctx.fillStyle = p.palette.accent;
      ctx.fillRect(px - 6, py - 10, 12, 2);

      // Head
      ctx.fillStyle = '#090c18';
      ctx.fillRect(px - 6, py - 24, 12, 10);
      ctx.fillStyle = p.palette.skin;
      ctx.fillRect(px - 5, py - 23, 10, 8);

      // Spiky Hair
      ctx.fillStyle = p.palette.hair;
      ctx.fillRect(px - 6, py - 26, 12, 5);
      ctx.fillRect(px - 7, py - 24, 3, 4);
      ctx.fillRect(px + 4, py - 24, 3, 4);

      // Eyes
      ctx.fillStyle = '#090c18';
      const eyeX = f > 0 ? px + 1 : px - 4;
      ctx.fillRect(eyeX, py - 20, 2, 2);
      ctx.fillRect(eyeX + (f > 0 ? 3 : -3), py - 20, 1, 2);

      // Arms (Throw extension or Catch Guard stance)
      ctx.fillStyle = p.palette.skin;
      if (p.throwAnim > 0) {
        ctx.fillRect(px + (f > 0 ? 5 : -11), py - 14, 6, 3);
      } else if (p.catchTimer > 0) {
        ctx.fillRect(px + (f > 0 ? 4 : -9), py - 15, 5, 5);
        // Glowing Directional Catch Shield Arc aimed along (catchAimX, catchAimZ)!
        const ang = Math.atan2(p.catchAimZ || 0, p.catchAimX || f);
        ctx.strokeStyle = '#ffd447';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px + Math.cos(ang) * 4, py - 12 + Math.sin(ang) * 3, 11, ang - 1.15, ang + 1.15);
        ctx.stroke();
      } else {
        ctx.fillRect(px + (f > 0 ? 5 : -8), py - 12, 3, 5);
      }
    }

    // Stun lightning sparks or frost chill tint
    if (p.stunTimer > 0) {
      ctx.fillStyle = '#38e8ff';
      ctx.fillRect(px - 8 + ((engine.frame * 3) % 16), py - 20, 2, 4);
    }
    if (p.slowTimer > 0) {
      ctx.fillStyle = 'rgba(103, 232, 249, 0.35)';
      ctx.fillRect(px - 6, py - 24, 12, 20);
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
    }

    // Infielder mini HP bar + individual mini Special Bar above head
    if (p.role === ROLE.INFIELD) {
      const bw = 20;
      const bx = px - bw / 2;
      const by = py - 33;
      const pct = Math.max(0, p.hp / p.maxHp);
      const auraPct = Math.min(1, (p.aura || 0) / PHYSICS.maxAura);

      // HP bar
      ctx.fillStyle = '#090c18';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
      ctx.fillStyle = '#291d2e';
      ctx.fillRect(bx, by, bw, 3);
      ctx.fillStyle = pct > 0.5 ? '#42f59b' : pct > 0.25 ? '#ffd447' : '#ff4769';
      ctx.fillRect(bx, by, Math.round(bw * pct), 3);

      // Individual mini Aura / Special bar right below HP
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx, by + 4, bw, 2);
      ctx.fillStyle = p.aura >= PHYSICS.ultCost ? '#ffd447' : p.aura >= PHYSICS.specialCost ? '#38e8ff' : '#64748b';
      ctx.fillRect(bx, by + 4, Math.round(bw * auraPct), 2);
    }

    // Human seat tag (P1..P8) or Active Player Marker Chevron
    if (p.seatLabel) {
      ctx.save();
      const ty = py - (p.role === ROLE.INFIELD ? 35 : 30);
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
      const cy = py - (p.role === ROLE.INFIELD ? 38 : 32) + bob;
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

    // Ball ground shadow
    const sScale = Math.max(0.35, 1 - ball.y / 90);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(bx, Math.round(ball.z), 6 * sScale, 3 * sScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Motion / Aura Trail
    for (let i = 0; i < ball.trail.length; i++) {
      const t = ball.trail[i];
      const frac = (i + 1) / ball.trail.length;
      ctx.fillStyle = ball.special ? ball.auraColor : '#ffffff';
      ctx.globalAlpha = frac * (ball.special ? 0.55 : 0.25);
      ctx.beginPath();
      ctx.arc(Math.round(t.x), Math.round(t.z - t.y), Math.max(2, (ball.special ? 7 : 4.5) * frac), 0, Math.PI * 2);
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
      ctx.globalAlpha = isPhantomVanish ? 0.14 : ball.isUlt ? 0.55 : 0.42;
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

    // Core dodgeball (larger glowing core for 75% Ultimates!)
    const coreR = ball.isUlt ? 8 : 6;
    ctx.fillStyle = '#090c18';
    ctx.beginPath();
    ctx.arc(bx, by, coreR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = ball.special ? '#ffffff' : '#ff5252';
    ctx.beginPath();
    ctx.arc(bx, by, coreR - 1, 0, Math.PI * 2);
    ctx.fill();

    // Specular highlight pixel
    ctx.fillStyle = ball.special ? ball.auraColor : '#ffd447';
    ctx.fillRect(bx - 3, by - 3, 2, 2);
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
    // Dark top arcade HUD bar
    ctx.fillStyle = 'rgba(9, 12, 24, 0.9)';
    ctx.fillRect(0, 0, CANVAS_W, 38);
    ctx.fillStyle = '#38467a';
    ctx.fillRect(0, 38, CANVAS_W, 2);

    const leftTeam = mirror ? TEAM.RED : TEAM.BLUE;
    const rightTeam = mirror ? TEAM.BLUE : TEAM.RED;

    this._drawTeamHUD(ctx, engine, leftTeam, 8, false);
    this._drawTeamHUD(ctx, engine, rightTeam, CANVAS_W - 8, true);

    // Center VS badge
    ctx.fillStyle = '#ffd447';
    ctx.font = 'bold 8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('VS', CANVAS_W / 2, 16);

    // Alive counter
    const lAlive = engine.getTeamPlayers(leftTeam, true, true).length;
    const rAlive = engine.getTeamPlayers(rightTeam, true, true).length;
    ctx.fillStyle = '#9aa7cf';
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

      // Fighter HP bar
      ctx.fillStyle = '#1d2647';
      ctx.fillRect(hpX, y, hpW, 5);
      const pct = Math.max(0, p.hp / p.maxHp);
      ctx.fillStyle = !p.alive ? '#475569' : team === TEAM.BLUE ? '#38e8ff' : '#ff4769';
      ctx.fillRect(alignRight ? hpX + hpW - Math.round(hpW * pct) : hpX, y, Math.round(hpW * pct), 5);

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

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(auraX - 1, y - 1, auraW + 2, 7);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(auraX, y, auraW, 5);
      if (p.alive) {
        ctx.fillStyle = ultReady ? '#ffd447' : ready ? '#42f59b' : '#64748b';
        ctx.fillRect(alignRight ? auraX + auraW - Math.round(auraW * auraPct) : auraX, y, Math.round(auraW * auraPct), 5);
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
