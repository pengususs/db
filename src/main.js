import { CANVAS_W, MODE, TEAM } from './constants.js';
import { ROSTER, DEFAULT_BLUE_TEAM, DEFAULT_RED_TEAM, getFighterById } from './roster.js';
import { VFXManager } from './vfx.js';
import { DodgeballEngine } from './engine.js';
import { PixelRenderer } from './renderer.js';
import { AIController } from './ai.js';
import { InputManager, emptyInput } from './input.js';
import { P2PNetwork } from './network.js';
import { sound } from './audio.js';

// DOM Elements
const canvas = document.getElementById('game-canvas');
const screenTitle = document.getElementById('screen-title');
const screenSelect = document.getElementById('screen-select');
const screenOnline = document.getElementById('screen-online');
const screenVictory = document.getElementById('screen-victory');
const screenHelp = document.getElementById('screen-help');

const btnSound = document.getElementById('btn-sound');
const btnHelp = document.getElementById('btn-help');
const btnHelpClose = document.getElementById('btn-help-close');
const btnMenu = document.getElementById('btn-menu');
const p2Strip = document.getElementById('p2-strip');

const rosterGrid = document.getElementById('roster-grid');
const p1Slots = document.getElementById('p1-slots');
const p2Slots = document.getElementById('p2-slots');
const selectTitle = document.getElementById('select-title');
const selectSubtitle = document.getElementById('select-subtitle');
const p2TeamLabel = document.getElementById('p2-team-label');

const hostCodeWrap = document.getElementById('host-code-wrap');
const hostCodeText = document.getElementById('host-code-text');
const inputRoomCode = document.getElementById('input-room-code');
const onlineStatus = document.getElementById('online-status');

const victoryTitle = document.getElementById('victory-title');
const victoryStats = document.getElementById('victory-stats');

// Core Instances
const vfx = new VFXManager();
const net = new P2PNetwork();
const input = new InputManager(canvas);
const renderer = new PixelRenderer(canvas);
const ai = new AIController(TEAM.RED, 'normal');

let appState = 'title'; // 'title' | 'select' | 'online' | 'playing' | 'victory'
let gameMode = MODE.AI;
let aiDifficulty = 'normal';

let bluePicks = [...DEFAULT_BLUE_TEAM];
let redPicks = [...DEFAULT_RED_TEAM];
let pickingForTeam = TEAM.BLUE;

// Remote guest input buffer (for Host)
let remoteGuestInput = emptyInput();

const engine = new DodgeballEngine(vfx, (evt) => {
  if (gameMode === MODE.ONLINE_HOST && net.connected) {
    net.send({ type: 'evt', evt });
  }
});

// --- UI Screen Helpers ---
function showOnly(screenEl) {
  [screenTitle, screenSelect, screenOnline, screenVictory].forEach((el) => el.classList.add('hidden'));
  if (screenEl) screenEl.classList.remove('hidden');
  btnMenu.classList.toggle('hidden', screenEl === screenTitle);
}

function renderRosterUI() {
  rosterGrid.innerHTML = '';
  ROSTER.forEach((f) => {
    const card = document.createElement('div');
    card.className = 'fighter-card';
    if (bluePicks.includes(f.id)) card.classList.add('picked-p1');
    if (redPicks.includes(f.id)) card.classList.add('picked-p2');

    card.innerHTML = `
      <div class="fighter-top">
        <span class="fighter-name" style="color:${f.auraColor}">${f.name}</span>
        <span class="fighter-style">${f.style}</span>
      </div>
      <div class="fighter-special">★ ${f.specialName}</div>
      <div class="fighter-desc">${f.desc}</div>
      <div class="fighter-stats">
        <span>HP ${f.hp}</span>
        <span>PWR ${f.power}</span>
        <span>SPD ${Math.round(f.speed * 10)}</span>
      </div>
    `;

    card.addEventListener('click', () => {
      sound.play('ui');
      const targetArr = pickingForTeam === TEAM.BLUE ? bluePicks : redPicks;
      const idx = targetArr.indexOf(f.id);
      if (idx >= 0) {
        if (targetArr.length > 1) targetArr.splice(idx, 1);
      } else {
        if (targetArr.length >= 3) targetArr.shift();
        targetArr.push(f.id);
      }
      if (gameMode === MODE.LOCAL && pickingForTeam === TEAM.BLUE && bluePicks.length === 3) {
        pickingForTeam = TEAM.RED;
      }
      updateSelectHeader();
      renderRosterUI();
    });
    rosterGrid.appendChild(card);
  });

  p1Slots.innerHTML = bluePicks
    .map((id) => `<span class="slot-chip" style="border-color:${getFighterById(id).auraColor}">${getFighterById(id).name}</span>`)
    .join('');

  p2Slots.innerHTML = redPicks
    .map((id) => `<span class="slot-chip" style="border-color:${getFighterById(id).auraColor}">${getFighterById(id).name}</span>`)
    .join('');
}

