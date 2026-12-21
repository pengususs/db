import { CANVAS_W, CANVAS_H } from './constants.js';

// Mouse + 1-Hand Keyboard (P1 / Online) & Keyboard (Local P2) with Fighting-Game Motion Buffer
export function emptyInput() {
  return {
    dx: 0,
    dz: 0,
    throwPressed: false,
    catchPressed: false,
    jumpPressed: false,
    switchPressed: false,
    passPressed: false, // used by AI / Local P2 fallback
    dashPressed: false,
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

    this.hasMouse = false;
    this.mouseX = CANVAS_W * 0.7;
    this.mouseZ = 174;

    // Fighting-game directional history buffer per player: [{ dirX, dirZ, time }]
    this.motionHistory = [[], []];
    this.lastDir = [{ x: 0, z: 0 }, { x: 0, z: 0 }];

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        if (document.activeElement?.tagName !== 'INPUT') {
          e.preventDefault();
        }
      }
      if (!this.down.has(e.code)) {
        this.justPressed.add(e.code);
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

  _recordDirection(playerIndex, dx, dz) {
    const now = performance.now();
    const prev = this.lastDir[playerIndex];
    const hist = this.motionHistory[playerIndex];

    if (dx !== prev.x || dz !== prev.z) {
      hist.push({ x: dx, z: dz, t: now });
      this.lastDir[playerIndex] = { x: dx, z: dz };
    }

    // Keep only recent 550ms of motion inputs for 3-step combos (S -> D -> W)
    const cutoff = now - 550;
    while (hist.length > 0 && hist[0].t < cutoff) {
      hist.shift();
    }
  }

  // Detects S -> D -> W (Down -> Forward -> Up) fighting-game motion within last 550ms
  // Returns +1 for Down->Right->Up (S->D->W) or -1 for Down->Left->Up (S->A->W)
  _detectQCF(playerIndex) {
    const hist = this.motionHistory[playerIndex];
    if (hist.length < 3) return 0;

    // Step 3: find most recent Up (z < 0)
    let upIdx = -1;
    for (let i = hist.length - 1; i >= 0; i--) {
      if (hist[i].z < 0) {
        upIdx = i;
        break;
      }
    }
    if (upIdx < 2) return 0;

    // Step 2: before (or overlapping) Up, find Forward (+1 or -1)
    let fwdIdx = -1;
    let fwdDir = 0;
    for (let i = upIdx; i >= 1; i--) {
      if (hist[i].x !== 0) {
        fwdIdx = i;
        fwdDir = hist[i].x;
        break;
      }
    }
    if (fwdIdx < 1 || fwdDir === 0) return 0;

    // Step 1: before Forward, find Down (z > 0)
    for (let i = fwdIdx; i >= 0; i--) {
      if (hist[i].z > 0) {
        return fwdDir;
      }
    }
    return 0;
  }

  consumeMotion(playerIndex) {
    this.motionHistory[playerIndex] = [];
  }

  poll(playerIndex) {
    const inp = emptyInput();
    if (document.activeElement?.tagName === 'INPUT') return inp;

    if (playerIndex === 0) {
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
      // Q or E = Switch active defender (solo modes)
      inp.switchPressed = this.justPressed.has('KeyQ') || this.justPressed.has('KeyE');
      // Left Shift = Dash
      inp.dashPressed = this.justPressed.has('ShiftLeft');

      if (this.hasMouse) {
        inp.hasAim = true;
        inp.aimX = this.mouseX;
        inp.aimZ = this.mouseZ;
      }
    } else {
      if (this.down.has('ArrowLeft')) inp.dx -= 1;
      if (this.down.has('ArrowRight')) inp.dx += 1;
      if (this.down.has('ArrowUp')) inp.dz -= 1;
      if (this.down.has('ArrowDown')) inp.dz += 1;

      inp.throwPressed = this.justPressed.has('KeyM') || this.justPressed.has('Numpad1');
      inp.specialPressed = this.justPressed.has('Comma') || this.justPressed.has('Numpad3');
      inp.ultPressed = this.justPressed.has('Slash') || this.justPressed.has('Numpad4');
      inp.jumpPressed = this.justPressed.has('KeyN') || this.justPressed.has('Numpad2');
      inp.switchPressed = this.justPressed.has('Period') || this.justPressed.has('Numpad0');
      inp.dashPressed = this.justPressed.has('ShiftRight');
    }

    // Optional Gamepad support
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads[playerIndex];
    if (pad) {
      if (Math.abs(pad.axes[0]) > 0.25) inp.dx = pad.axes[0];
      if (Math.abs(pad.axes[1]) > 0.25) inp.dz = pad.axes[1];
      if (pad.buttons[0]?.pressed) inp.jumpPressed = true;
      if (pad.buttons[2]?.pressed) inp.throwPressed = true;
      if (pad.buttons[1]?.pressed) inp.catchPressed = true;
      if (pad.buttons[3]?.pressed) inp.switchPressed = true;
      if (pad.buttons[5]?.pressed) inp.dashPressed = true;
    }

    return inp;
  }

  endFrame() {
    this.justPressed.clear();
    this.mouseJustPressed.clear();
  }
}
