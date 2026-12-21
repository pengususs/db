import { CANVAS_W, MODE, TEAM, ROLE, PHYSICS } from './constants.js';
import { ROSTER, DEFAULT_BLUE_TEAM, DEFAULT_RED_TEAM, getFighterById } from './roster.js';
import { GROUND_SPECIALS, AIR_SPECIALS, ULT_SPECIALS, getSpecialById } from './specials.js';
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

const lobbyTopBar = document.getElementById('lobby-top-bar');
const lobbyCodeText = document.getElementById('lobby-code-text');
const lobbyCountText = document.getElementById('lobby-count-text');
const btnLobbyCopy = document.getElementById('btn-lobby-copy');
const btnSwitchTeam = document.getElementById('btn-switch-team');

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

const btnSelectBack = document.getElementById('btn-select-back');
const btnRandomTeams = document.getElementById('btn-random-teams');
const btnStartMatch = document.getElementById('btn-start-match');
const btnChangeTeams = document.getElementById('btn-change-teams');

const selGround = document.getElementById('sel-ground');
const selAir = document.getElementById('sel-air');
const selUlt = document.getElementById('sel-ult');

const victoryTitle = document.getElementById('victory-title');
const victoryStats = document.getElementById('victory-stats');

// Core Instances
const vfx = new VFXManager();
const net = new P2PNetwork();
const input = new InputManager(canvas);
const renderer = new PixelRenderer(canvas);
const ai = new AIController('normal');

let appState = 'title'; // 'title' | 'select' | 'lobby' | 'online' | 'playing' | 'victory'
let gameMode = MODE.AI;
let aiDifficulty = 'normal';

let bluePicks = [...DEFAULT_BLUE_TEAM]; // 4 fighters
let redPicks = [...DEFAULT_RED_TEAM];   // 4 fighters
let pickingForTeam = TEAM.BLUE;

// Player custom 3-special loadouts (AI always uses fighter presets!)
let localLoadouts = [
  { ...getFighterById(DEFAULT_BLUE_TEAM[0]).defaultLoadout },
  { ...getFighterById(DEFAULT_RED_TEAM[0]).defaultLoadout },
];

// 4v4 Online Lobby State (authoritative on Host, synced to all Guests)
// seats[team][slot] = { peerId: string | null, label: string, fighterId: string, loadout: { ground, air, ult } | null }
let lobbySeats = [
  DEFAULT_BLUE_TEAM.map((fid) => ({ peerId: null, label: 'AI', fighterId: fid, loadout: null })),
  DEFAULT_RED_TEAM.map((fid) => ({ peerId: null, label: 'AI', fighterId: fid, loadout: null })),
];
let nextPlayerNumber = 1;

function populateLoadoutDropdowns() {
  const fill = (el, list) => {
    el.innerHTML = list.map((s) => `<option value="${s.id}" title="${s.desc}">${s.name}</option>`).join('');
  };
  fill(selGround, GROUND_SPECIALS);
  fill(selAir, AIR_SPECIALS);
  fill(selUlt, ULT_SPECIALS);
}

function getActiveCustomLoadout() {
  if (appState === 'lobby') {
    const mySeat = findSeatByPeer(net.myId);
    if (mySeat) {
      if (!mySeat.seat.loadout) {
        mySeat.seat.loadout = { ...getFighterById(mySeat.seat.fighterId).defaultLoadout };
      }
      return mySeat.seat.loadout;
    }
  }
  return localLoadouts[gameMode === MODE.LOCAL ? pickingForTeam : TEAM.BLUE];
}

function syncLoadoutDropdownsUI() {
  const lo = getActiveCustomLoadout();
  if (!lo) return;
  selGround.value = lo.ground;
  selAir.value = lo.air;
  selUlt.value = lo.ult;
}

// Per-peer remote input buffers on Host: peerId -> InputObject
const remoteInputs = new Map();
// Track each peer's currently controlled unit ID (allows hopping to an alive AI teammate if KO'd!)
const peerUnitOverride = new Map();

const engine = new DodgeballEngine(vfx, (evt) => {
  if (gameMode === MODE.ONLINE_HOST && net.connected) {
    net.broadcast({ type: 'evt', evt });
  }
});

