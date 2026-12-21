import { COURT, PHYSICS, TEAM, ROLE } from './constants.js';
import { getFighterById, OUTFIELDER_TEMPLATE, DEFAULT_BLUE_TEAM, DEFAULT_RED_TEAM } from './roster.js';
import { sound } from './audio.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function dist2D(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

export class DodgeballEngine {
  constructor(vfx, onEvent = null) {
    this.vfx = vfx;
    this.onEvent = onEvent; // optional callback for network SFX/VFX broadcast
    this.reset(DEFAULT_BLUE_TEAM, DEFAULT_RED_TEAM);
  }

  emitEvent(type, payload = {}) {
    if (type === 'sfx') sound.play(payload.name);
    if (type === 'burst') this.vfx.spawnBurst(payload.x, payload.y, payload.color, payload.count, payload.speed, payload.size);
    if (type === 'ring') this.vfx.spawnRing(payload.x, payload.y, payload.color, payload.maxR, payload.life);
    if (type === 'text') this.vfx.spawnText(payload.x, payload.y, payload.text, payload.color, payload.life);
    if (type === 'shake') this.vfx.addShake(payload.amount);
    if (type === 'flash') this.vfx.addFlash(payload.color, payload.frames);
    if (this.onEvent) this.onEvent({ type, payload });
  }

  reset(blueIds = DEFAULT_BLUE_TEAM, redIds = DEFAULT_RED_TEAM) {
    this.frame = 0;
    this.hitStop = 0;
    this.winner = null;
    this.blueTeamIds = [...blueIds];
    this.redTeamIds = [...redIds];

    this.aura = [25, 25]; // Team Aura meter (0..100), earned through combat & catches
    this.passCombo = [0, 0];
    this.stats = {
      throws: [0, 0],
      catches: [0, 0],
      specials: [0, 0],
      damage: [0, 0],
    };

    this.players = [];
    this._spawnTeam(TEAM.BLUE, blueIds);
    this._spawnTeam(TEAM.RED, redIds);

    // Default single-player active IDs (used when a team has 1 human controlling the whole team)
    this.activeId = [this.players[0].id, this.players[7].id];
    // Multi-seat map: seatKey -> playerId (for 4v4 online where each human owns a specific infielder)
    this.seatToPlayerId = {};

    this.ball = {
      x: COURT.midX,
      z: (COURT.topZ + COURT.bottomZ) * 0.5,
      y: 44,
      vx: 0,
      vz: 0,
      vy: 0,
      holderId: null,
      throwerId: null,
      team: -1,
      state: 'loose', // 'held' | 'thrown' | 'pass' | 'loose'
      passTargetId: null,
      damage: 0,
      knockback: 0,
      special: null, // null | specialId
      overdrive: false,
      auraColor: '#ffffff',
      age: 0,
      bounced: false,
      snapDone: false,
      curveDir: 1,
      hoverTimer: 0,
      targetX: 0,
      targetZ: 0,
      trail: [],
      decoys: [],
    };
  }

  _spawnTeam(team, fighterIds) {
    const isBlue = team === TEAM.BLUE;
    const baseIdx = isBlue ? 0 : 7;
    const facing = isBlue ? 1 : -1;

    // 4 Infielders in a crisp diamond formation
    const infieldPositions = isBlue
      ? [
          { x: 174, z: 150 },
          { x: 174, z: 198 },
          { x: 108, z: 134 },
          { x: 108, z: 214 },
        ]
      : [
          { x: 306, z: 150 },
          { x: 306, z: 198 },
          { x: 372, z: 134 },
          { x: 372, z: 214 },
        ];

    const ids4 = [...fighterIds];
    while (ids4.length < 4) {
      ids4.push(DEFAULT_BLUE_TEAM[ids4.length % DEFAULT_BLUE_TEAM.length]);
    }

    ids4.slice(0, 4).forEach((fid, i) => {
      const f = getFighterById(fid);
      this.players.push({
        id: baseIdx + i,
        team,
        role: ROLE.INFIELD,
        slot: i,
        seatLabel: '', // e.g., 'P1', 'P2' when owned by a human player
        fighterId: f.id,
        name: f.name,
        style: f.style,
        specialName: f.specialName,
        specialId: f.specialId,
        auraColor: f.auraColor,
        palette: f.palette,
        x: infieldPositions[i].x,
        z: infieldPositions[i].z,
        y: 0,
        vx: 0,
        vz: 0,
        vy: 0,
        facing,
        hp: f.hp,
        maxHp: f.hp,
        speed: f.speed,
        power: f.power,
        catchBonus: f.catchBonus,
        alive: true,
        dashTimer: 0,
        dashJump: false,
        comboWindow: 0,
        catchTimer: 0,
        catchAimX: facing,
        catchAimZ: 0,
        catchCooldown: 0,
        throwAnim: 0,
        hurtTimer: 0,
        stunTimer: 0,
        slowTimer: 0,
        koTimer: 0,
        invulnTimer: 0,
        animFrame: 0,
        homeX: infieldPositions[i].x,
        homeZ: infieldPositions[i].z,
      });
    });

    // 3 Outfielders positioned around the enemy court sidelines
    const outConfigs = isBlue
      ? [
          { role: ROLE.OUT_TOP, x: 338, z: COURT.outTopZ, facing: 1 },
          { role: ROLE.OUT_BOTTOM, x: 338, z: COURT.outBottomZ, facing: 1 },
          { role: ROLE.OUT_BACK, x: COURT.outRightX, z: 174, facing: -1 },
        ]
      : [
          { role: ROLE.OUT_TOP, x: 142, z: COURT.outTopZ, facing: -1 },
          { role: ROLE.OUT_BOTTOM, x: 142, z: COURT.outBottomZ, facing: -1 },
          { role: ROLE.OUT_BACK, x: COURT.outLeftX, z: 174, facing: 1 },
        ];

    outConfigs.forEach((cfg, i) => {
      const t = OUTFIELDER_TEMPLATE;
      this.players.push({
        id: baseIdx + 4 + i,
        team,
        role: cfg.role,
        slot: 4 + i,
        seatLabel: '',
        fighterId: t.id,
        name: isBlue ? `B-OUT${i + 1}` : `R-OUT${i + 1}`,
        style: t.style,
        specialName: t.specialName,
        specialId: 'meteor_rock',
        auraColor: isBlue ? '#38e8ff' : '#ff4769',
        palette: {
          hair: isBlue ? '#1e3a8a' : '#7f1d1d',
          skin: t.palette.skin,
          outfit: isBlue ? '#1d4ed8' : '#b91c1c',
          accent: isBlue ? '#38e8ff' : '#fbbf24',
        },
        x: cfg.x,
        z: cfg.z,
        y: 0,
        vx: 0,
        vz: 0,
        vy: 0,
        facing: cfg.facing,
        hp: 999,
        maxHp: 999,
        speed: t.speed,
        power: t.power,
        catchBonus: t.catchBonus,
        alive: true,
        dashTimer: 0,
        dashJump: false,
        comboWindow: 0,
        catchTimer: 0,
        catchAimX: cfg.facing,
        catchAimZ: 0,
        catchCooldown: 0,
        throwAnim: 0,
        hurtTimer: 0,
        stunTimer: 0,
        slowTimer: 0,
        koTimer: 0,
        invulnTimer: 0,
        animFrame: 0,
        homeX: cfg.x,
        homeZ: cfg.z,
      });
    });
  }

