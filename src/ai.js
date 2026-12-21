import { DIFFICULTY, PHYSICS, ROLE } from './constants.js?v=6';

export class AIController {
  constructor(difficulty = 'normal') {
    this.setDifficulty(difficulty);
    this.unitState = new Map(); // per-unit timers so multiple AI teammates act independently
  }

  setDifficulty(diff) {
    this.cfg = DIFFICULTY[diff] || DIFFICULTY.normal;
  }

  _getState(id) {
    if (!this.unitState.has(id)) {
      this.unitState.set(id, {
        holdTimer: 0,
        thinkCooldown: Math.floor(Math.random() * 20),
        wantMoveX: 0,
        wantMoveZ: 0,
      });
    }
    return this.unitState.get(id);
  }

  getInputForUnit(engine, p) {
    const out = {
      dx: 0,
      dz: 0,
      throwPressed: false,
      catchPressed: false,
      jumpPressed: false,
      switchPressed: false,
      passPressed: false,
      specialPressed: false,
      ultPressed: false,
      divePressed: false,
      hasAim: false,
      aimX: 240,
      aimZ: 174,
      qcfDir: 0,
    };

    if (!p || !p.alive) return out;

    const st = this._getState(p.id);
    const ball = engine.ball;
    const hasBall = ball.holderId === p.id;

    if (hasBall) {
      st.holdTimer++;
      const enemies = engine.getTeamPlayers(1 - p.team, true, true);
      const target = enemies[Math.floor(p.id % Math.max(1, enemies.length))] || enemies[0];

      if (p.role === ROLE.INFIELD) {
        const dirToMid = p.team === 0 ? 1 : -1;
        out.dx = dirToMid;
        if (target) out.dz = Math.sign(target.z - p.z) * 0.6;
        if (st.holdTimer === 10 && Math.random() < 0.35) {
          out.divePressed = true;
        }
      } else if (target) {
        out.dx = Math.sign(target.x - p.x);
        out.dz = Math.sign(target.z - p.z);
      }

      const throwDelay = this.cfg.reactionDelay + 14;
      if (st.holdTimer >= throwDelay) {
        const isInfield = p.role === ROLE.INFIELD;
        const canUlt = isInfield && engine.aura[p.team] >= PHYSICS.ultCost;
        const canSpecial = isInfield && engine.aura[p.team] >= PHYSICS.specialCost;
        const roll = Math.random();

        // If this AI has human teammates on its team, occasionally pass to an open human!
        const humanAllies = engine.players.filter(
          (u) => u.team === p.team && u.role === ROLE.INFIELD && u.alive && u.id !== p.id && u.seatLabel
        );

        if (canUlt && roll < this.cfg.specialChance * 0.85) {
          out.ultPressed = true;
        } else if (canSpecial && roll < this.cfg.specialChance * 0.65) {
          if (p.role === ROLE.INFIELD && Math.random() < 0.45) out.jumpPressed = true;
          out.specialPressed = true;
        } else if (humanAllies.length > 0 && roll < 0.45 && engine.passCombo[p.team] < 2) {
          out.passPressed = true;
        } else if (roll < this.cfg.passChance && engine.passCombo[p.team] < 2) {
          out.passPressed = true;
        } else {
          if (p.role === ROLE.INFIELD && Math.random() < 0.25) out.jumpPressed = true;
          out.throwPressed = true;
        }
        st.holdTimer = 0;
      }
      return out;
    }

    st.holdTimer = 0;

    // Loose ball on our side -> closest AI chases it!
    if (ball.state === 'loose' && p.role === ROLE.INFIELD) {
      const onMySide = p.team === 0 ? ball.x <= 248 : ball.x >= 232;
      if (onMySide) {
        const dx = ball.x - p.x;
        const dz = ball.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        // Only chase aggressively if reasonably close so all 4 AI don't clump
        if (d < 95) {
          out.dx = (dx / d) * this.cfg.speedScale;
          out.dz = (dz / d) * this.cfg.speedScale;
          if (d > 50 && Math.random() < 0.04) out.divePressed = true;
          return out;
        }
      }
    }

    // Incoming hostile throw -> Attempt Catch or Dodge!
    if (ball.state === 'thrown' && ball.team !== p.team && p.role === ROLE.INFIELD) {
      const d = Math.hypot(ball.x - p.x, ball.z - p.z);
      const approaching =
        (ball.vx > 0 && p.x > ball.x) ||
        (ball.vx < 0 && p.x < ball.x) ||
        ball.special === 'quake_drop';

      if (approaching && d < 46 && p.catchCooldown <= 0) {
        if (Math.random() < this.cfg.catchChance) {
          out.catchPressed = true;
          return out;
        } else if (d < 34) {
          out.dz = p.z > 174 ? -1 : 1;
          if (Math.random() < 0.3) out.divePressed = true;
          else if (Math.random() < 0.35) out.jumpPressed = true;
          return out;
        }
      }
    }

    // Idle tactical weaving around home formation
    if (st.thinkCooldown <= 0) {
      st.thinkCooldown = 22 + Math.floor(Math.random() * 24);
      const homeDx = p.homeX - p.x;
      const homeDz = p.homeZ - p.z;
      st.wantMoveX = Math.max(-1, Math.min(1, homeDx * 0.02 + (Math.random() - 0.5) * 1.1));
      st.wantMoveZ = Math.max(-1, Math.min(1, homeDz * 0.02 + (Math.random() - 0.5) * 1.1));
    } else {
      st.thinkCooldown--;
    }

    out.dx = st.wantMoveX * this.cfg.speedScale;
    out.dz = st.wantMoveZ * this.cfg.speedScale;
    return out;
  }
}