function updateSelectHeader() {
  if (gameMode === MODE.LOCAL) {
    p2TeamLabel.textContent = 'P2 RED TEAM:';
    selectTitle.textContent = pickingForTeam === TEAM.BLUE ? 'P1: PICK 3 BLUE INFIELDERS' : 'P2: PICK 3 RED INFIELDERS';
    selectSubtitle.textContent = 'Click fighters to swap slots. Click a team label below to switch who is picking.';
  } else {
    p2TeamLabel.textContent = 'CPU RED TEAM:';
    selectTitle.textContent = 'PICK YOUR 3 BLUE INFIELDERS';
    selectSubtitle.textContent = 'Click 3 fighters for your squad. 3 Outfielders auto-deploy around the enemy court!';
  }
}

function startMatch() {
  // Ensure 3 fighters per team
  while (bluePicks.length < 3) bluePicks.push(ROSTER[bluePicks.length].id);
  while (redPicks.length < 3) redPicks.push(ROSTER[(redPicks.length + 3) % ROSTER.length].id);

  vfx.reset();
  ai.setDifficulty(aiDifficulty);
  engine.reset(bluePicks, redPicks);
  appState = 'playing';
  showOnly(null);
  p2Strip.classList.toggle('hidden', gameMode !== MODE.LOCAL);
  sound.play('ui');

  if (gameMode === MODE.ONLINE_HOST && net.connected) {
    net.send({ type: 'start', bluePicks, redPicks });
  }
}

function showVictory() {
  appState = 'victory';
  const blueWon = engine.winner === TEAM.BLUE;
  victoryTitle.textContent = blueWon ? 'BLUE TEAM WINS!' : 'RED TEAM WINS!';
  victoryTitle.style.color = blueWon ? '#38e8ff' : '#ff4769';
  victoryStats.textContent =
    `Throws: ${engine.stats.throws[0]} vs ${engine.stats.throws[1]}  |  ` +
    `Catches: ${engine.stats.catches[0]} vs ${engine.stats.catches[1]}  |  ` +
    `Specials: ${engine.stats.specials[0]} vs ${engine.stats.specials[1]}`;
  showOnly(screenVictory);
}

// --- Network Event Wiring ---
net.onStatus = (msg) => {
  onlineStatus.textContent = msg;
};

net.onConnected = (isHost) => {
  if (isHost) {
    gameMode = MODE.ONLINE_HOST;
    startMatch();
  } else {
    gameMode = MODE.ONLINE_GUEST;
  }
};

net.onData = (msg) => {
  if (!msg || !msg.type) return;

  if (gameMode === MODE.ONLINE_HOST) {
    if (msg.type === 'inp') {
      remoteGuestInput = {
        dx: msg.dx || 0,
        dz: msg.dz || 0,
        throwPressed: remoteGuestInput.throwPressed || !!msg.t,
        catchPressed: remoteGuestInput.catchPressed || !!msg.c,
        jumpPressed: remoteGuestInput.jumpPressed || !!msg.j,
        switchPressed: remoteGuestInput.switchPressed || !!msg.sw,
        passPressed: false,
        dashPressed: remoteGuestInput.dashPressed || !!msg.d,
        hasAim: Boolean(msg.ha),
        aimX: msg.ax ?? 240,
        aimZ: msg.az ?? 174,
        qcfDir: msg.q || remoteGuestInput.qcfDir || 0,
        specialPressed: false,
      };
    } else if (msg.type === 'rematch') {
      startMatch();
    }
  } else if (gameMode === MODE.ONLINE_GUEST) {
    if (msg.type === 'start') {
      bluePicks = msg.bluePicks || DEFAULT_BLUE_TEAM;
      redPicks = msg.redPicks || DEFAULT_RED_TEAM;
      vfx.reset();
      engine.reset(bluePicks, redPicks);
      appState = 'playing';
      showOnly(null);
      p2Strip.classList.add('hidden');
    } else if (msg.type === 'snap') {
      engine.applySnapshot(msg.snap);
      if (engine.winner !== null && appState === 'playing') {
        showVictory();
      }
    } else if (msg.type === 'evt' && msg.evt) {
      const { type, payload } = msg.evt;
      if (type === 'sfx') sound.play(payload.name);
      if (type === 'burst') vfx.spawnBurst(payload.x, payload.y, payload.color, payload.count, payload.speed, payload.size);
      if (type === 'ring') vfx.spawnRing(payload.x, payload.y, payload.color, payload.maxR, payload.life);
      if (type === 'text') vfx.spawnText(payload.x, payload.y, payload.text, payload.color, payload.life);
      if (type === 'shake') vfx.addShake(payload.amount);
      if (type === 'flash') vfx.addFlash(payload.color, payload.frames);
    }
  }
};