  getPlayer(id) {
    return this.players[id] || null;
  }

  getTeamPlayers(team, onlyInfield = false, onlyAlive = true) {
    return this.players.filter(
      (p) =>
        p.team === team &&
        (!onlyInfield || p.role === ROLE.INFIELD) &&
        (!onlyAlive || p.alive)
    );
  }

  // Configure human seat labels for 4v4 (array of { team, slot, label })
  setHumanSeats(seats = []) {
    for (const p of this.players) p.seatLabel = '';
    for (const s of seats) {
      const baseIdx = s.team === TEAM.BLUE ? 0 : 7;
      const p = this.players[baseIdx + s.slot];
      if (p) p.seatLabel = s.label || '';
    }
  }

  // Multi-seat step: unitInputs is a Map<playerId, InputObject>, aiController fills all other units
  stepMulti(unitInputs, aiController) {
    this.vfx.update();

    if (this.hitStop > 0) {
      this.hitStop--;
      return;
    }

    this.frame++;
    if (this.winner !== null) return;

    this._ensureValidActive(TEAM.BLUE);
    this._ensureValidActive(TEAM.RED);

    // Apply human controls for every unit in unitInputs; AI controls all other units!
    for (const p of this.players) {
      if (unitInputs.has(p.id)) {
        this._applyControlToUnit(p, unitInputs.get(p.id), false);
      } else if (aiController && (p.role === ROLE.INFIELD || this.ball.holderId === p.id)) {
        const aiInp = aiController.getInputForUnit(this, p);
        this._applyControlToUnit(p, aiInp, false);
      } else {
        this._updateTeammateAI(p);
      }
      this._updatePlayerPhysics(p);
    }

    this._updateBall();

    const blueAlive = this.getTeamPlayers(TEAM.BLUE, true, true).length;
    const redAlive = this.getTeamPlayers(TEAM.RED, true, true).length;
    if (blueAlive === 0) {
      this.winner = TEAM.RED;
      this.emitEvent('sfx', { name: 'win' });
    } else if (redAlive === 0) {
      this.winner = TEAM.BLUE;
      this.emitEvent('sfx', { name: 'win' });
    }
  }

  step(inputP1, inputP2, aiController = null) {
    this.vfx.update();

    if (this.hitStop > 0) {
      this.hitStop--;
      return;
    }

    this.frame++;
    if (this.winner !== null) return;

    this._ensureValidActive(TEAM.BLUE);
    this._ensureValidActive(TEAM.RED);

    // Apply player controls to active units (with Q/E switching enabled!)
    const p1Unit = this.getPlayer(this.activeId[TEAM.BLUE]);
    const p2Unit = this.getPlayer(this.activeId[TEAM.RED]);
    if (p1Unit) this._applyControlToUnit(p1Unit, inputP1, true);
    if (p2Unit) this._applyControlToUnit(p2Unit, inputP2, true);

    // Update all other teammates (AI or formation)
    for (const p of this.players) {
      if (p.id !== this.activeId[p.team]) {
        if (aiController && p.role === ROLE.INFIELD && p.team === TEAM.RED) {
          const aiInp = aiController.getInputForUnit(this, p);
          this._applyControlToUnit(p, aiInp, false);
        } else {
          this._updateTeammateAI(p);
        }
      }
      this._updatePlayerPhysics(p);
    }

    this._updateBall();

    const blueAlive = this.getTeamPlayers(TEAM.BLUE, true, true).length;
    const redAlive = this.getTeamPlayers(TEAM.RED, true, true).length;
    if (blueAlive === 0) {
      this.winner = TEAM.RED;
      this.emitEvent('sfx', { name: 'win' });
    } else if (redAlive === 0) {
      this.winner = TEAM.BLUE;
      this.emitEvent('sfx', { name: 'win' });
    }
  }

  _ensureValidActive(team) {
    const cur = this.getPlayer(this.activeId[team]);
    const ballHolder = this.ball.holderId !== null ? this.getPlayer(this.ball.holderId) : null;

    if (ballHolder && ballHolder.team === team) {
      this.activeId[team] = ballHolder.id;
      return;
    }

    if (!cur || !cur.alive || (cur.role !== ROLE.INFIELD && (!ballHolder || ballHolder.team !== team))) {
      const aliveInfield = this.getTeamPlayers(team, true, true);
      if (aliveInfield.length > 0) {
        this.activeId[team] = aliveInfield[0].id;
      }
    }
  }

  _applyControlToUnit(p, inp, allowTeamSwitch = true) {
    if (!p || !p.alive || !inp) return;
    const team = p.team;
    const hasBall = this.ball.holderId === p.id;

    // Switch active infielder when not holding the ball (in 1-human-per-team modes)
    if (allowTeamSwitch && (inp.switchPressed || inp.passPressed) && !hasBall) {
      const alive = this.getTeamPlayers(team, true, true);
      if (alive.length > 1) {
        const idx = alive.findIndex((u) => u.id === p.id);
        this.activeId[team] = alive[(idx + 1) % alive.length].id;
        this.emitEvent('sfx', { name: 'ui' });
      }
    }

    if (p.hurtTimer > 0 || p.stunTimer > 0) return;

    // Fighting-game 3-step combo (S -> D -> W) arms the Special window!
    const forwardDir = team === TEAM.BLUE ? 1 : -1;
    if (inp.qcfDir === forwardDir) {
      p.comboWindow = 24;
    }

    // Dash trigger (Shift)
    if (inp.dashPressed && p.dashTimer <= 0 && p.y === 0) {
      p.dashTimer = PHYSICS.dashDuration;
      this.vfx.spawnBurst(p.x, p.z, p.auraColor, 5, 1.6, 2);
    }

    // Movement (chilled players move at 55% speed)
    const slowMult = p.slowTimer > 0 ? 0.55 : 1;
    const spd = p.speed * slowMult * (p.dashTimer > 0 ? PHYSICS.dashBoost : 1);
    const len = Math.hypot(inp.dx, inp.dz);
    const nx = len > 0 ? inp.dx / len : 0;
    const nz = len > 0 ? inp.dz / len : 0;

    if (p.role === ROLE.INFIELD) {
      p.vx = nx * spd;
      p.vz = nz * spd * 0.78;
      if (inp.hasAim) {
        p.facing = inp.aimX >= p.x ? 1 : -1;
      } else if (nx !== 0) {
        p.facing = nx > 0 ? 1 : -1;
      }
    } else if (p.role === ROLE.OUT_TOP || p.role === ROLE.OUT_BOTTOM) {
      p.vx = nx * spd;
      p.vz = 0;
      p.facing = inp.hasAim
        ? inp.aimX >= p.x ? 1 : -1
        : p.team === TEAM.BLUE ? (p.x > COURT.midX + 90 ? -1 : 1) : (p.x < COURT.midX - 90 ? 1 : -1);
    } else if (p.role === ROLE.OUT_BACK) {
      p.vx = 0;
      p.vz = nz * spd * 0.85;
      p.facing = p.team === TEAM.BLUE ? -1 : 1;
    }

    // Jump (Space)
    if (inp.jumpPressed && p.y === 0 && p.role === ROLE.INFIELD) {
      p.vy = PHYSICS.jumpVel;
      p.dashJump = p.dashTimer > 0;
      this.emitEvent('sfx', { name: 'jump' });
    }

    // Actions with ball
    if (hasBall) {
      const canSpecial = this.aura[team] >= PHYSICS.specialCost;
      const comboTriggered = p.comboWindow > 0 || Boolean(inp.specialPressed);

      if ((inp.throwPressed && canSpecial && comboTriggered) || (inp.specialPressed && canSpecial)) {
        p.comboWindow = 0;
        p.dashJump = false;
        this._throwBall(p, true, inp);
      } else if (inp.throwPressed) {
        this._throwBall(p, false, inp);
      } else if (inp.passPressed) {
        this._passBall(p, inp.dx, inp.dz);
      }
    } else {
      // Left Click (or Right Click) triggers Directional Catch aimed toward your cursor!
      if ((inp.throwPressed || inp.catchPressed) && p.catchCooldown <= 0) {
        p.catchTimer = PHYSICS.catchWindowNormal + p.catchBonus;
        p.catchCooldown = p.catchTimer + PHYSICS.catchRecovery;
        if (inp.hasAim) {
          const adx = inp.aimX - p.x;
          const adz = inp.aimZ - p.z;
          const alen = Math.hypot(adx, adz) || 1;
          p.catchAimX = adx / alen;
          p.catchAimZ = adz / alen;
          p.facing = p.catchAimX >= 0 ? 1 : -1;
        } else {
          p.catchAimX = p.facing;
          p.catchAimZ = 0;
        }
        this.emitEvent('sfx', { name: 'ui' });
      }
    }
  }

