import { DIFFICULTY, PHYSICS, ROLE } from './constants.js';

export class AIController {
  constructor(team, difficulty = 'normal') {
    this.team = team;
    this.setDifficulty(difficulty);
    this.holdTimer = 0;
    this.thinkCooldown = 0;
    this.wantMoveX = 0;
    this.wantMoveZ = 0;
  }

  setDifficulty(diff) {
    this.cfg = DIFFICULTY[diff] || DIFFICULTY.normal;
  }

  getInput(engine) {
    const out = {
      dx: 0,
      dz: 0,
      throwPressed: false,
      catchPressed: false,
      jumpPressed: false,
      switchPressed: false,
      passPressed: false,
      specialPressed: false,
      dashPressed: false,
      hasAim: false,
      aimX: 240,
      aimZ: 174,
      qcfDir: 0,
    };

    const p = engine.getPlayer(engine.activeId[this.team]);
    if (!p || !p.alive) return out;

    const ball = engine.ball;
    const hasBall = ball.holderId === p.id;

    if (hasBall) {
      this.holdTimer++;
      const enemies = engine.getTeamPlayers(1 - this.team, true, true);
      const target = enemies[0];

      if (p.role === ROLE.INFIELD) {
        // Dash forward toward center line before throwing
        const dirToMid = this.team === 0 ? 1 : -1;
        out.dx = dirToMid;
        if (target) out.dz = Math.sign(target.z - p.z) * 0.6;
        if (this.holdTimer === 10 && Math.random() < 0.55) {
          out.dashPressed = true;
        }
      } else {
        // Outfielder lines up along rail
        if (target) {
          out.dx = Math.sign(target.x - p.x);
          out.dz = Math.sign(target.z - p.z);
        }
      }

      const throwDelay = this.cfg.reactionDelay + 14;
      if (this.holdTimer >= throwDelay) {
        // Decide: Special, Pass to Outfielder/Infielder, or Throw!
        const canSpecial = engine.aura[this.team] >= PHYSICS.specialCost;
        const roll = Math.random();

        if (canSpecial && roll < this.cfg.specialChance) {
          out.specialPressed = true;
        } else if (roll < this.cfg.passChance && engine.passCombo[this.team] < 2) {
          out.passPressed = true;
        } else {
          if (p.role === ROLE.INFIELD && Math.random() < 0.25) out.jumpPressed = true;
          out.throwPressed = true;
        }
        this.holdTimer = 0;
      }
      return out;
    }

    this.holdTimer = 0;

    // Loose ball on our side -> chase it!
    if (ball.state === 'loose') {
      const onMySide = this.team === 0 ? ball.x <= 248 : ball.x >= 232;
      if (onMySide && p.role === ROLE.INFIELD) {
        const dx = ball.x - p.x;
        const dz = ball.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        out.dx = (dx / d) * this.cfg.speedScale;
        out.dz = (dz / d) * this.cfg.speedScale;
        if (d > 55 && Math.random() < 0.04) out.dashPressed = true;
        return out;
      }
    }

    // Incoming hostile throw -> Attempt Catch or Dodge!
    if (ball.state === 'thrown' && ball.team !== this.team) {
      const d = Math.hypot(ball.x - p.x, ball.z - p.z);
      const approaching = (ball.vx > 0 && p.x > ball.x) || (ball.vx < 0 && p.x < ball.x) || ball.special === 'quake_drop';

      if (approaching && d < 46 && p.catchCooldown <= 0) {
        if (Math.random() < this.cfg.catchChance) {
          out.catchPressed = true; // Catch!
          return out;
        } else if (d < 34) {
          // Dodge jump or sidestep
          out.dz = p.z > 174 ? -1 : 1;
          if (Math.random() < 0.35) out.jumpPressed = true;
          return out;
        }
      }
    }

    // Idle tactical weaving
    if (this.thinkCooldown <= 0) {
      this.thinkCooldown = 22 + Math.floor(Math.random() * 24);
      this.wantMoveX = (Math.random() - 0.5) * 1.4;
      this.wantMoveZ = (Math.random() - 0.5) * 1.4;
    } else {
      this.thinkCooldown--;
    }

    out.dx = this.wantMoveX * this.cfg.speedScale;
    out.dz = this.wantMoveZ * this.cfg.speedScale;
    return out;
  }
}
