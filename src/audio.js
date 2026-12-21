// Procedural Retro Web Audio SFX Synthesizer (zero external audio files needed)
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    return this.enabled;
  }

  play(name) {
    if (!this.enabled) return;
    try {
      this.init();
      if (!this.ctx || !Number.isFinite(this.ctx.currentTime)) return;

      const now = this.ctx.currentTime;
      switch (name) {
      case 'throw':
        this._tone(420, 140, 0.11, 'square', 0.14, now);
        break;
      case 'dash_throw':
        this._tone(580, 120, 0.15, 'sawtooth', 0.18, now);
        break;
      case 'pass':
        this._tone(520, 740, 0.08, 'triangle', 0.12, now);
        break;
      case 'jump':
        this._tone(240, 520, 0.1, 'square', 0.09, now);
        break;
      case 'catch':
        this._tone(340, 620, 0.09, 'triangle', 0.16, now);
        break;
      case 'perfect_catch':
        this._tone(523, 1046, 0.12, 'square', 0.16, now);
        this._tone(784, 1568, 0.18, 'triangle', 0.16, now + 0.06);
        break;
      case 'hit':
        this._noise(0.14, 0.22, now);
        this._tone(160, 55, 0.16, 'sawtooth', 0.2, now);
        break;
      case 'special_hit':
        this._noise(0.24, 0.28, now);
        this._tone(210, 40, 0.28, 'sawtooth', 0.24, now);
        this._tone(110, 35, 0.3, 'square', 0.18, now + 0.03);
        break;
      case 'special_launch':
        this._tone(220, 880, 0.18, 'sawtooth', 0.16, now);
        this._tone(440, 1180, 0.22, 'square', 0.12, now + 0.05);
        break;
      case 'bounce':
        this._tone(210, 120, 0.06, 'triangle', 0.09, now);
        break;
      case 'ko':
        this._tone(440, 180, 0.25, 'sawtooth', 0.18, now);
        this._tone(330, 90, 0.35, 'square', 0.16, now + 0.12);
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((freq, i) => {
          this._tone(freq, freq * 1.02, 0.16, 'square', 0.13, now + i * 0.1);
        });
        break;
      case 'ui':
        this._tone(660, 880, 0.05, 'square', 0.08, now);
        break;
      case 'charge_ready':
        this._tone(520, 780, 0.09, 'triangle', 0.06, now);
        break;
      default:
        break;
      }
    } catch {
      // Never let WebAudio errors interrupt gameplay
    }
  }

  _tone(startFreq, endFreq, duration, type, gainVal, startTime) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    gain.gain.setValueAtTime(gainVal, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  _noise(duration, gainVal, startTime) {
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    noise.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(startTime);
  }
}

export const sound = new SoundEngine();
