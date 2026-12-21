// PeerJS Star-Topology WebRTC Manager — Supports up to 8 players (4v4) on static GitHub Pages!
const ROOM_PREFIX = 'auracourt-v2-';
const MAX_GUESTS = 7; // Host + 7 Guests = 8 total players (4v4)

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export class P2PNetwork {
  constructor() {
    this.peer = null;
    this.conns = new Map(); // Host: peerId -> DataConnection; Guest: 'host' -> DataConnection
    this.isHost = false;
    this.myId = 'host';
    this.roomCode = '';
    this.connected = false;

    this.onStatus = () => {};
    this.onHostReady = () => {};
    this.onGuestConnected = () => {};
    this.onPeerJoined = () => {};
    this.onPeerLeft = () => {};
    this.onData = () => {};
    this.onDisconnected = () => {};
  }

  disconnect() {
    this.connected = false;
    for (const conn of this.conns.values()) {
      try { conn.close(); } catch {}
    }
    this.conns.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
  }

  getPeerCount() {
    return this.conns.size;
  }

  hostRoom() {
    this.disconnect();
    if (typeof window.Peer === 'undefined') {
      this.onStatus('PeerJS failed to load. Check internet connection for Online P2P.');
      return null;
    }

    this.isHost = true;
    this.myId = 'host';
    this.roomCode = randomCode();
    this.onStatus(`Creating 4v4 room ${this.roomCode}...`);

    this.peer = new window.Peer(ROOM_PREFIX + this.roomCode);

    this.peer.on('open', () => {
      this.connected = true;
      this.onStatus(`Room ${this.roomCode} open! Share code for up to 8 players (4v4).`);
      this.onHostReady(this.roomCode);
    });

    this.peer.on('connection', (conn) => {
      if (this.conns.size >= MAX_GUESTS) {
        conn.on('open', () => {
          conn.send({ type: 'room_full' });
          setTimeout(() => conn.close(), 150);
        });
        return;
      }
      this._attachHostConnection(conn);
    });

    this.peer.on('error', (err) => {
      this.onStatus(`Connection error: ${err.type || err.message}`);
    });

    return this.roomCode;
  }

  joinRoom(rawCode) {
    this.disconnect();
    if (typeof window.Peer === 'undefined') {
      this.onStatus('PeerJS failed to load. Check internet connection for Online P2P.');
      return;
    }

    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      this.onStatus('Enter a valid 4-character room code.');
      return;
    }

    this.isHost = false;
    this.roomCode = code;
    this.onStatus(`Connecting to room ${code}...`);

    this.peer = new window.Peer();
    this.peer.on('open', (id) => {
      this.myId = id;
      const conn = this.peer.connect(ROOM_PREFIX + code, { reliable: false });
      this._attachGuestConnection(conn);
    });

    this.peer.on('error', (err) => {
      this.onStatus(`Could not join room ${code}: ${err.type || err.message}`);
    });
  }

  _attachHostConnection(conn) {
    const pid = conn.peer;
    conn.on('open', () => {
      this.conns.set(pid, conn);
      this.onPeerJoined(pid);
    });

    conn.on('data', (msg) => {
      this.onData(msg, pid);
    });

    conn.on('close', () => {
      if (this.conns.has(pid)) {
        this.conns.delete(pid);
        this.onPeerLeft(pid);
      }
    });

    conn.on('error', () => {
      if (this.conns.has(pid)) {
        this.conns.delete(pid);
        this.onPeerLeft(pid);
      }
    });
  }

  _attachGuestConnection(conn) {
    conn.on('open', () => {
      this.conns.set('host', conn);
      this.connected = true;
      this.onStatus(`Connected to room ${this.roomCode}!`);
      this.onGuestConnected(this.myId);
    });

    conn.on('data', (msg) => {
      this.onData(msg, 'host');
    });

    conn.on('close', () => {
      this.connected = false;
      this.conns.clear();
      this.onStatus('Disconnected from host.');
      this.onDisconnected();
    });

    conn.on('error', () => {
      this.connected = false;
      this.conns.clear();
      this.onStatus('Connection lost.');
      this.onDisconnected();
    });
  }

  sendTo(peerId, msg) {
    const conn = this.conns.get(peerId);
    if (conn && conn.open) {
      try { conn.send(msg); } catch {}
    }
  }

  broadcast(msg) {
    for (const conn of this.conns.values()) {
      if (conn && conn.open) {
        try { conn.send(msg); } catch {}
      }
    }
  }

  // Convenience: Guest sends to host; Host broadcasts to all guests
  send(msg) {
    if (this.isHost) {
      this.broadcast(msg);
    } else {
      this.sendTo('host', msg);
    }
  }
}