// --- Lobby Seat Helpers ---
function initHostLobby() {
  nextPlayerNumber = 2;
  lobbySeats = [
    DEFAULT_BLUE_TEAM.map((fid) => ({ peerId: null, label: 'AI', fighterId: fid, loadout: null })),
    DEFAULT_RED_TEAM.map((fid) => ({ peerId: null, label: 'AI', fighterId: fid, loadout: null })),
  ];
  lobbySeats[TEAM.BLUE][0] = {
    peerId: 'host',
    label: 'P1',
    fighterId: DEFAULT_BLUE_TEAM[0],
    loadout: { ...localLoadouts[0] },
  };
}

function findSeatByPeer(peerId) {
  for (let t = 0; t < 2; t++) {
    for (let s = 0; s < 4; s++) {
      if (lobbySeats[t][s].peerId === peerId) {
        return { team: t, slot: s, seat: lobbySeats[t][s] };
      }
    }
  }
  return null;
}

function countTeamHumans(team) {
  return lobbySeats[team].filter((s) => s.peerId !== null).length;
}

function countTotalHumans() {
  return countTeamHumans(0) + countTeamHumans(1);
}

function assignPeerToLobby(peerId) {
  if (findSeatByPeer(peerId)) return;
  const blueCount = countTeamHumans(TEAM.BLUE);
  const redCount = countTeamHumans(TEAM.RED);
  // Balance teams: prefer the team with fewer humans
  const targetTeam = redCount <= blueCount && redCount < 4 ? TEAM.RED : blueCount < 4 ? TEAM.BLUE : TEAM.RED;
  const slotIdx = lobbySeats[targetTeam].findIndex((s) => s.peerId === null);
  if (slotIdx === -1) return;

  lobbySeats[targetTeam][slotIdx].peerId = peerId;
  lobbySeats[targetTeam][slotIdx].label = `P${nextPlayerNumber++}`;
  lobbySeats[targetTeam][slotIdx].loadout = { ...getFighterById(lobbySeats[targetTeam][slotIdx].fighterId).defaultLoadout };
  remoteInputs.set(peerId, emptyInput());
  broadcastLobbyState();
}

function removePeerFromLobby(peerId) {
  const found = findSeatByPeer(peerId);
  if (found) {
    found.seat.peerId = null;
    found.seat.label = 'AI';
    found.seat.loadout = null;
  }
  remoteInputs.delete(peerId);
  peerUnitOverride.delete(peerId);
  broadcastLobbyState();
}

function switchPeerTeam(peerId) {
  const found = findSeatByPeer(peerId);
  if (!found) return;
  const otherTeam = 1 - found.team;
  const openSlot = lobbySeats[otherTeam].findIndex((s) => s.peerId === null);
  if (openSlot === -1) return;

  const { label, fighterId, loadout } = found.seat;
  found.seat.peerId = null;
  found.seat.label = 'AI';
  found.seat.loadout = null;

  lobbySeats[otherTeam][openSlot].peerId = peerId;
  lobbySeats[otherTeam][openSlot].label = label;
  lobbySeats[otherTeam][openSlot].fighterId = fighterId;
  lobbySeats[otherTeam][openSlot].loadout = loadout;
  broadcastLobbyState();
}

function setPeerFighter(peerId, fighterId) {
  const found = findSeatByPeer(peerId);
  if (!found) return;
  found.seat.fighterId = fighterId;
  broadcastLobbyState();
}

function setPeerLoadout(peerId, loadout) {
  const found = findSeatByPeer(peerId);
  if (!found || !loadout) return;
  found.seat.loadout = {
    ground: loadout.ground || GROUND_SPECIALS[0].id,
    air: loadout.air || AIR_SPECIALS[0].id,
    ult: loadout.ult || ULT_SPECIALS[0].id,
  };
  broadcastLobbyState();
}