net.onDisconnected = () => {
  if (appState === 'playing' || appState === 'victory') {
    appState = 'online';
    showOnly(screenOnline);
  }
};

// --- Button Listeners ---
btnSound.addEventListener('click', () => {
  const on = sound.toggle();
  btnSound.textContent = on ? 'SFX: ON' : 'SFX: OFF';
  if (on) sound.play('ui');
});

btnHelp.addEventListener('click', () => {
  sound.play('ui');
  screenHelp.classList.remove('hidden');
});

btnHelpClose.addEventListener('click', () => {
  sound.play('ui');
  screenHelp.classList.add('hidden');
});

btnMenu.addEventListener('click', () => {
  sound.play('ui');
  net.disconnect();
  appState = 'title';
  p2Strip.classList.remove('hidden');
  showOnly(screenTitle);
});

document.querySelectorAll('#ai-diff-group .pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.play('ui');
    document.querySelectorAll('#ai-diff-group .pill-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    aiDifficulty = btn.dataset.diff;
  });
});

document.getElementById('mode-ai').addEventListener('click', () => {
  sound.play('ui');
  gameMode = MODE.AI;
  pickingForTeam = TEAM.BLUE;
  appState = 'select';
  updateSelectHeader();
  renderRosterUI();
  showOnly(screenSelect);
});

document.getElementById('mode-local').addEventListener('click', () => {
  sound.play('ui');
  gameMode = MODE.LOCAL;
  pickingForTeam = TEAM.BLUE;
  appState = 'select';
  updateSelectHeader();
  renderRosterUI();
  showOnly(screenSelect);
});

document.getElementById('mode-online').addEventListener('click', () => {
  sound.play('ui');
  appState = 'online';
  hostCodeWrap.classList.add('hidden');
  onlineStatus.textContent = 'Choose Host or Join to connect.';
  showOnly(screenOnline);
});

document.querySelector('.team-label.blue').addEventListener('click', () => {
  pickingForTeam = TEAM.BLUE;
  updateSelectHeader();
});
document.querySelector('.team-label.red').addEventListener('click', () => {
  if (gameMode === MODE.LOCAL) {
    pickingForTeam = TEAM.RED;
    updateSelectHeader();
  }
});

document.getElementById('btn-select-back').addEventListener('click', () => {
  sound.play('ui');
  appState = 'title';
  showOnly(screenTitle);
});

document.getElementById('btn-random-teams').addEventListener('click', () => {
  sound.play('ui');
  const shuffled = [...ROSTER].sort(() => Math.random() - 0.5).map((f) => f.id);
  bluePicks = shuffled.slice(0, 3);
  redPicks = shuffled.slice(3, 6);
  renderRosterUI();
});

document.getElementById('btn-start-match').addEventListener('click', startMatch);

// Online buttons
document.getElementById('btn-host-room').addEventListener('click', () => {
  sound.play('ui');
  const code = net.hostRoom();
  if (code) {
    hostCodeText.textContent = code;
    hostCodeWrap.classList.remove('hidden');
  }
});

document.getElementById('btn-copy-code').addEventListener('click', () => {
  if (navigator.clipboard && hostCodeText.textContent) {
    navigator.clipboard.writeText(hostCodeText.textContent).catch(() => {});
    onlineStatus.textContent = `Copied room code ${hostCodeText.textContent}! Send it to your friend.`;
  }
});

document.getElementById('btn-join-room').addEventListener('click', () => {
  sound.play('ui');
  net.joinRoom(inputRoomCode.value);
});

