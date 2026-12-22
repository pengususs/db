import { DIFFICULTY, PHYSICS, ROLE } from './constants.js?v=12';

export class AIController {
  constructor(difficulty = 'normal') {
    this.setDifficulty(difficulty);
    this.unitState = new Map();
  }

  setDifficulty(diff) {
    this.cfg = DIFFICULTY[diff] || DIFFICULTY.normal;
  }

  _getState(id) {
    if (!this.unitState.has(id)) {
      this.unitState.set(id, {
        holdTimer: 0,
        thinkCooldown: 30 + Math.floor(Math.random() * 60),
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
      throwHeld: false,
      catchPressed: false,
      jumpPressed: false,
      switchPressed: false,
      passPressed: false,
      specialPressed: false,
      specialHeld: false,
      ultPressed: false,
      ultHeld: false,
      divePressed: false,
      hasAim: false,
      aimX: 240,
      aimZ: 174,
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
        // Calm measured step forward before throwing (no frantic sprinting)
        const dirToMid = p.team === 0 ? 1 : -1;
        out.dx = dirToMid * 0.45;
        if (target && Math.abs(target.z - p.z) > 14) {
          out.dz = Math.sign(target.z - p.z) * 0.35;
        }
        if (st.holdTimer === 14 && Math.random() < 0.14) {
          out.divePressed = true;
        }
      } else if (target && Math.abs(target.x - p.x) > 18) {
        out.dx = Math.sign(target.x - p.x) * 0.45;
        out.dz = Math.sign(target.z - p.z) * 0.45;
      }

      const throwDelay = this.cfg.reactionDelay + 18;
      if (st.holdTimer >= throwDelay) {
        const isInfield = p.role === ROLE.INFIELD;
        const canUlt = isInfield && p.aura >= PHYSICS.ultCost;
        const canSpecial = isInfield && p.aura >= PHYSICS.specialCost;
        const roll = Math.random();

        const humanAllies = engine.players.filter(
          (u) => u.team === p.team && u.role === ROLE.INFIELD && u.alive && u.id !== p.id && u.seatLabel
        );

        if (canUlt && roll < this.cfg.specialChance * 0.85) {
          out.ultPressed = true;
        } else if (canSpecial && roll < this.cfg.specialChance * 0.65) {
          if (p.role === ROLE.INFIELD && Math.random() < 0.45) out.jumpPressed = true;
          out.specialPressed = true;
        } else if (humanAllies.length > 0 && roll < 0.42 && engine.passCombo[p.team] < 2) {
          out.passPressed = true;
        } else if (roll < this.cfg.passChance && engine.passCombo[p.team] < 2) {
          out.passPressed = true;
        } else {
          if (p.role === ROLE.INFIELD && Math.random() < 0.22) out.jumpPressed = true;
          out.throwPressed = true;
        }
        st.holdTimer = 0;
      }
      return out;
    }

    st.holdTimer = 0;

    // Loose ball on our side -> ONLY the closest alive infielder chases it!
    if (ball.state === 'loose' && p.role === ROLE.INFIELD) {
      const onMySide = p.team === 0 ? ball.x <= 248 : ball.x >= 232;
      if (onMySide) {
        const myDist = Math.hypot(ball.x - p.x, ball.z - p.z);
        const allies = engine.getTeamPlayers(p.team, true, true);
        const isClosest = allies.every((a) => a.id === p.id || Math.hypot(ball.x - a.x, ball.z - a.z) >= myDist - 2);
        if (isClosest && myDist < 120) {
          const dx = ball.x - p.x;
          const dz = ball.z - p.z;
          const d = myDist || 1;
          out.dx = (dx / d) * this.cfg.speedScale * 0.82;
          out.dz = (dz / d) * this.cfg.speedScale * 0.82;
          if (d > 65 && Math.random() < 0.015) out.divePressed = true;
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
        ball.special === 'gravity_drop' ||
        ball.special === 'ult_celestial_meteor';

      if (approaching && d < 46 && p.catchCooldown <= 0) {
        if (Math.random() < this.cfg.catchChance) {
          out.catchPressed = true;
          return out;
        } else if (d < 34) {
          out.dz = p.z > 174 ? -1 : 1;
          if (Math.random() < 0.24) out.divePressed = true;
          else if (Math.random() < 0.3) out.jumpPressed = true;
          return out;
        }
      }
    }

    // Calm formation holding: stand still most of the time, gently drift back if far from home spot
    if (st.thinkCooldown <= 0) {
      st.thinkCooldown = 70 + Math.floor(Math.random() * 65);
      const homeDx = p.homeX - p.x;
      const homeDz = p.homeZ - p.z;
      const homeDist = Math.hypot(homeDx, homeDz);

      if (homeDist > 22) {
        st.wantMoveX = (homeDx / homeDist) * 0.38;
        st.wantMoveZ = (homeDz / homeDist) * 0.38;
      } else if (Math.random() < 0.32) {
        // Occasional small adjustment step
        st.wantMoveX = (Math.random() - 0.5) * 0.55;
        st.wantMoveZ = (Math.random() - 0.5) * 0.55;
      } else {
        // Stand composed in formation!
        st.wantMoveX = 0;
        st.wantMoveZ = 0;
      }
    } else {
      st.thinkCooldown--;
      // Stop once close to home spot
      if (Math.hypot(p.homeX - p.x, p.homeZ - p.z) < 10 && st.thinkCooldown > 35) {
        st.wantMoveX *= 0.85;
        st.wantMoveZ *= 0.85;
      }
    }

    out.dx = st.wantMoveX * this.cfg.speedScale;
    out.dz = st.wantMoveZ * this.cfg.speedScale;
    return out;
  }
}