function randomizeLobbyAI() {
  const used = new Set();
  for (let t = 0; t < 2; t++) {
    for (let s = 0; s < 4; s++) {
      if (lobbySeats[t][s].peerId !== null) used.add(lobbySeats[t][s].fighterId);
    }
  }
  const pool = [...ROSTER].map((f) => f.id).sort(() => Math.random() - 0.5);
  let pi = 0;
  for (let t = 0; t < 2; t++) {
    for (let s = 0; s < 4; s++) {
      if (lobbySeats[t][s].peerId === null) {
        lobbySeats[t][s].fighterId = pool[pi % pool.length];
        pi++;
      }
    }
  }
  broadcastLobbyState();
}

function broadcastLobbyState() {
  if (gameMode === MODE.ONLINE_HOST) {
    net.broadcast({
      type: 'lobby_state',
      roomCode: net.roomCode,
      seats: lobbySeats,
    });
  }
  if (appState === 'lobby') {
    updateSelectHeader();
    renderRosterUI();
  }
}

function openOnlineLobby() {
  appState = 'lobby';
  lobbyTopBar.classList.remove('hidden');
  lobbyCodeText.textContent = net.roomCode || '----';
  updateSelectHeader();
  renderRosterUI();
  showOnly(screenSelect);
}

// --- UI Screen Helpers ---
function showOnly(screenEl) {
  [screenTitle, screenSelect, screenOnline, screenVictory].forEach((el) => el.classList.add('hidden'));
  if (screenEl) screenEl.classList.remove('hidden');
  btnMenu.classList.toggle('hidden', screenEl === screenTitle);
}

function renderRosterUI() {
  rosterGrid.innerHTML = '';
  const isLobby = appState === 'lobby';
  const mySeat = isLobby ? findSeatByPeer(net.myId) : null;

  ROSTER.forEach((f) => {
    const card = document.createElement('div');
    card.className = 'fighter-card';

    let badge = '';
    if (isLobby) {
      const bluePicked = lobbySeats[TEAM.BLUE].find((s) => s.peerId && s.fighterId === f.id);
      const redPicked = lobbySeats[TEAM.RED].find((s) => s.peerId && s.fighterId === f.id);
      if (mySeat && mySeat.seat.fighterId === f.id) {
        card.classList.add(mySeat.team === TEAM.BLUE ? 'picked-p1' : 'picked-p2');
        badge = `<span class="draft-badge ${mySeat.team === TEAM.BLUE ? 'blue' : 'red'}">YOU</span>`;
      } else if (bluePicked) {
        card.classList.add('picked-p1');
        badge = `<span class="draft-badge blue">${bluePicked.label}</span>`;
      } else if (redPicked) {
        card.classList.add('picked-p2');
        badge = `<span class="draft-badge red">${redPicked.label}</span>`;
      }
    } else {
      if (bluePicks.includes(f.id)) card.classList.add('picked-p1');
      if (redPicks.includes(f.id)) card.classList.add('picked-p2');
    }

    const gName = getSpecialById(f.defaultLoadout.ground).name;
    const uName = getSpecialById(f.defaultLoadout.ult).name;
    card.innerHTML = `
      ${badge}
      <div class="fighter-top">
        <span class="fighter-name" style="color:${f.auraColor}">${f.name}</span>
        <span class="fighter-style">${f.style}</span>
      </div>
      <div class="fighter-desc">${f.desc}</div>
      <div class="fighter-special">AI: ${gName} / ${uName.split(' ')[0]}</div>
      <div class="fighter-stats">
        <span>HP ${f.hp}</span>
        <span>PWR ${f.power}</span>
        <span>SPD ${Math.round(f.speed * 10)}</span>
      </div>
    `;

    card.addEventListener('click', () => {
      sound.play('ui');
      if (isLobby) {
        if (gameMode === MODE.ONLINE_HOST) {
          setPeerFighter('host', f.id);
        } else {
          net.send({ type: 'lobby_pick', fighterId: f.id });
        }
        return;
      }

      const targetArr = pickingForTeam === TEAM.BLUE ? bluePicks : redPicks;
      const idx = targetArr.indexOf(f.id);
      if (idx >= 0) {
        if (targetArr.length > 1) targetArr.splice(idx, 1);
      } else {
        if (targetArr.length >= 4) targetArr.shift();
        targetArr.push(f.id);
      }
      if (gameMode === MODE.LOCAL && pickingForTeam === TEAM.BLUE && bluePicks.length === 4) {
        pickingForTeam = TEAM.RED;
      }
      updateSelectHeader();
      renderRosterUI();
    });
    rosterGrid.appendChild(card);
  });

  if (isLobby) {
    const renderLobbySlots = (team) =>
      lobbySeats[team]
        .map((s) => {
          const f = getFighterById(s.fighterId);
          const isMe = s.peerId === net.myId;
          const tag = isMe ? `${s.label}*` : s.label;
          return `<span class="slot-chip" style="border-color:${s.peerId ? f.auraColor : '#334155'}">${tag}:${f.name}</span>`;
        })
        .join('');
    p1Slots.innerHTML = renderLobbySlots(TEAM.BLUE);
    p2Slots.innerHTML = renderLobbySlots(TEAM.RED);
  } else {
    const renderLocalSlots = (picks) =>
      picks
        .map((id) => {
          const f = getFighterById(id);
          return `<span class="slot-chip" style="border-color:${f.auraColor}">${f.name}</span>`;
        })
        .join('');
    p1Slots.innerHTML = renderLocalSlots(bluePicks);
    p2Slots.innerHTML = renderLocalSlots(redPicks);
  }
  syncLoadoutDropdownsUI();
}

