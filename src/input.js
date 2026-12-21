import { CANVAS_W, CANVAS_H } from './constants.js?v=5';

// Streamlined Single-Player / Online P2P Input Manager (Mouse + 1-Hand Keyboard + Optional Gamepad)
export function emptyInput() {
  return {
    dx: 0,
    dz: 0,
    throwPressed: false,
    catchPressed: false,
    jumpPressed: false,
    switchPressed: false,
    passPressed: false,
    divePressed: false,
    hasAim: false,
    aimX: CANVAS_W / 2,
    aimZ: 174,
    specialPressed: false, // Right Click (25% Ground or Air Special)
    ultPressed: false,     // F or Middle Click or Shift+Right Click (75% Ultimate)
  };
}

export class InputManager {
  constructor(canvas = null) {
    this.canvas = canvas;
    this.down = new Set();
    this.justPressed = new Set();
    this.mouseDown = new Set();
    this.mouseJustPressed = new Set();
    this.lastTap = {};
    this.doubleTapDive = false;

    this.hasMouse = false;
    this.mouseX = CANVAS_W * 0.7;
    this.mouseZ = 174;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        if (document.activeElement?.tagName !== 'INPUT') {
          e.preventDefault();
        }
      }
      if (!this.down.has(e.code)) {
        this.justPressed.add(e.code);
        this._checkDoubleTap(e.code);
      }
      this.down.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.down.clear();
      this.justPressed.clear();
      this.mouseDown.clear();
      this.mouseJustPressed.clear();
    });

    if (canvas) {
      this.attachCanvas(canvas);
    }
  }

  _checkDoubleTap(code) {
    if (!['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(code)) return;
    const now = performance.now();
    const prev = this.lastTap[code] || 0;
    this.lastTap[code] = now;
    if (now - prev < 240) {
      this.doubleTapDive = true;
    }
  }

  attachCanvas(canvas) {
    this.canvas = canvas;

    const updateMousePos = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.mouseX = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
      this.mouseZ = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
      this.hasMouse = true;
    };

    canvas.addEventListener('mousemove', updateMousePos);

    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0 || e.button === 1 || e.button === 2) {
        if (e.button === 1) e.preventDefault();
        updateMousePos(e);
        if (!this.mouseDown.has(e.button)) {
          this.mouseJustPressed.add(e.button);
        }
        this.mouseDown.add(e.button);
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.mouseDown.delete(e.button);
    });

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
  }

  poll() {
    const inp = emptyInput();
    if (document.activeElement?.tagName === 'INPUT') return inp;

    if (this.down.has('KeyA')) inp.dx -= 1;
    if (this.down.has('KeyD')) inp.dx += 1;
    if (this.down.has('KeyW')) inp.dz -= 1;
    if (this.down.has('KeyS')) inp.dz += 1;

    // Left Click = Throw / Pass / Directional Catch (keyboard J fallback)
    inp.throwPressed = this.mouseJustPressed.has(0) || this.justPressed.has('KeyJ');
    // 75% Ultimate = F, Middle Click, or Shift + Right Click
    const rightClick = this.mouseJustPressed.has(2) || this.justPressed.has('KeyK');
    inp.ultPressed =
      this.justPressed.has('KeyF') ||
      this.mouseJustPressed.has(1) ||
      (rightClick && this.down.has('ShiftLeft'));
    // 25% Ground / Air Special = Right Click (without Shift)
    inp.specialPressed = rightClick && !inp.ultPressed;
    // Space = Jump
    inp.jumpPressed = this.justPressed.has('Space');
    // Q or E = Switch active defender (VS AI mode)
    inp.switchPressed = this.justPressed.has('KeyQ') || this.justPressed.has('KeyE');
    // Dive = Left Shift (supports diagonals!) OR double-tap W/A/S/D
    inp.divePressed = this.justPressed.has('ShiftLeft') || this.doubleTapDive;

    if (this.hasMouse) {
      inp.hasAim = true;
      inp.aimX = this.mouseX;
      inp.aimZ = this.mouseZ;
    }

    // Optional Gamepad support
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads[0];
    if (pad) {
      if (Math.abs(pad.axes[0]) > 0.25) inp.dx = pad.axes[0];
      if (Math.abs(pad.axes[1]) > 0.25) inp.dz = pad.axes[1];
      if (pad.buttons[0]?.pressed) inp.jumpPressed = true;
      if (pad.buttons[2]?.pressed) inp.throwPressed = true;
      if (pad.buttons[1]?.pressed) inp.specialPressed = true;
      if (pad.buttons[3]?.pressed) inp.ultPressed = true;
      if (pad.buttons[5]?.pressed) inp.divePressed = true;
    }

    return inp;
  }

  endFrame() {
    this.justPressed.clear();
    this.mouseJustPressed.clear();
    this.doubleTapDive = false;
  }
}
