import { CANVAS_W, CANVAS_H } from './constants.js?v=12';

// Streamlined Single-Player / Online P2P Input Manager (Mouse + 1-Hand Keyboard + Optional Gamepad)
export function emptyInput() {
  return {
    dx: 0,
    dz: 0,
    throwPressed: false,
    throwHeld: false,
    catchPressed: false,
    jumpPressed: false,
    switchPressed: false,
    passPressed: false,
    divePressed: false,
    hasAim: false,
    aimX: CANVAS_W / 2,
    aimZ: 174,
    specialPressed: false,
    specialHeld: false,
    ultPressed: false,
    ultHeld: false,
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

    // Global browser-popup & accidental-shortcut shield (keeps <input> and <select> working normally)
    const isFormField = () => {
      const tag = document.activeElement?.tagName;
      return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    };

    window.addEventListener('keydown', (e) => {
      const inField = isFormField();
      const blockedFKeys = ['F1', 'F3', 'F6', 'F7', 'Tab', 'AltLeft', 'AltRight', 'ContextMenu'];
      const blockedNav = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash'];

      if (!inField) {
        // Prevent browser shortcuts (Ctrl+S/P/F/G/U/D/H/J/R, Alt menu, F1/F3/F7 Caret Browsing, Tab, Space scroll, '/' quick find)
        if (
          blockedFKeys.includes(e.code) ||
          blockedNav.includes(e.code) ||
          ((e.ctrlKey || e.metaKey) && ['KeyS', 'KeyP', 'KeyF', 'KeyG', 'KeyU', 'KeyD', 'KeyH', 'KeyJ', 'KeyR', 'KeyA', 'Equal', 'Minus'].includes(e.code)) ||
          e.altKey
        ) {
          e.preventDefault();
        }
      }
      if (!this.down.has(e.code)) {
        this.justPressed.add(e.code);
        this._checkDoubleTap(e.code);
      }
      this.down.add(e.code);
    });

    // Block right-click menu, middle-click autoscroll, drag-ghosts, text selection, and Ctrl+wheel zoom globally
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('auxclick', (e) => {
      if (e.button === 1 || e.button === 2) e.preventDefault();
    });
    window.addEventListener('mousedown', (e) => {
      if (e.button === 1) e.preventDefault();
    });
    window.addEventListener('dragstart', (e) => e.preventDefault());
    window.addEventListener('selectstart', (e) => {
      if (e.target?.tagName !== 'INPUT') e.preventDefault();
    });
    window.addEventListener('wheel', (e) => {
      if (e.ctrlKey) e.preventDefault();
    }, { passive: false });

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
    canvas.setAttribute('draggable', 'false');

    const updateMousePos = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const rawX = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
      const rawZ = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
      this.mouseX = Math.max(0, Math.min(CANVAS_W, rawX));
      this.mouseZ = Math.max(0, Math.min(CANVAS_H, rawZ));
      this.hasMouse = true;
    };

    // Track mousemove globally on window so click-and-drag never loses aim or freezes!
    window.addEventListener('mousemove', updateMousePos);

    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0 || e.button === 1 || e.button === 2) {
        // Prevent browser image-drag / text-selection gesture on click-and-drag!
        e.preventDefault();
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

    // Block native dragstart, selectstart, and contextmenu on canvas
    canvas.addEventListener('dragstart', (e) => e.preventDefault());
    canvas.addEventListener('selectstart', (e) => e.preventDefault());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  poll() {
    const inp = emptyInput();
    if (document.activeElement?.tagName === 'INPUT') return inp;

    if (this.down.has('KeyA')) inp.dx -= 1;
    if (this.down.has('KeyD')) inp.dx += 1;
    if (this.down.has('KeyW')) inp.dz -= 1;
    if (this.down.has('KeyS')) inp.dz += 1;

    // Left Click = Throw (hold to charge!) / Pass / Instant Directional Catch (keyboard J fallback)
    inp.throwPressed = this.mouseJustPressed.has(0) || this.justPressed.has('KeyJ');
    inp.throwHeld = this.mouseDown.has(0) || this.down.has('KeyJ');

    // 75% Ultimate = R (or Middle Click; hold to charge!)
    inp.ultPressed = this.justPressed.has('KeyR') || this.mouseJustPressed.has(1);
    inp.ultHeld = this.down.has('KeyR') || this.mouseDown.has(1);

    // 25% Ground / Air Special = Right Click (hold to charge!)
    inp.specialPressed = this.mouseJustPressed.has(2) || this.justPressed.has('KeyK');
    inp.specialHeld = this.mouseDown.has(2) || this.down.has('KeyK');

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
      if (pad.buttons[2]?.pressed) {
        inp.throwPressed = true;
        inp.throwHeld = true;
      }
      if (pad.buttons[1]?.pressed) {
        inp.specialPressed = true;
        inp.specialHeld = true;
      }
      if (pad.buttons[3]?.pressed) {
        inp.ultPressed = true;
        inp.ultHeld = true;
      }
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
