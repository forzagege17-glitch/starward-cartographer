// audio.js — synthesized sound for STARWARD CARTOGRAPHER. Every effect is
// a small WebAudio oscillator figure: scan pings, a warp hum, pickup
// chimes, alarms and a quiet star-drone ambience. The context is created
// only after the first user gesture, so headless screenshot runs and
// muted players never touch audio at all.

/** The ship's sound board: lazy context, master gain, named effects. */
export class SoundBoard {
  constructor() {
    this.context = null;
    this.master = null;
    this.muted = false;
    this.ambienceNodes = null;
  }

  /** Create the AudioContext on first gesture; safe to call repeatedly. */
  ensureContext() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return true;
    }
    const AudioCtor = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AudioCtor) return false;
    try {
      this.context = new AudioCtor();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.context.destination);
      return true;
    } catch {
      return false;
    }
  }

  /** Toggle mute; returns the new muted flag. */
  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.context) {
      this.master.gain.setValueAtTime(this.muted ? 0 : 0.5, this.context.currentTime);
    }
    return this.muted;
  }

  /** One oscillator note with an exponential decay envelope. */
  playTone(frequency, duration, type = 'sine', volume = 0.2, when = 0, slideTo = null) {
    if (!this.context || this.muted) return;
    const start = this.context.currentTime + when;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.05);
  }

  /** Short UI click. */
  playClick() {
    this.playTone(660, 0.07, 'triangle', 0.12);
  }

  /** Rising two-note scan ping. */
  playScanPing() {
    this.playTone(880, 0.16, 'sine', 0.18, 0, 1320);
    this.playTone(1760, 0.22, 'sine', 0.1, 0.09);
  }

  /** Deep warp hum that swells and settles. */
  playWarpHum() {
    this.playTone(72, 1.1, 'sawtooth', 0.07, 0, 144);
    this.playTone(144, 1.1, 'sine', 0.14, 0, 288);
    this.playTone(432, 0.5, 'sine', 0.05, 0.55, 216);
  }

  /** Bright pickup chime for landings and salvage. */
  playPickupChime() {
    this.playTone(1046, 0.14, 'triangle', 0.16);
    this.playTone(1568, 0.2, 'triangle', 0.12, 0.07);
  }

  /** Golden arpeggio for a beacon shard. */
  playShardFanfare() {
    [523, 659, 784, 1046].forEach((note, i) => this.playTone(note, 0.32, 'triangle', 0.16, i * 0.09));
  }

  /** Low double-alarm for storms and pirates. */
  playAlarm() {
    this.playTone(196, 0.22, 'square', 0.1);
    this.playTone(185, 0.22, 'square', 0.1, 0.26);
  }

  /** Coin-like station transaction blip. */
  playTransaction() {
    this.playTone(988, 0.09, 'square', 0.07);
    this.playTone(1319, 0.16, 'square', 0.06, 0.06);
  }

  /** Win jingle: a small major ascent. */
  playVictory() {
    [392, 523, 659, 784, 1046].forEach((note, i) => this.playTone(note, 0.45, 'triangle', 0.16, i * 0.12));
  }

  /** Lose figure: a slow descent. */
  playDefeat() {
    [330, 262, 196, 147].forEach((note, i) => this.playTone(note, 0.5, 'sine', 0.16, i * 0.16));
  }

  /** Start the quiet two-oscillator star drone, once. */
  startAmbience() {
    if (!this.context || this.ambienceNodes) return;
    const gain = this.context.createGain();
    gain.gain.value = 0.018;
    const low = this.context.createOscillator();
    low.type = 'sine';
    low.frequency.value = 55;
    const high = this.context.createOscillator();
    high.type = 'sine';
    high.frequency.value = 82.4;
    low.connect(gain);
    high.connect(gain);
    gain.connect(this.master);
    low.start();
    high.start();
    this.ambienceNodes = { low, high, gain };
  }
}