function updateSelectHeader() {
  if (appState === 'lobby') {
    lobbyTopBar.classList.remove('hidden');
    lobbyCodeText.textContent = net.roomCode || '----';
    lobbyCountText.textContent = `${countTotalHumans()} / 8 HUMANS (AI FILLS REST)`;
    p2TeamLabel.textContent = 'RED (4):';

    const mySeat = findSeatByPeer(net.myId);
    const teamText = mySeat ? (mySeat.team === TEAM.BLUE ? 'BLUE TEAM' : 'RED TEAM') : 'SPECTATOR';
    selectTitle.textContent = `4v4 LOBBY — PICK YOUR FIGHTER (${teamText})`;
    selectTitle.style.color = mySeat && mySeat.team === TEAM.RED ? '#ff4769' : '#38e8ff';
    selectSubtitle.textContent =
      gameMode === MODE.ONLINE_HOST
        ? 'Share the room code with up to 7 friends! Click any fighter to pick yours, then hit START 4v4 MATCH.'
        : 'Click any fighter to pick yours, or Switch Team. Waiting for Host to start the match...';

    btnRandomTeams.textContent = 'RANDOMIZE AI';
    btnRandomTeams.classList.toggle('hidden', gameMode !== MODE.ONLINE_HOST);
    btnStartMatch.textContent = 'START 4v4 MATCH';
    btnStartMatch.classList.toggle('hidden', gameMode !== MODE.ONLINE_HOST);
    return;
  }

  lobbyTopBar.classList.add('hidden');
  selectTitle.style.color = '#ffd447';
  btnRandomTeams.textContent = 'RANDOMIZE';
  btnRandomTeams.classList.remove('hidden');
  btnStartMatch.textContent = 'START MATCH';
  btnStartMatch.classList.remove('hidden');

  if (gameMode === MODE.LOCAL) {
    p2TeamLabel.textContent = 'P2 RED (4):';
    selectTitle.textContent = pickingForTeam === TEAM.BLUE ? 'P1: PICK 4 BLUE INFIELDERS' : 'P2: PICK 4 RED INFIELDERS';
    selectSubtitle.textContent = 'Click fighters to swap slots. Click a team label below to switch who is picking.';
  } else {
    p2TeamLabel.textContent = 'CPU RED (4):';
    selectTitle.textContent = 'PICK YOUR 4 BLUE INFIELDERS';
    selectSubtitle.textContent = 'Choose 4 fighters from the 12-fighter roster. 3 Outfielders auto-deploy around the enemy court!';
  }
}

function buildSeatListForEngine() {
  const list = [];
  for (let t = 0; t < 2; t++) {
    for (let s = 0; s < 4; s++) {
      const seat = lobbySeats[t][s];
      if (seat.peerId !== null) {
        list.push({ team: t, slot: s, label: seat.label, peerId: seat.peerId });
      }
    }
  }
  return list;
}

