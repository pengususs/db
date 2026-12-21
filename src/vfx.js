export class VFXManager {
  constructor() {
    this.reset();
  }

  reset() {
    this.particles = [];
    this.rings = [];
    this.texts = [];
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '#ffffff';
  }

  addShake(amount) {
    this.shake = Math.max(this.shake, amount);
  }

  addFlash(color = '#ffffff', frames = 5) {
    this.flash = Math.max(this.flash, frames);
    this.flashColor = color;
  }

  spawnBurst(x, y, color, count = 12, speed = 2.8, size = 3) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.4 + Math.random() * 0.9);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.5,
        color,
        size: Math.max(1, Math.round(size * (0.6 + Math.random() * 0.7))),
        life: 14 + Math.floor(Math.random() * 14),
        maxLife: 28,
        gravity: 0.08,
      });
    }
  }

  spawnAuraSparks(x, y, color, count = 3) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 0.5,
        vy: -0.9 - Math.random() * 1.1,
        color,
        size: 2,
        life: 10 + Math.floor(Math.random() * 10),
        maxLife: 20,
        gravity: -0.02,
      });
    }
  }

  spawnRing(x, y, color, maxRadius = 32, life = 16) {
    this.rings.push({ x, y, color, r: 4, maxR: maxRadius, life, maxLife: life });
  }

  spawnText(x, y, text, color = '#ffd447', life = 38) {
    this.texts.push({ x, y, text, color, life, maxLife: life, vy: -0.55 });
  }

  update() {
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 0.65);
    if (this.flash > 0) this.flash--;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.life--;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life--;
      r.r = r.maxR * (1 - r.life / r.maxLife);
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.y += t.vy;
      t.vy *= 0.96;
      t.life--;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
  }
}