  _updateTeammateAI(p) {
    if (!p.alive || p.hurtTimer > 0 || p.stunTimer > 0) return;

    const ball = this.ball;
    if (p.role === ROLE.INFIELD) {
      // If a hostile ball is flying near this teammate, try to dodge or brace!
      if (ball.state === 'thrown' && ball.team !== p.team) {
        const d = dist2D(p.x, p.z, ball.x, ball.z);
        if (d < 55) {
          // Move away slightly from the ball's Z lane
          const dz = p.z >= ball.z ? 1 : -1;
          p.vz = dz * p.speed * 0.65;
          p.vx = (p.team === TEAM.BLUE ? -1 : 1) * p.speed * 0.35;
          return;
        }
      }

      // Otherwise softly hold formation relative to active player & ball
      const targetX = p.homeX + (ball.x - COURT.midX) * 0.08;
      const targetZ = p.homeZ + (ball.z - 174) * 0.18;
      const dx = targetX - p.x;
      const dz = targetZ - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 6) {
        p.vx = (dx / d) * p.speed * 0.58;
        p.vz = (dz / d) * p.speed * 0.52;
      } else {
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.facing = p.team === TEAM.BLUE ? 1 : -1;
    } else if (p.role === ROLE.OUT_TOP || p.role === ROLE.OUT_BOTTOM) {
      // Patrol along enemy sideline tracking the ball X
      const minX = p.team === TEAM.BLUE ? COURT.midX + 16 : COURT.left + 12;
      const maxX = p.team === TEAM.BLUE ? COURT.right - 12 : COURT.midX - 16;
      const tx = clamp(ball.x, minX, maxX);
      const dx = tx - p.x;
      p.vx = Math.abs(dx) > 4 ? Math.sign(dx) * p.speed * 0.8 : 0;
      p.vz = 0;
      p.facing = p.team === TEAM.BLUE ? -1 : 1;
    } else if (p.role === ROLE.OUT_BACK) {
      const tz = clamp(ball.z, COURT.topZ + 10, COURT.bottomZ - 10);
      const dz = tz - p.z;
      p.vz = Math.abs(dz) > 4 ? Math.sign(dz) * p.speed * 0.8 : 0;
      p.vx = 0;
      p.facing = p.team === TEAM.BLUE ? -1 : 1;
    }
  }

  _updatePlayerPhysics(p) {
    if (!p.alive) {
      if (p.koTimer > 0) p.koTimer--;
      p.x += p.vx;
      p.z += p.vz;
      p.vx *= 0.9;
      p.vz *= 0.9;
      if (p.y > 0 || p.vy > 0) {
        p.y += p.vy;
        p.vy -= PHYSICS.gravity;
        if (p.y < 0) {
          p.y = 0;
          p.vy = 0;
        }
      }
      return;
    }

    if (p.dashTimer > 0) p.dashTimer--;
    if (p.comboWindow > 0) p.comboWindow--;
    if (p.catchTimer > 0) p.catchTimer--;
    if (p.catchCooldown > 0) p.catchCooldown--;
    if (p.throwAnim > 0) p.throwAnim--;
    if (p.hurtTimer > 0) {
      p.hurtTimer--;
      p.vx *= 0.88;
      p.vz *= 0.88;
    }
    if (p.stunTimer > 0) {
      p.stunTimer--;
      p.vx *= 0.8;
      p.vz *= 0.8;
    }
    if (p.slowTimer > 0) {
      p.slowTimer--;
      if (this.frame % 6 === 0) {
        this.vfx.spawnAuraSparks(p.x, p.z - p.y - 10, '#67e8f9', 1);
      }
    }
    if (p.invulnTimer > 0) p.invulnTimer--;

    p.x += p.vx;
    p.z += p.vz;

    // Vertical jump / knockback arc
    if (p.y > 0 || p.vy > 0) {
      p.y += p.vy;
      p.vy -= PHYSICS.gravity;
      if (p.y <= 0) {
        p.y = 0;
        p.vy = 0;
        p.dashJump = false;
      }
    }

    // Clamp to assigned court zone
    if (p.role === ROLE.INFIELD) {
      if (p.team === TEAM.BLUE) {
        p.x = clamp(p.x, COURT.left + COURT.infieldMargin, COURT.midX - COURT.infieldMargin);
      } else {
        p.x = clamp(p.x, COURT.midX + COURT.infieldMargin, COURT.right - COURT.infieldMargin);
      }
      p.z = clamp(p.z, COURT.topZ + 6, COURT.bottomZ - 6);
    } else if (p.role === ROLE.OUT_TOP) {
      const minX = p.team === TEAM.BLUE ? COURT.midX + 14 : COURT.left + 10;
      const maxX = p.team === TEAM.BLUE ? COURT.right - 10 : COURT.midX - 14;
      p.x = clamp(p.x, minX, maxX);
      p.z = COURT.outTopZ;
    } else if (p.role === ROLE.OUT_BOTTOM) {
      const minX = p.team === TEAM.BLUE ? COURT.midX + 14 : COURT.left + 10;
      const maxX = p.team === TEAM.BLUE ? COURT.right - 10 : COURT.midX - 14;
      p.x = clamp(p.x, minX, maxX);
      p.z = COURT.outBottomZ;
    } else if (p.role === ROLE.OUT_BACK) {
      p.x = p.team === TEAM.BLUE ? COURT.outRightX : COURT.outLeftX;
      p.z = clamp(p.z, COURT.topZ + 8, COURT.bottomZ - 8);
    }

    // Animation ticker & aura sparks when team has >= 50 aura
    if (Math.hypot(p.vx, p.vz) > 0.35) {
      p.animFrame += p.dashTimer > 0 ? 0.32 : 0.18;
    } else {
      p.animFrame += 0.05;
    }

    if (p.role === ROLE.INFIELD && this.aura[p.team] >= PHYSICS.specialCost && this.frame % 7 === 0) {
      this.vfx.spawnAuraSparks(p.x, p.z - p.y - 10, p.auraColor, 1);
    }
  }