document.getElementById('btn-online-back').addEventListener('click', () => {
  sound.play('ui');
  net.disconnect();
  appState = 'title';
  showOnly(screenTitle);
});

// Victory buttons
document.getElementById('btn-rematch').addEventListener('click', () => {
  if (gameMode === MODE.ONLINE_GUEST && net.connected) {
    net.send({ type: 'rematch' });
  } else {
    startMatch();
  }
});

document.getElementById('btn-change-teams').addEventListener('click', () => {
  sound.play('ui');
  if (gameMode === MODE.ONLINE_HOST || gameMode === MODE.ONLINE_GUEST) {
    net.disconnect();
    gameMode = MODE.AI;
  }
  appState = 'select';
  updateSelectHeader();
  renderRosterUI();
  showOnly(screenSelect);
});

document.getElementById('btn-victory-menu').addEventListener('click', () => {
  sound.play('ui');
  net.disconnect();
  appState = 'title';
  p2Strip.classList.remove('hidden');
  showOnly(screenTitle);
});

// --- Main 60Hz Fixed-Timestep Loop ---
let lastTime = performance.now();
let accumulator = 0;
const STEP_MS = 1000 / 60;

function tick() {
  if (appState === 'playing') {
    if (gameMode === MODE.ONLINE_GUEST) {
      // Guest plays on a horizontally mirrored view (always Left -> Right, so S->D->W works identically!)
      const myInp = input.poll(0);
      if (net.connected) {
        net.send({
          type: 'inp',
          dx: -myInp.dx,
          dz: myInp.dz,
          t: myInp.throwPressed ? 1 : 0,
          c: myInp.catchPressed ? 1 : 0,
          j: myInp.jumpPressed ? 1 : 0,
          sw: myInp.switchPressed ? 1 : 0,
          d: myInp.dashPressed ? 1 : 0,
          ha: myInp.hasAim ? 1 : 0,
          ax: CANVAS_W - Math.round(myInp.aimX),
          az: Math.round(myInp.aimZ),
          q: -(myInp.qcfDir || 0),
        });
      }
      vfx.update();
    } else {
      const p1Inp = input.poll(0);
      let p2Inp = emptyInput();

      if (gameMode === MODE.AI) {
        p2Inp = ai.getInput(engine);
      } else if (gameMode === MODE.LOCAL) {
        p2Inp = input.poll(1);
      } else if (gameMode === MODE.ONLINE_HOST) {
        p2Inp = { ...remoteGuestInput };
        remoteGuestInput.throwPressed = false;
        remoteGuestInput.catchPressed = false;
        remoteGuestInput.jumpPressed = false;
        remoteGuestInput.switchPressed = false;
        remoteGuestInput.dashPressed = false;
        remoteGuestInput.qcfDir = 0;
      }

      engine.step(p1Inp, p2Inp);

      if (gameMode === MODE.ONLINE_HOST && net.connected && engine.frame % 2 === 0) {
        net.send({ type: 'snap', snap: engine.serialize() });
      }

      if (engine.winner !== null) {
        if (gameMode === MODE.ONLINE_HOST && net.connected) {
          net.send({ type: 'snap', snap: engine.serialize() });
        }
        showVictory();
      }
    }
  } else {
    // Background idle animation on title screen
    vfx.update();
  }

  input.endFrame();
}

function loop(now) {
  const dt = Math.min(50, now - lastTime);
  lastTime = now;
  accumulator += dt;

  while (accumulator >= STEP_MS) {
    tick();
    accumulator -= STEP_MS;
  }

  const isMirrored = gameMode === MODE.ONLINE_GUEST;
  const myTeam = isMirrored ? TEAM.RED : TEAM.BLUE;
  const activeUnit = engine.getPlayer(engine.activeId[myTeam]);
  const aimState =
    appState === 'playing' && input.hasMouse
      ? {
          active: true,
          x: isMirrored ? CANVAS_W - input.mouseX : input.mouseX,
          z: input.mouseZ,
          color: myTeam === TEAM.BLUE ? '#38e8ff' : '#ff4769',
          qcfReady: Boolean(activeUnit && engine.ball.holderId === activeUnit.id && activeUnit.comboWindow > 0 && engine.aura[myTeam] >= 50),
        }
      : null;

  renderer.render(engine, vfx, aimState, isMirrored);
  requestAnimationFrame(loop);
}

// Initial render
renderRosterUI();
requestAnimationFrame(loop);