function startMatch() {
  vfx.reset();
  ai.setDifficulty(aiDifficulty);
  peerUnitOverride.clear();

  if (gameMode === MODE.ONLINE_HOST) {
    bluePicks = lobbySeats[TEAM.BLUE].map((s) => s.fighterId);
    redPicks = lobbySeats[TEAM.RED].map((s) => s.fighterId);
    // Human seats get their custom 3-special loadout; AI seats get null (-> fighter preset!)
    const blueLoadouts = lobbySeats[TEAM.BLUE].map((s) => (s.peerId ? s.loadout : null));
    const redLoadouts = lobbySeats[TEAM.RED].map((s) => (s.peerId ? s.loadout : null));
    engine.reset(bluePicks, redPicks, blueLoadouts, redLoadouts);
    const seats = buildSeatListForEngine();
    engine.setHumanSeats(seats);

    appState = 'playing';
    showOnly(null);
    p2Strip.classList.add('hidden');
    sound.play('ui');

    net.broadcast({
      type: 'start',
      bluePicks,
      redPicks,
      blueLoadouts,
      redLoadouts,
      seats,
    });
    return;
  }

  while (bluePicks.length < 4) bluePicks.push(ROSTER[bluePicks.length].id);
  while (redPicks.length < 4) redPicks.push(ROSTER[(redPicks.length + 4) % ROSTER.length].id);

  // Player team gets custom 3-special loadout; CPU AI team uses each AI fighter's preset!
  const blueLoadouts = [localLoadouts[0], localLoadouts[0], localLoadouts[0], localLoadouts[0]];
  const redLoadouts =
    gameMode === MODE.LOCAL
      ? [localLoadouts[1], localLoadouts[1], localLoadouts[1], localLoadouts[1]]
      : [null, null, null, null];

  engine.reset(bluePicks, redPicks, blueLoadouts, redLoadouts);
  engine.setHumanSeats([]);
  appState = 'playing';
  showOnly(null);
  p2Strip.classList.toggle('hidden', gameMode !== MODE.LOCAL);
  sound.play('ui');
}