  _findBestEnemyTarget(thrower, aimDx, aimDz) {
    const enemies = this.getTeamPlayers(1 - thrower.team, true, true);
    if (enemies.length === 0) return null;

    let best = enemies[0];
    let bestScore = -Infinity;
    const hasAim = Math.hypot(aimDx, aimDz) > 0.2;

    for (const e of enemies) {
      const dx = e.x - thrower.x;
      const dz = e.z - thrower.z;
      const d = Math.hypot(dx, dz) || 1;
      let score = -d * 0.01;
      if (hasAim) {
        const dot = (dx / d) * aimDx + (dz / d) * aimDz;
        score += dot * 2.5;
      }
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  _throwBall(p, isSpecial, inp) {
    const ball = this.ball;
    const isDash = p.dashTimer > 0;
    const isJump = p.y > 6;
    const isOverdrive = isSpecial && this.aura[p.team] >= PHYSICS.overdriveCost;

    let targetX;
    let targetZ;

    if (inp && inp.hasAim) {
      targetX = inp.aimX;
      targetZ = inp.aimZ;

      // Gentle magnetic snap if clicking right on a teammate (smooth passing!)
      if (!isSpecial) {
        const allies = this.getTeamPlayers(p.team, false, true).filter((a) => a.id !== p.id);
        let snapAlly = null;
        let bestD = 26;
        for (const a of allies) {
          const d = dist2D(a.x, a.z - a.y - 10, targetX, targetZ);
          if (d < bestD) {
            bestD = d;
            snapAlly = a;
          }
        }
        if (snapAlly) {
          targetX = snapAlly.x;
          targetZ = snapAlly.z;
        }
      }
    } else {
      const target = this._findBestEnemyTarget(p, inp ? inp.dx : 0, inp ? inp.dz : 0);
      if (!target) return;
      targetX = target.x;
      targetZ = target.z;
    }

    if (isSpecial) {
      this.aura[p.team] = isOverdrive ? 0 : Math.max(0, this.aura[p.team] - PHYSICS.specialCost);
      this.stats.specials[p.team]++;
    }
    this.stats.throws[p.team]++;
    this.passCombo[p.team] = 0;

    p.throwAnim = 16;
    p.facing = targetX >= p.x ? 1 : -1;

    const dx = targetX - p.x;
    const dz = targetZ - p.z;
    const dist = Math.hypot(dx, dz) || 1;

    let speed = PHYSICS.baseThrowSpeed;
    if (isDash) speed += PHYSICS.dashThrowBonus;
    if (isJump) speed += PHYSICS.jumpThrowBonus;

    let dmg = p.power + (isDash ? 5 : 0) + (isJump ? 3 : 0);
    let knockback = isDash ? 4.4 : 2.8;

    ball.holderId = null;
    ball.throwerId = p.id;
    ball.team = p.team;
    ball.state = 'thrown';
    ball.passTargetId = null;
    ball.x = p.x + p.facing * 8;
    ball.z = p.z;
    ball.y = p.y + 14;
    ball.age = 0;
    ball.bounced = false;
    ball.snapDone = false;
    ball.hoverTimer = 0;
    ball.trail = [];
    ball.decoys = [];
    ball.targetX = targetX;
    ball.targetZ = targetZ;
    ball.curveDir = p.z > 174 ? -1 : 1;

    if (isSpecial) {
      ball.special = p.specialId;
      ball.overdrive = isOverdrive;
      ball.auraColor = p.auraColor;
      const mult = isOverdrive ? 1.35 : 1.0;
      dmg = Math.round((p.power + 16) * mult);
      knockback = isOverdrive ? 7.2 : 5.6;

      if (p.specialId === 'meteor_rock') speed = isOverdrive ? 10.6 : 9.4;
      else if (p.specialId === 'elastic_snap') speed = isOverdrive ? 8.2 : 7.4;
      else if (p.specialId === 'devil_spike') speed = isOverdrive ? 8.8 : 7.8;
      else if (p.specialId === 'volt_zigzag') speed = isOverdrive ? 9.4 : 8.4;
      else if (p.specialId === 'phantom_split') speed = isOverdrive ? 8.0 : 7.2;
      else if (p.specialId === 'quake_drop') speed = isOverdrive ? 7.4 : 6.6;
      else if (p.specialId === 'warp_blink') speed = isOverdrive ? 8.6 : 7.8;
      else if (p.specialId === 'solar_flare') speed = isOverdrive ? 8.8 : 7.8;
      else if (p.specialId === 'glacier_lock') speed = isOverdrive ? 8.4 : 7.5;
      else if (p.specialId === 'ricochet_pin') speed = isOverdrive ? 9.6 : 8.6;
      else if (p.specialId === 'orbit_spiral') speed = isOverdrive ? 8.4 : 7.4;
      else if (p.specialId === 'gravity_vortex') speed = isOverdrive ? 5.8 : 5.0;

      this.hitStop = isOverdrive ? 4 : 2;
      this.emitEvent('sfx', { name: 'special_launch' });
      this.emitEvent('flash', { color: p.auraColor, frames: isOverdrive ? 5 : 3 });
      this.emitEvent('shake', { amount: isOverdrive ? 6 : 4 });
      this.emitEvent('ring', { x: p.x, y: p.z - p.y - 12, color: p.auraColor, maxR: 42, life: 16 });
      this.emitEvent('burst', { x: p.x, y: p.z - p.y - 12, color: p.auraColor, count: 16, speed: 3.2, size: 3 });
      this.emitEvent('text', {
        x: p.x,
        y: p.z - p.y - 30,
        text: isOverdrive ? `MAX ${p.specialName}!` : `${p.specialName}!`,
        color: p.auraColor,
        life: 36,
      });
    } else {
      ball.special = null;
      ball.overdrive = false;
      ball.auraColor = isDash ? p.auraColor : '#ffffff';
      this.emitEvent('sfx', { name: isDash ? 'dash_throw' : 'throw' });
      if (isDash) {
        this.emitEvent('burst', { x: p.x, y: p.z - p.y - 12, color: p.auraColor, count: 8, speed: 2.2, size: 2 });
      }
    }

    ball.vx = (dx / dist) * speed;
    ball.vz = (dz / dist) * speed;
    if (ball.special === 'ricochet_pin') {
      // Launch angled toward the top or bottom sideline to bank off the wall!
      const bankDir = p.z > 174 ? -1 : 1;
      ball.vx = Math.sign(dx || p.facing) * speed * 0.72;
      ball.vz = bankDir * speed * 0.72;
    }
    ball.vy = ball.special === 'quake_drop' ? 5.6 : isJump ? -0.4 : 1.1;
    ball.damage = dmg;
    ball.knockback = knockback;
  }

  _passBall(p, aimDx, aimDz) {
    const teammates = this.getTeamPlayers(p.team, false, true).filter((u) => u.id !== p.id);
    if (teammates.length === 0) return;

    const hasAim = Math.hypot(aimDx, aimDz) > 0.2;
    let best = teammates[0];
    let bestScore = -Infinity;

    for (const tm of teammates) {
      const dx = tm.x - p.x;
      const dz = tm.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      let score = 0;
      if (hasAim) {
        const dot = (dx / d) * aimDx + (dz / d) * aimDz;
        score += dot * 3.0 - d * 0.002;
      } else {
        // Default: infielder passes to an outfielder for pincer play; outfielder passes back to an infielder
        const preferDifferentRole = p.role === ROLE.INFIELD ? tm.role !== ROLE.INFIELD : tm.role === ROLE.INFIELD;
        score += (preferDifferentRole ? 2.0 : 0.5) - d * 0.003;
      }
      if (score > bestScore) {
        bestScore = score;
        best = tm;
      }
    }

    const ball = this.ball;
    const dx = best.x - p.x;
    const dz = best.z - p.z;
    const d = Math.hypot(dx, dz) || 1;

    p.throwAnim = 10;
    p.facing = dx >= 0 ? 1 : -1;

    ball.holderId = null;
    ball.throwerId = p.id;
    ball.team = p.team;
    ball.state = 'pass';
    ball.passTargetId = best.id;
    ball.special = null;
    ball.overdrive = false;
    ball.auraColor = p.team === TEAM.BLUE ? '#38e8ff' : '#ff4769';
    ball.x = p.x;
    ball.z = p.z;
    ball.y = p.y + 14;
    ball.vx = (dx / d) * PHYSICS.passSpeed;
    ball.vz = (dz / d) * PHYSICS.passSpeed;
    ball.vy = 2.2;
    ball.age = 0;
    ball.trail = [];
    ball.decoys = [];

    this.passCombo[p.team]++;
    this.emitEvent('sfx', { name: 'pass' });
  }

  _updateBall() {
    const ball = this.ball;

    if (ball.holderId !== null) {
      const h = this.getPlayer(ball.holderId);
      if (h && h.alive) {
        ball.x = h.x + h.facing * 7;
        ball.z = h.z + 1;
        ball.y = h.y + 13;
        ball.vx = 0;
        ball.vz = 0;
        ball.vy = 0;
        ball.trail = [];
        ball.decoys = [];
        return;
      } else {
        ball.holderId = null;
        ball.state = 'loose';
      }
    }

    ball.age++;

    // Record trail for thrown/special balls
    if (ball.state === 'thrown' || ball.state === 'pass') {
      ball.trail.push({ x: ball.x, z: ball.z, y: ball.y });
      if (ball.trail.length > (ball.special ? 12 : 6)) ball.trail.shift();
    } else if (ball.trail.length > 0) {
      ball.trail.shift();
    }

    // Apply Special Throw trajectories!
    if (ball.state === 'thrown' && ball.special) {
      this._applySpecialTrajectory(ball);
    } else {
      ball.x += ball.vx;
      ball.z += ball.vz;
      ball.y += ball.vy;
      ball.vy -= PHYSICS.ballGravity;
    }

    // Ground bounce
    if (ball.y <= 0) {
      ball.y = 0;
      if (Math.abs(ball.vy) > 1.2) {
        ball.vy = -ball.vy * PHYSICS.ballBounce;
        this.emitEvent('sfx', { name: 'bounce' });
      } else {
        ball.vy = 0;
      }

      // Quake Drop & Solar Flare AoE slam on ground impact!
      if (ball.state === 'thrown' && (ball.special === 'quake_drop' || ball.special === 'solar_flare') && !ball.bounced) {
        this._triggerAoEImpact(ball, ball.special === 'quake_drop' ? 46 : 38, 0.85);
      }

      if (ball.state === 'thrown') {
        ball.bounced = true;
        // Once a ball bounces on the floor, it becomes loose (unless elastic snap hasn't snapped yet)
        if (ball.special !== 'elastic_snap' || ball.snapDone) {
          ball.state = 'loose';
          ball.special = null;
          ball.decoys = [];
        }
      }

      if (ball.state === 'loose') {
        ball.vx *= PHYSICS.ballGroundFriction;
        ball.vz *= PHYSICS.ballGroundFriction;
      }
    }

    // Pass homing onto teammate
    if (ball.state === 'pass' && ball.passTargetId !== null) {
      const tm = this.getPlayer(ball.passTargetId);
      if (tm && tm.alive) {
        const dx = tm.x - ball.x;
        const dz = tm.z - ball.z;
        const d = Math.hypot(dx, dz);
        if (d < 16) {
          this._giveBallTo(tm);
          this.emitEvent('sfx', { name: 'catch' });
          return;
        }
        ball.vx = (dx / d) * PHYSICS.passSpeed;
        ball.vz = (dz / d) * PHYSICS.passSpeed;
      } else {
        ball.state = 'loose';
      }
    }

    // Check hits & catches for live thrown balls
    if (ball.state === 'thrown') {
      const hitHandled = this._checkBallCollisions(ball);
      if (hitHandled) return;
    }

    // Out-of-bounds handling: nearest outfielder on that side snags it!
    if (
      ball.x < COURT.outLeftX - 10 ||
      ball.x > COURT.outRightX + 10 ||
      ball.z < COURT.outTopZ - 12 ||
      ball.z > COURT.outBottomZ + 12
    ) {
      this._handleOutOfBounds(ball);
      return;
    }

    // Loose ball pickup (infielders on their own side, or outfielders near sidelines)
    if (ball.state === 'loose') {
      this._checkLoosePickup(ball);
    }
  }

  _applySpecialTrajectory(ball) {
    if (ball.special === 'meteor_rock') {
      // Straight blazing rocket with almost zero drop
      ball.x += ball.vx;
      ball.z += ball.vz;
      ball.y = Math.max(8, ball.y + ball.vy * 0.25);
      if (this.frame % 2 === 0) {
        this.vfx.spawnAuraSparks(ball.x, ball.z - ball.y, ball.auraColor, 2);
      }
    } else if (ball.special === 'elastic_snap') {
      // Curves smoothly, then snaps back like a boomerang if it passes the target!
      ball.x += ball.vx;
      ball.z += ball.vz + Math.sin(ball.age * 0.25) * 1.4 * ball.curveDir;
      ball.y = Math.max(10, ball.y + ball.vy * 0.2);

      if (!ball.snapDone && ball.age > 24) {
        const enemies = this.getTeamPlayers(1 - ball.team, true, true);
        if (enemies.length > 0) {
          const t = enemies[0];
          const dx = t.x - ball.x;
          const dz = t.z - ball.z;
          const d = Math.hypot(dx, dz) || 1;
          const spd = Math.hypot(ball.vx, ball.vz) * 1.05;
          ball.vx = (dx / d) * spd;
          ball.vz = (dz / d) * spd;
          ball.snapDone = true;
          this.emitEvent('sfx', { name: 'pass' });
          this.emitEvent('ring', { x: ball.x, y: ball.z - ball.y, color: ball.auraColor, maxR: 22, life: 12 });
          this.emitEvent('text', { x: ball.x, y: ball.z - ball.y - 14, text: 'SNAP!', color: ball.auraColor, life: 22 });
        }
      }
    } else if (ball.special === 'devil_spike') {
      // Sharp mid-air curve then sudden diving spike!
      if (ball.age < 14) {
        ball.x += ball.vx * 0.85;
        ball.z += ball.vz + ball.curveDir * 2.2;
        ball.y += 0.9;
      } else if (ball.age === 14) {
        const enemies = this.getTeamPlayers(1 - ball.team, true, true);
        const t = enemies[0];
        if (t) {
          const dx = t.x - ball.x;
          const dz = t.z - ball.z;
          const d = Math.hypot(dx, dz) || 1;
          const spd = ball.overdrive ? 10.2 : 9.0;
          ball.vx = (dx / d) * spd;
          ball.vz = (dz / d) * spd;
          ball.vy = -1.1;
          this.emitEvent('ring', { x: ball.x, y: ball.z - ball.y, color: ball.auraColor, maxR: 26, life: 12 });
        }
      } else {
        ball.x += ball.vx;
        ball.z += ball.vz;
        ball.y = Math.max(6, ball.y + ball.vy);
      }
    } else if (ball.special === 'volt_zigzag') {
      // Crackling sideways lightning zig-zag
      const perpX = -ball.vz;
      const perpZ = ball.vx;
      const plen = Math.hypot(perpX, perpZ) || 1;
      const zig = Math.sin(ball.age * 0.85) * 4.4;
      ball.x += ball.vx + (perpX / plen) * zig;
      ball.z += ball.vz + (perpZ / plen) * zig;
      ball.y = Math.max(10, ball.y);
      if (this.frame % 2 === 0) {
        this.vfx.spawnAuraSparks(ball.x, ball.z - ball.y, '#38e8ff', 2);
      }
    } else if (ball.special === 'phantom_split') {
      // 1 real ball + 2 shimmering emerald decoys fanning out and converging
      ball.x += ball.vx;
      ball.z += ball.vz;
      ball.y = Math.max(10, ball.y);
      const spread = Math.sin(Math.min(Math.PI, ball.age * 0.14)) * 28;
      ball.decoys = [
        { x: ball.x, z: ball.z - spread, y: ball.y },
        { x: ball.x, z: ball.z + spread, y: ball.y },
      ];
    } else if (ball.special === 'quake_drop') {
      // Flies high above target, hovers for 10 frames, then slams straight down!
      const dx = ball.targetX - ball.x;
      const dz = ball.targetZ - ball.z;
      const d = Math.hypot(dx, dz);
      if (d > 10 && ball.hoverTimer === 0) {
        ball.x += (dx / d) * 7.2;
        ball.z += (dz / d) * 7.2;
        ball.y = Math.min(72, ball.y + 3.2);
      } else if (ball.hoverTimer < 11) {
        ball.hoverTimer++;
        ball.vx = 0;
        ball.vz = 0;
        ball.y = 72;
      } else {
        ball.vy = -9.5;
        ball.y += ball.vy;
      }
    } else if (ball.special === 'warp_blink') {
      // Flies forward, then phase-blinks 82px ahead in a flash of sparks!
      if (!ball.snapDone && ball.age === 12) {
        ball.snapDone = true;
        this.emitEvent('ring', { x: ball.x, y: ball.z - ball.y, color: ball.auraColor, maxR: 22, life: 12 });
        const len = Math.hypot(ball.vx, ball.vz) || 1;
        ball.x += (ball.vx / len) * 82;
        ball.z += (ball.vz / len) * 82;
        ball.trail = [];
        this.emitEvent('sfx', { name: 'pass' });
        this.emitEvent('ring', { x: ball.x, y: ball.z - ball.y, color: '#ffffff', maxR: 26, life: 12 });
        this.emitEvent('burst', { x: ball.x, y: ball.z - ball.y, color: ball.auraColor, count: 10, speed: 2.5, size: 2 });
      } else {
        ball.x += ball.vx;
        ball.z += ball.vz;
        ball.y = Math.max(10, ball.y);
      }
    } else if (ball.special === 'solar_flare') {
      // Heavy fiery arc with ember sparks
      ball.x += ball.vx;
      ball.z += ball.vz;
      ball.y += ball.vy;
      ball.vy -= PHYSICS.ballGravity * 0.6;
      if (this.frame % 2 === 0) {
        this.vfx.spawnAuraSparks(ball.x, ball.z - ball.y, '#ff7a29', 2);
      }
    } else if (ball.special === 'glacier_lock') {
      // Smooth icy glide with frost crystals
      ball.x += ball.vx;
      ball.z += ball.vz;
      ball.y = Math.max(10, ball.y + Math.sin(ball.age * 0.25) * 0.5);
      if (this.frame % 2 === 0) {
        this.vfx.spawnAuraSparks(ball.x, ball.z - ball.y, '#67e8f9', 2);
      }
    } else if (ball.special === 'ricochet_pin') {
      // Banks sharply off top or bottom court line directly toward the nearest enemy!
      ball.x += ball.vx;
      ball.z += ball.vz;
      ball.y = Math.max(10, ball.y);
      if (!ball.snapDone && (ball.z <= COURT.topZ + 4 || ball.z >= COURT.bottomZ - 4)) {
        ball.snapDone = true;
        const enemies = this.getTeamPlayers(1 - ball.team, true, true);
        const t = enemies[0];
        if (t) {
          const dx = t.x - ball.x;
          const dz = t.z - ball.z;
          const d = Math.hypot(dx, dz) || 1;
          const spd = Math.hypot(ball.vx, ball.vz) * 1.1;
          ball.vx = (dx / d) * spd;
          ball.vz = (dz / d) * spd;
        } else {
          ball.vz = -ball.vz;
        }
        this.emitEvent('sfx', { name: 'bounce' });
        this.emitEvent('ring', { x: ball.x, y: ball.z - ball.y, color: ball.auraColor, maxR: 24, life: 12 });
        this.emitEvent('text', { x: ball.x, y: ball.z - 16, text: 'BANK!', color: ball.auraColor, life: 20 });
      }
    } else if (ball.special === 'orbit_spiral') {
      // Corkscrew helix in both Z and Y!
      const perpX = -ball.vz;
      const perpZ = ball.vx;
      const plen = Math.hypot(perpX, perpZ) || 1;
      const swirl = Math.cos(ball.age * 0.55) * 3.4;
      ball.x += ball.vx + (perpX / plen) * swirl;
      ball.z += ball.vz + (perpZ / plen) * swirl;
      ball.y = Math.max(6, 16 + Math.sin(ball.age * 0.55) * 11);
    } else if (ball.special === 'gravity_vortex') {
      // Slow-moving gravity orb that pulls nearby enemies toward its center!
      ball.x += ball.vx;
      ball.z += ball.vz;
      ball.y = Math.max(12, ball.y);
      if (this.frame % 3 === 0) {
        this.vfx.spawnRing(ball.x, ball.z - ball.y, ball.auraColor, 26, 10);
      }
      const enemies = this.getTeamPlayers(1 - ball.team, true, true);
      for (const e of enemies) {
        const dx = ball.x - e.x;
        const dz = ball.z - e.z;
        const d = Math.hypot(dx, dz);
        if (d > 8 && d < 78) {
          const pull = (1 - d / 78) * 1.35;
          e.x += (dx / d) * pull;
          e.z += (dz / d) * pull;
        }
      }
    }
  }

  _triggerAoEImpact(ball, radius = 46, dmgScale = 0.85) {
    this.emitEvent('sfx', { name: 'special_hit' });
    this.emitEvent('shake', { amount: 8 });
    this.emitEvent('ring', { x: ball.x, y: ball.z, color: ball.auraColor, maxR: radius + 8, life: 18 });
    this.emitEvent('burst', { x: ball.x, y: ball.z, color: ball.auraColor, count: 20, speed: 3.6, size: 3 });

    const enemies = this.getTeamPlayers(1 - ball.team, true, true);
    for (const e of enemies) {
      const d = dist2D(e.x, e.z, ball.x, ball.z);
      if (d < radius && e.y < 18 && e.invulnTimer <= 0) {
        this._damagePlayer(e, ball, Math.round(ball.damage * dmgScale));
      }
    }
  }

  _checkBallCollisions(ball) {
    // If a thrown ball hits a teammate (infield or outfield), it becomes a clean pass!
    if (!ball.special && ball.age >= 4) {
      const teammates = this.getTeamPlayers(ball.team, false, true);
      for (const tm of teammates) {
        if (tm.id === ball.throwerId || tm.hurtTimer > 0 || tm.stunTimer > 0) continue;
        const d = dist2D(tm.x, tm.z, ball.x, ball.z);
        const yDiff = Math.abs((tm.y + 12) - ball.y);
        if (d < 18 && yDiff < 24) {
          this._giveBallTo(tm);
          this.emitEvent('sfx', { name: 'pass' });
          this.emitEvent('text', { x: tm.x, y: tm.z - tm.y - 24, text: 'PASS!', color: tm.auraColor, life: 20 });
          return true;
        }
      }
    }

    const enemies = this.getTeamPlayers(1 - ball.team, true, true);
    for (const e of enemies) {
      if (e.invulnTimer > 0) continue;
      const d = dist2D(e.x, e.z, ball.x, ball.z);
      const yDiff = Math.abs((e.y + 12) - ball.y);
      const hitRadius = e.catchTimer > 0 ? 22 : 16;

      if (d < hitRadius && yDiff < 22) {
        // Check Directional Catch (must be aiming toward where the ball is coming from!)
        if (e.catchTimer > 0 && this._isFacingIncomingBall(e, ball)) {
          return this._resolveCatch(e, ball);
        }
        // Direct Hit!
        this._damagePlayer(e, ball, ball.damage);
        if (ball.special === 'solar_flare') {
          this._triggerAoEImpact(ball, 40, 0.55);
        }
        // Deflect ball loosely after hit
        ball.state = 'loose';
        ball.special = null;
        ball.decoys = [];
        ball.vx = -ball.vx * 0.35 + (Math.random() - 0.5) * 1.5;
        ball.vz = (Math.random() - 0.5) * 2.2;
        ball.vy = 3.6;
        return true;
      }
    }
    return false;
  }

  _isFacingIncomingBall(catcher, ball) {
    // Quake Drop slams from straight above, so any horizontal aim can catch it
    if (ball.special === 'quake_drop') return true;

    const vLen = Math.hypot(ball.vx, ball.vz);
    let fromX;
    let fromZ;
    if (vLen > 0.2) {
      // Exact direction the ball is coming FROM
      fromX = -ball.vx / vLen;
      fromZ = -ball.vz / vLen;
    } else {
      const dx = ball.x - catcher.x;
      const dz = ball.z - catcher.z;
      const d = Math.hypot(dx, dz) || 1;
      fromX = dx / d;
      fromZ = dz / d;
    }

    const aimLen = Math.hypot(catcher.catchAimX, catcher.catchAimZ) || 1;
    const ax = catcher.catchAimX / aimLen;
    const az = catcher.catchAimZ / aimLen;

    // ~140-degree front cone (±70° around cursor aim direction)
    return ax * fromX + az * fromZ >= 0.35;
  }

  _resolveCatch(catcher, ball) {
    const maxWindow = PHYSICS.catchWindowNormal + catcher.catchBonus;
    const elapsed = maxWindow - catcher.catchTimer;
    const isPerfect = elapsed <= PHYSICS.catchWindowPerfect;

    // Check for COMBINED CATCH (teammate bracing nearby!)
    const allies = this.getTeamPlayers(catcher.team, true, true).filter((a) => a.id !== catcher.id);
    const supportAlly = allies.find((a) => dist2D(a.x, a.z, catcher.x, catcher.z) <= PHYSICS.combinedCatchRadius);
    const isCombined = Boolean(supportAlly && ball.special);

    if (isPerfect || isCombined || !ball.special) {
      // Clean / Perfect / Combined Catch!
      this.stats.catches[catcher.team]++;
      const auraGain = isCombined ? 45 : isPerfect ? 35 : 20;
      this.aura[catcher.team] = Math.min(PHYSICS.maxAura, this.aura[catcher.team] + auraGain);

      this._giveBallTo(catcher);
      catcher.catchTimer = 0;
      catcher.catchCooldown = 0;
      catcher.vx = Math.sign(ball.vx || -catcher.facing) * (ball.special ? 2.6 : 1.0);

      if (isCombined) {
        this.hitStop = 12;
        this.emitEvent('sfx', { name: 'perfect_catch' });
        this.emitEvent('flash', { color: '#38e8ff', frames: 6 });
        this.emitEvent('shake', { amount: 6 });
        this.emitEvent('ring', { x: catcher.x, y: catcher.z - catcher.y - 12, color: '#38e8ff', maxR: 48, life: 18 });
        this.emitEvent('text', { x: catcher.x, y: catcher.z - catcher.y - 30, text: 'COMBINED CATCH!', color: '#38e8ff', life: 42 });
      } else if (isPerfect) {
        this.hitStop = ball.special ? 10 : 5;
        this.emitEvent('sfx', { name: 'perfect_catch' });
        this.emitEvent('ring', { x: catcher.x, y: catcher.z - catcher.y - 12, color: '#ffd447', maxR: 38, life: 15 });
        this.emitEvent('burst', { x: catcher.x, y: catcher.z - catcher.y - 12, color: '#ffd447', count: 14, speed: 2.8, size: 2 });
        this.emitEvent('text', { x: catcher.x, y: catcher.z - catcher.y - 28, text: 'PERFECT CATCH!', color: '#ffd447', life: 36 });
      } else {
        this.emitEvent('sfx', { name: 'catch' });
        this.emitEvent('ring', { x: catcher.x, y: catcher.z - catcher.y - 12, color: '#ffffff', maxR: 22, life: 12 });
        this.emitEvent('text', { x: catcher.x, y: catcher.z - catcher.y - 24, text: 'CATCH!', color: '#ffffff', life: 24 });
      }
      return true;
    } else {
      // Late catch timing against a Special Throw -> Aura Deflect (reduced chip damage!)
      const chip = Math.max(4, Math.round(ball.damage * 0.3));
      catcher.hp = Math.max(1, catcher.hp - chip);
      catcher.hurtTimer = 14;
      catcher.invulnTimer = 20;
      catcher.vx = Math.sign(ball.vx || 1) * 3.8;
      ball.state = 'loose';
      ball.special = null;
      ball.decoys = [];
      ball.vx = -ball.vx * 0.3;
      ball.vy = 4.2;

      this.hitStop = 6;
      this.emitEvent('sfx', { name: 'hit' });
      this.emitEvent('shake', { amount: 4 });
      this.emitEvent('text', { x: catcher.x, y: catcher.z - catcher.y - 26, text: `DEFLECT -${chip}`, color: '#ff9248', life: 32 });
      return true;
    }
  }

  _damagePlayer(target, ball, dmg) {
    target.hp = Math.max(0, target.hp - dmg);
    target.hurtTimer = ball.special ? 28 : 18;
    target.invulnTimer = 32;
    if (ball.special === 'volt_zigzag') target.stunTimer = 34;
    if (ball.special === 'glacier_lock') {
      target.slowTimer = 180;
      this.emitEvent('text', { x: target.x, y: target.z - target.y - 38, text: 'CHILLED!', color: '#67e8f9', life: 32 });
    }

    const dirX = Math.sign(ball.vx || (ball.team === TEAM.BLUE ? 1 : -1));
    target.vx = dirX * ball.knockback;
    target.vy = ball.special ? 4.4 : 2.6;

    this.stats.damage[ball.team] += dmg;
    if (!ball.special) {
      this.aura[ball.team] = Math.min(PHYSICS.maxAura, this.aura[ball.team] + 12);
    }
    this.aura[target.team] = Math.min(PHYSICS.maxAura, this.aura[target.team] + 14); // Comeback aura!

    this.hitStop = ball.special ? 11 : 5;
    this.emitEvent('sfx', { name: ball.special ? 'special_hit' : 'hit' });
    this.emitEvent('shake', { amount: ball.special ? 8 : 4 });
    this.emitEvent('burst', {
      x: target.x,
      y: target.z - target.y - 12,
      color: ball.special ? ball.auraColor : '#ff4769',
      count: ball.special ? 20 : 10,
      speed: ball.special ? 3.5 : 2.4,
      size: ball.special ? 3 : 2,
    });
    this.emitEvent('text', {
      x: target.x,
      y: target.z - target.y - 26,
      text: `-${dmg}`,
      color: ball.special ? '#ffd447' : '#ff4769',
      life: 32,
    });

    if (target.hp <= 0) {
      target.alive = false;
      target.koTimer = 60;
      target.vy = 5.5;
      this.hitStop = 14;
      this.emitEvent('sfx', { name: 'ko' });
      this.emitEvent('flash', { color: '#ffffff', frames: 7 });
      this.emitEvent('text', {
        x: target.x,
        y: target.z - target.y - 34,
        text: `${target.name} K.O.!`,
        color: '#ff4769',
        life: 52,
      });
    }
  }

  _handleOutOfBounds(ball) {
    // Give the ball to the nearest outfielder on the side where it exited!
    const outfielders = this.players.filter((p) => p.role !== ROLE.INFIELD);
    let nearest = outfielders[0];
    let bestD = Infinity;
    for (const o of outfielders) {
      const d = dist2D(o.x, o.z, ball.x, ball.z);
      if (d < bestD) {
        bestD = d;
        nearest = o;
      }
    }
    this._giveBallTo(nearest);
    this.emitEvent('sfx', { name: 'catch' });
    this.emitEvent('text', { x: nearest.x, y: nearest.z - 22, text: 'OUTFIELD!', color: nearest.auraColor, life: 26 });
  }

  _checkLoosePickup(ball) {
    if (ball.y > 22) return;
    for (const p of this.players) {
      if (!p.alive || p.hurtTimer > 0 || p.stunTimer > 0) continue;
      // Avoid instant re-pickup by the thrower right after release
      if (p.id === ball.throwerId && ball.age < 10) continue;

      const d = dist2D(p.x, p.z, ball.x, ball.z);
      if (d < 18) {
        this._giveBallTo(p);
        this.emitEvent('sfx', { name: 'catch' });
        return;
      }
    }
  }

  _giveBallTo(player) {
    const ball = this.ball;
    ball.holderId = player.id;
    ball.team = player.team;
    ball.state = 'held';
    ball.special = null;
    ball.overdrive = false;
    ball.decoys = [];
    ball.trail = [];
    this.activeId[player.team] = player.id;
  }

  // Compact state snapshot for Online P2P Host -> Guest streaming
  serialize() {
    return {
      f: this.frame,
      w: this.winner,
      a: [Math.round(this.aura[0]), Math.round(this.aura[1])],
      act: [this.activeId[0], this.activeId[1]],
      st: this.stats,
      p: this.players.map((p) => [
        Math.round(p.x * 10) / 10,
        Math.round(p.z * 10) / 10,
        Math.round(p.y * 10) / 10,
        p.facing,
        p.hp,
        p.alive ? 1 : 0,
        p.dashTimer,
        p.catchTimer,
        p.throwAnim,
        p.hurtTimer,
        p.stunTimer,
        Math.round(p.animFrame * 10) / 10,
        Math.round((p.catchAimX ?? p.facing) * 100) / 100,
        Math.round((p.catchAimZ ?? 0) * 100) / 100,
        p.slowTimer,
        p.seatLabel || '',
      ]),
      b: {
        x: Math.round(this.ball.x * 10) / 10,
        z: Math.round(this.ball.z * 10) / 10,
        y: Math.round(this.ball.y * 10) / 10,
        h: this.ball.holderId,
        t: this.ball.team,
        s: this.ball.state,
        sp: this.ball.special,
        od: this.ball.overdrive,
        c: this.ball.auraColor,
        tr: this.ball.trail,
        dc: this.ball.decoys,
      },
    };
  }

  applySnapshot(snap) {
    this.frame = snap.f;
    this.winner = snap.w;
    this.aura[0] = snap.a[0];
    this.aura[1] = snap.a[1];
    this.activeId[0] = snap.act[0];
    this.activeId[1] = snap.act[1];
    if (snap.st) this.stats = snap.st;

    snap.p.forEach((arr, i) => {
      const p = this.players[i];
      if (!p) return;
      p.x = arr[0];
      p.z = arr[1];
      p.y = arr[2];
      p.facing = arr[3];
      p.hp = arr[4];
      p.alive = arr[5] === 1;
      p.dashTimer = arr[6];
      p.catchTimer = arr[7];
      p.throwAnim = arr[8];
      p.hurtTimer = arr[9];
      p.stunTimer = arr[10];
      p.animFrame = arr[11];
      if (arr.length >= 14) {
        p.catchAimX = arr[12];
        p.catchAimZ = arr[13];
      }
      if (arr.length >= 16) {
        p.slowTimer = arr[14];
        p.seatLabel = arr[15];
      }
    });

    const b = snap.b;
    this.ball.x = b.x;
    this.ball.z = b.z;
    this.ball.y = b.y;
    this.ball.holderId = b.h;
    this.ball.team = b.t;
    this.ball.state = b.s;
    this.ball.special = b.sp;
    this.ball.overdrive = b.od;
    this.ball.auraColor = b.c;
    this.ball.trail = b.tr || [];
    this.ball.decoys = b.dc || [];
  }
}
