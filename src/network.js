// PeerJS WebRTC Room-Code Manager (works natively on static GitHub Pages!)
const ROOM_PREFIX = 'auracourt-v1-';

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
    this.conn = null;
    this.isHost = false;
    this.roomCode = '';
    this.connected = false;
    this.onStatus = () => {};
    this.onConnected = () => {};
    this.onData = () => {};
    this.onDisconnected = () => {};
  }

  disconnect() {
    this.connected = false;
    if (this.conn) {
      try { this.conn.close(); } catch {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
  }

  hostRoom() {
    this.disconnect();
    if (typeof window.Peer === 'undefined') {
      this.onStatus('PeerJS failed to load. Check internet connection for Online P2P.');
      return null;
    }

    this.isHost = true;
    this.roomCode = randomCode();
    this.onStatus(`Creating room ${this.roomCode}...`);

    this.peer = new window.Peer(ROOM_PREFIX + this.roomCode);

    this.peer.on('open', () => {
      this.onStatus(`Room ${this.roomCode} ready! Waiting for friend to join...`);
    });

    this.peer.on('connection', (conn) => {
      if (this.conn) {
        conn.close();
        return;
      }
      this._attachConnection(conn);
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
    this.peer.on('open', () => {
      const conn = this.peer.connect(ROOM_PREFIX + code, { reliable: false });
      this._attachConnection(conn);
    });

    this.peer.on('error', (err) => {
      this.onStatus(`Could not join room ${code}: ${err.type || err.message}`);
    });
  }

  _attachConnection(conn) {
    this.conn = conn;
    conn.on('open', () => {
      this.connected = true;
      this.onStatus(`Connected to room ${this.roomCode}! Starting match...`);
      this.onConnected(this.isHost);
    });

    conn.on('data', (msg) => {
      this.onData(msg);
    });

    conn.on('close', () => {
      this.connected = false;
      this.onStatus('Opponent disconnected.');
      this.onDisconnected();
    });

    conn.on('error', () => {
      this.connected = false;
      this.onStatus('Connection lost.');
      this.onDisconnected();
    });
  }

  send(msg) {
    if (this.conn && this.connected) {
      try {
        this.conn.send(msg);
      } catch {}
    }
  }
}