function showVictory() {
  appState = 'victory';
  const blueWon = engine.winner === TEAM.BLUE;
  const isOnline = gameMode === MODE.ONLINE_HOST || gameMode === MODE.ONLINE_GUEST;
  btnChangeTeams.textContent = isOnline ? 'BACK TO LOBBY' : 'CHANGE TEAMS';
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

net.onHostReady = () => {
  gameMode = MODE.ONLINE_HOST;
  initHostLobby();
  openOnlineLobby();
};

net.onGuestConnected = () => {
  gameMode = MODE.ONLINE_GUEST;
  openOnlineLobby();
};

net.onPeerJoined = (peerId) => {
  assignPeerToLobby(peerId);
  // If match is already in progress, sync them into the live match!
  if (appState === 'playing') {
    const seats = buildSeatListForEngine();
    engine.setHumanSeats(seats);
    net.sendTo(peerId, { type: 'start', bluePicks, redPicks, seats });
  }
};

net.onPeerLeft = (peerId) => {
  removePeerFromLobby(peerId);
  if (appState === 'playing') {
    engine.setHumanSeats(buildSeatListForEngine());
  }
};

net.onData = (msg, fromPeerId) => {
  if (!msg || !msg.type) return;

  if (msg.type === 'room_full') {
    onlineStatus.textContent = 'Room is full (8/8 players)!';
    net.disconnect();
    return;
  }

  if (gameMode === MODE.ONLINE_HOST) {
    if (msg.type === 'lobby_pick' && msg.fighterId) {
      setPeerFighter(fromPeerId, msg.fighterId);
    } else if (msg.type === 'lobby_loadout' && msg.loadout) {
      setPeerLoadout(fromPeerId, msg.loadout);
    } else if (msg.type === 'lobby_switch') {
      switchPeerTeam(fromPeerId);
    } else if (msg.type === 'inp') {
      const prev = remoteInputs.get(fromPeerId) || emptyInput();
      remoteInputs.set(fromPeerId, {
        dx: msg.dx || 0,
        dz: msg.dz || 0,
        throwPressed: prev.throwPressed || !!msg.t,
        catchPressed: prev.catchPressed || !!msg.c,
        jumpPressed: prev.jumpPressed || !!msg.j,
        switchPressed: prev.switchPressed || !!msg.sw,
        passPressed: false,
        dashPressed: prev.dashPressed || !!msg.d,
        hasAim: Boolean(msg.ha),
        aimX: msg.ax ?? 240,
        aimZ: msg.az ?? 174,
        specialPressed: prev.specialPressed || !!msg.sp,
        ultPressed: prev.ultPressed || !!msg.u,
      });
    } else if (msg.type === 'rematch') {
      startMatch();
    } else if (msg.type === 'return_lobby') {
      openOnlineLobby();
      broadcastLobbyState();
    }
    return;
  }

  if (gameMode === MODE.ONLINE_GUEST) {
    if (msg.type === 'lobby_state') {
      lobbySeats = msg.seats;
      if (msg.roomCode) net.roomCode = msg.roomCode;
      if (appState !== 'playing') {
        openOnlineLobby();
      }
    } else if (msg.type === 'start') {
      bluePicks = msg.bluePicks || DEFAULT_BLUE_TEAM;
      redPicks = msg.redPicks || DEFAULT_RED_TEAM;
      vfx.reset();
      engine.reset(bluePicks, redPicks, msg.blueLoadouts || [], msg.redLoadouts || []);
      if (msg.seats) engine.setHumanSeats(msg.seats);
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
  if (appState === 'playing' || appState === 'victory' || appState === 'lobby') {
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
  onlineStatus.textContent = 'Create a 4v4 lobby or enter a friend\'s room code.';
  showOnly(screenOnline);
});

document.querySelector('.team-label.blue').addEventListener('click', () => {
  if (appState === 'select') {
    pickingForTeam = TEAM.BLUE;
    updateSelectHeader();
  }
});
document.querySelector('.team-label.red').addEventListener('click', () => {
  if (appState === 'select' && gameMode === MODE.LOCAL) {
    pickingForTeam = TEAM.RED;
    updateSelectHeader();
  }
});

btnLobbyCopy.addEventListener('click', () => {
  if (navigator.clipboard && net.roomCode) {
    navigator.clipboard.writeText(net.roomCode).catch(() => {});
    btnLobbyCopy.textContent = 'COPIED!';
    setTimeout(() => { btnLobbyCopy.textContent = 'COPY'; }, 1200);
  }
});

btnSwitchTeam.addEventListener('click', () => {
  sound.play('ui');
  if (gameMode === MODE.ONLINE_HOST) {
    switchPeerTeam('host');
  } else if (gameMode === MODE.ONLINE_GUEST) {
    net.send({ type: 'lobby_switch' });
  }
});

btnSelectBack.addEventListener('click', () => {
  sound.play('ui');
  if (appState === 'lobby') {
    net.disconnect();
    appState = 'online';
    showOnly(screenOnline);
    return;
  }
  appState = 'title';
  showOnly(screenTitle);
});

btnRandomTeams.addEventListener('click', () => {
  sound.play('ui');
  if (appState === 'lobby' && gameMode === MODE.ONLINE_HOST) {
    randomizeLobbyAI();
    return;
  }
  const shuffled = [...ROSTER].sort(() => Math.random() - 0.5).map((f) => f.id);
  bluePicks = shuffled.slice(0, 4);
  redPicks = shuffled.slice(4, 8);
  renderRosterUI();
});

btnStartMatch.addEventListener('click', startMatch);

function onLoadoutDropdownChange() {
  sound.play('ui');
  const next = { ground: selGround.value, air: selAir.value, ult: selUlt.value };
  if (appState === 'lobby') {
    if (gameMode === MODE.ONLINE_HOST) {
      setPeerLoadout('host', next);
    } else {
      net.send({ type: 'lobby_loadout', loadout: next });
    }
  } else {
    localLoadouts[gameMode === MODE.LOCAL ? pickingForTeam : TEAM.BLUE] = next;
  }
}

selGround.addEventListener('change', onLoadoutDropdownChange);
selAir.addEventListener('change', onLoadoutDropdownChange);
selUlt.addEventListener('change', onLoadoutDropdownChange);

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
    onlineStatus.textContent = `Copied room code ${hostCodeText.textContent}! Send it to your friends.`;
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

btnChangeTeams.addEventListener('click', () => {
  sound.play('ui');
  if (gameMode === MODE.ONLINE_HOST && net.connected) {
    openOnlineLobby();
    broadcastLobbyState();
    return;
  }
  if (gameMode === MODE.ONLINE_GUEST && net.connected) {
    net.send({ type: 'return_lobby' });
    openOnlineLobby();
    return;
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

// --- Resolve which player unit each online human controls this frame ---
function resolvePeerUnitId(peerId, team, slot, label, takenUnits) {
  const baseIdx = team === TEAM.BLUE ? 0 : 7;
  const homeUnitId = baseIdx + slot;

  // Every online human strictly controls their own dedicated infield character while alive!
  const homeUnit = engine.getPlayer(homeUnitId);
  if (homeUnit && homeUnit.alive) {
    peerUnitOverride.set(peerId, homeUnitId);
    homeUnit.seatLabel = label;
    return homeUnitId;
  }

  // If this human's dedicated character is KO'd, let them take over an unclaimed alive AI teammate on their team
  let curId = peerUnitOverride.get(peerId);
  const cur = curId !== undefined ? engine.getPlayer(curId) : null;
  if (cur && cur.alive && cur.team === team && cur.role === ROLE.INFIELD && !takenUnits.has(curId)) {
    cur.seatLabel = label;
    return curId;
  }
  const availableAI = engine
    .getTeamPlayers(team, true, true)
    .find((u) => !u.seatLabel && !takenUnits.has(u.id));
  if (availableAI) {
    peerUnitOverride.set(peerId, availableAI.id);
    availableAI.seatLabel = label;
    return availableAI.id;
  }
  return null;
}

function getMyControlledUnitId() {
  if (gameMode === MODE.ONLINE_HOST || gameMode === MODE.ONLINE_GUEST) {
    const mySeat = findSeatByPeer(net.myId);
    if (!mySeat) return null;
    // Match strictly by our synced seatLabel so the indicator ONLY ever hovers over our own character!
    const owned = engine.players.find((p) => p.alive && p.seatLabel === mySeat.seat.label);
    return owned ? owned.id : null;
  }
  return engine.activeId[TEAM.BLUE];
}

// --- Main 60Hz Fixed-Timestep Loop ---
let lastTime = performance.now();
let accumulator = 0;
const STEP_MS = 1000 / 60;

function tick() {
  if (appState === 'playing') {
    if (gameMode === MODE.ONLINE_GUEST) {
      const mySeat = findSeatByPeer(net.myId);
      const isMirrored = Boolean(mySeat && mySeat.team === TEAM.RED);
      const myInp = input.poll(0);
      if (net.connected) {
        net.send({
          type: 'inp',
          dx: isMirrored ? -myInp.dx : myInp.dx,
          dz: myInp.dz,
          t: myInp.throwPressed ? 1 : 0,
          c: myInp.catchPressed ? 1 : 0,
          j: myInp.jumpPressed ? 1 : 0,
          sw: myInp.switchPressed ? 1 : 0,
          d: myInp.dashPressed ? 1 : 0,
          ha: myInp.hasAim ? 1 : 0,
          ax: isMirrored ? CANVAS_W - Math.round(myInp.aimX) : Math.round(myInp.aimX),
          az: Math.round(myInp.aimZ),
          sp: myInp.specialPressed ? 1 : 0,
          u: myInp.ultPressed ? 1 : 0,
        });
      }
      vfx.update();
    } else if (gameMode === MODE.ONLINE_HOST) {
      const unitInputs = new Map();
      const takenUnits = new Set();

      // Recompute live seat labels each frame so indicators ONLY appear on characters owned by a human
      for (const p of engine.players) p.seatLabel = '';

      // Host's own input (automatically mirrors if Host switched to Red team!)
      const hostSeat = findSeatByPeer('host');
      const hostRaw = input.poll(0);
      if (hostSeat) {
        const hostMirrored = hostSeat.team === TEAM.RED;
        const hostInp = hostMirrored
          ? {
              ...hostRaw,
              dx: -hostRaw.dx,
              aimX: CANVAS_W - hostRaw.aimX,
            }
          : hostRaw;
        const uid = resolvePeerUnitId('host', hostSeat.team, hostSeat.slot, hostSeat.seat.label, takenUnits);
        if (uid !== null) {
          takenUnits.add(uid);
          unitInputs.set(uid, hostInp);
        }
      }

      // All connected Guests' inputs
      for (let t = 0; t < 2; t++) {
        for (let s = 0; s < 4; s++) {
          const seat = lobbySeats[t][s];
          if (!seat.peerId || seat.peerId === 'host') continue;
          const gInp = remoteInputs.get(seat.peerId) || emptyInput();
          const uid = resolvePeerUnitId(seat.peerId, t, s, seat.label, takenUnits);
          if (uid !== null) {
            takenUnits.add(uid);
            unitInputs.set(uid, { ...gInp });
          }

          // Clear edge-triggered flags after consuming
          gInp.throwPressed = false;
          gInp.catchPressed = false;
          gInp.jumpPressed = false;
          gInp.switchPressed = false;
          gInp.dashPressed = false;
          gInp.specialPressed = false;
          gInp.ultPressed = false;
        }
      }

      engine.stepMulti(unitInputs, ai);

      if (net.connected && engine.frame % 2 === 0) {
        net.broadcast({ type: 'snap', snap: engine.serialize() });
      }

      if (engine.winner !== null) {
        if (net.connected) {
          net.broadcast({ type: 'snap', snap: engine.serialize() });
        }
        showVictory();
      }
    } else {
      // VS AI or Local 2P (4v4 with AI teammates filling remaining slots!)
      const p1Inp = input.poll(0);
      if (gameMode === MODE.AI) {
        const p1UnitId = engine.activeId[TEAM.BLUE];
        const unitInputs = new Map([[p1UnitId, p1Inp]]);
        // Allow Q/E switching for Blue solo player
        if (p1Inp.switchPressed && engine.ball.holderId !== p1UnitId) {
          const alive = engine.getTeamPlayers(TEAM.BLUE, true, true);
          if (alive.length > 1) {
            const idx = alive.findIndex((u) => u.id === p1UnitId);
            engine.activeId[TEAM.BLUE] = alive[(idx + 1) % alive.length].id;
            engine.emitEvent('sfx', { name: 'ui' });
          }
        }
        engine.stepMulti(unitInputs, ai);
      } else {
        const p2Inp = input.poll(1);
        engine.step(p1Inp, p2Inp, null);
      }

      if (engine.winner !== null) {
        showVictory();
      }
    }
  } else {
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

  let myTeam = TEAM.BLUE;
  let isMirrored = false;
  if (gameMode === MODE.ONLINE_HOST || gameMode === MODE.ONLINE_GUEST) {
    const mySeat = findSeatByPeer(net.myId);
    if (mySeat) {
      myTeam = mySeat.team;
      isMirrored = myTeam === TEAM.RED;
    }
  }

  const myPlayerId = getMyControlledUnitId();
  const activeUnit = myPlayerId !== null ? engine.getPlayer(myPlayerId) : null;
  const aimState =
    appState === 'playing'
      ? {
          active: input.hasMouse,
          x: isMirrored ? CANVAS_W - input.mouseX : input.mouseX,
          z: input.mouseZ,
          color: myTeam === TEAM.BLUE ? '#38e8ff' : '#ff4769',
          qcfReady: Boolean(activeUnit && engine.ball.holderId === activeUnit.id && engine.aura[myTeam] >= PHYSICS.specialCost),
          myPlayerId,
        }
      : null;

  renderer.render(engine, vfx, aimState, isMirrored);
  requestAnimationFrame(loop);
}

// Initial render
populateLoadoutDropdowns();
renderRosterUI();
requestAnimationFrame(loop);
