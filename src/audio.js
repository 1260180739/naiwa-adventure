// ============================================================================
// 《奶蛙大冒险》— Audio Engine (Local bgm.mp3 + Royalty-Free Synth BGM Fallback + 7 Voices)
// ============================================================================

const VOICE_FILES = {
  penguinHappy:   'audio/penguin-happy.mp3',
  penguinSad:     'audio/penguin-sad.mp3',
  penguinAngry:   'audio/penguin-angry.mp3',
  penguinWronged: 'audio/penguin-wronged.mp3',
  penguinFurious: 'audio/penguin-furious.mp3',
  feiduduGaga:    'audio/naiwa-gaga.wav',
  heliLaxing:     'audio/naiwa-laxing.mp3'
};

export class AudioEngine {
  constructor() {
    this.muted = false;
    this.ctx = null;
    this.bgm = new Audio('bgm.mp3');
    this.bgm.loop = true;
    this.bgm.volume = 0.40;
    this.bgmStarted = false;
    this.bgmAvailable = null; // null = unchecked, true = local bgm.mp3, false = procedural fallback
    this.synthTimer = null;
    this.synthStep = 0;
    this.paused = false;

    this.bgm.addEventListener('error', () => {
      this.bgmAvailable = false;
      if (this.bgmStarted && !this.muted && !this.paused) this._startSynthBgm();
    });

    // Preload all 7 real character audio clips
    this.voices = {};
    for (const [k, src] of Object.entries(VOICE_FILES)) {
      const a = new Audio(src);
      a.preload = 'auto';
      a.volume = 0.88;
      this.voices[k] = a;
    }
    this.lastPenguinChatterMs = 0;

    this.noiseBuf = null;
    this.rumbleGain = null;
    this.skiGain = null;
    this.skiFilter = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.ready = false;

    this.coinStep = 0;
    this.lastCoinMs = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this._buildContinuousNodes();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.bgmStarted && !this.muted) {
      this.bgmStarted = true;
      if (this.bgmAvailable === false) {
        this._startSynthBgm();
      } else {
        this.bgm.play().then(() => { this.bgmAvailable = true; }).catch(() => {
          this.bgmAvailable = false;
          this._startSynthBgm();
        });
      }
    }
  }

  // Upbeat royalty-free alpine chiptune BGM fallback when local bgm.mp3 is omitted (e.g. GitHub Pages)
  _startSynthBgm() {
    if (this.synthTimer || this.muted || this.paused || !this.ctx) return;
    const melody = [
      523.25, 659.25, 783.99, 659.25, 880.00, 783.99, 659.25, 587.33,
      523.25, 587.33, 659.25, 783.99, 1046.5, 880.00, 783.99, 659.25
    ];
    const bass = [130.81, 130.81, 174.61, 174.61, 196.00, 196.00, 130.81, 196.00];
    this.synthTimer = setInterval(() => {
      if (this.muted || this.paused || !this.ctx) return;
      const i = this.synthStep++;
      const note = melody[i % melody.length];
      this._tone(note, note, 0.16, 'triangle', 0.055);
      if (i % 2 === 0) {
        const b = bass[Math.floor(i / 2) % bass.length];
        this._tone(b, b, 0.24, 'sine', 0.065);
      }
    }, 210);
  }

  _stopSynthBgm() {
    if (this.synthTimer) { clearInterval(this.synthTimer); this.synthTimer = null; }
  }

  _playVoice(key) {
    if (this.muted) return;
    const base = this.voices[key];
    if (!base) return;
    try {
      base.currentTime = 0;
      base.play().catch(() => {});
    } catch {}
  }

  playPenguinHappy() {
    this.lastPenguinChatterMs = performance.now();
    this._playVoice('penguinHappy');
  }

  playPenguinSad() {
    this._playVoice('penguinSad');
  }

  // Random angry / wronged / furious chatter while riding 凑企鹅 (min 5s interval)
  tryPenguinChatter() {
    const now = performance.now();
    if (now - this.lastPenguinChatterMs < 5000) return false;
    this.lastPenguinChatterMs = now;
    const pool = ['penguinAngry', 'penguinWronged', 'penguinFurious'];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this._playVoice(pick);
    return true;
  }

  playFeiduduMount() {
    this._playVoice('feiduduGaga');
  }

  playHeliGrab() {
    this._playVoice('heliLaxing');
  }

  _buildContinuousNodes() {
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, sr * 2, sr);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    const avSrc = this.ctx.createBufferSource();
    avSrc.buffer = buf;
    avSrc.loop = true;
    const avFlt = this.ctx.createBiquadFilter();
    avFlt.type = 'lowpass';
    avFlt.frequency.value = 115;
    const avGain = this.ctx.createGain();
    avGain.gain.value = 0;
    avSrc.connect(avFlt);
    avFlt.connect(avGain);
    avGain.connect(this.ctx.destination);
    avSrc.start();
    this.rumbleGain = avGain;

    const skiSrc = this.ctx.createBufferSource();
    skiSrc.buffer = buf;
    skiSrc.loop = true;
    const skiFlt = this.ctx.createBiquadFilter();
    skiFlt.type = 'bandpass';
    skiFlt.frequency.value = 1800;
    skiFlt.Q.value = 0.85;
    const skiGain = this.ctx.createGain();
    skiGain.gain.value = 0;
    skiSrc.connect(skiFlt);
    skiFlt.connect(skiGain);
    skiGain.connect(this.ctx.destination);
    skiSrc.start();
    this.skiFilter = skiFlt;
    this.skiGain = skiGain;

    const engOsc = this.ctx.createOscillator();
    engOsc.type = 'sawtooth';
    engOsc.frequency.value = 68;
    const engFlt = this.ctx.createBiquadFilter();
    engFlt.type = 'lowpass';
    engFlt.frequency.value = 260;
    const engGain = this.ctx.createGain();
    engGain.gain.value = 0;
    engOsc.connect(engFlt);
    engFlt.connect(engGain);
    engGain.connect(this.ctx.destination);
    engOsc.start();
    this.engineOsc = engOsc;
    this.engineGain = engGain;

    this.ready = true;
  }

  updateContinuous({ avalancheProx = 0, skiSpeed01 = 0, grounded = false, engineMode = 'none' }) {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    const off = this.muted;

    this.rumbleGain.gain.setTargetAtTime(off ? 0 : Math.min(1, avalancheProx) * 0.25, t, 0.1);
    const carveVol = (!off && grounded) ? Math.min(1, skiSpeed01) * 0.052 : 0;
    this.skiGain.gain.setTargetAtTime(carveVol, t, 0.06);
    this.skiFilter.frequency.setTargetAtTime(1100 + skiSpeed01 * 1600, t, 0.08);

    if (!off && engineMode === 'snowmobile') {
      this.engineOsc.frequency.setTargetAtTime(62 + skiSpeed01 * 55, t, 0.08);
      this.engineGain.gain.setTargetAtTime(0.055, t, 0.1);
    } else if (!off && engineMode === 'heli') {
      this.engineOsc.frequency.setTargetAtTime(42 + Math.sin(t * 28) * 6, t, 0.05);
      this.engineGain.gain.setTargetAtTime(0.062, t, 0.1);
    } else {
      this.engineGain.gain.setTargetAtTime(0, t, 0.1);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.bgm.pause();
      this._stopSynthBgm();
      Object.values(this.voices).forEach(a => { try { a.pause(); } catch {} });
      this.updateContinuous({});
    } else {
      this.unlock();
      if (this.bgmAvailable === false) this._startSynthBgm();
      else this.bgm.play().then(() => { this.bgmStarted = true; this.bgmAvailable = true; }).catch(() => {
        this.bgmAvailable = false;
        this._startSynthBgm();
      });
    }
    return this.muted;
  }

  setPaused(paused) {
    this.paused = paused;
    if (paused) {
      this.bgm.pause();
      this._stopSynthBgm();
      this.updateContinuous({});
    } else if (!this.muted) {
      if (this.bgmAvailable === false) this._startSynthBgm();
      else this.bgm.play().then(() => { this.bgmStarted = true; this.bgmAvailable = true; }).catch(() => {
        this.bgmAvailable = false;
        this._startSynthBgm();
      });
    }
  }

  _tone(f0, f1, dur, type = 'triangle', vol = 0.15, delay = 0) {
    if (this.muted || !this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(dur, freq = 900, vol = 0.14) {
    if (this.muted || !this.ctx || !this.noiseBuf) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(freq, t0);
    flt.Q.value = 1.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  playJump(power = 0.2) {
    const base = 260 + power * 130;
    this._tone(base, base * 2.1, 0.16, 'triangle', 0.16);
    this._noise(0.09, 1500, 0.06);
  }

  playLand(hard = false) {
    this._noise(hard ? 0.16 : 0.09, hard ? 550 : 1100, hard ? 0.16 : 0.07);
    this._tone(hard ? 120 : 155, 58, 0.09, 'sine', hard ? 0.15 : 0.08);
  }

  playFlipTick(n) {
    const notes = [659.3, 880, 1174.7, 1568];
    const f = notes[Math.min(n - 1, notes.length - 1)];
    this._tone(f, f * 1.15, 0.11, 'sine', 0.13);
  }

  playFlipSuccess(flips) {
    const chord = flips >= 3
      ? [523.3, 659.3, 784, 1046.5, 1318.5]
      : flips === 2
        ? [523.3, 659.3, 784, 1046.5]
        : [523.3, 659.3, 784];
    chord.forEach((f, i) => this._tone(f, f * 1.015, 0.24, 'triangle', 0.14, i * 0.042));
  }

  playBlueFlame() {
    this._tone(240, 1380, 0.36, 'sawtooth', 0.1);
    this._tone(523.3, 1568, 0.32, 'triangle', 0.14, 0.04);
    this._noise(0.24, 2400, 0.1);
  }

  playCoin() {
    const now = performance.now();
    this.coinStep = (now - this.lastCoinMs < 460) ? Math.min(7, this.coinStep + 1) : 0;
    this.lastCoinMs = now;
    const scale = [784, 880, 987.8, 1174.7, 1318.5, 1568, 1760, 1975.5];
    const f = scale[this.coinStep];
    this._tone(f, f * 1.24, 0.1, 'sine', 0.12);
  }

  playBoost() {
    this._tone(340, 1050, 0.25, 'sawtooth', 0.09);
    this._tone(510, 1360, 0.24, 'triangle', 0.12, 0.03);
  }

  playSnowmobileMount() {
    this._tone(95, 290, 0.32, 'sawtooth', 0.14);
    this._tone(523.3, 784, 0.2, 'triangle', 0.14, 0.08);
  }

  playSmash(wood = false) {
    this._noise(0.18, wood ? 720 : 460, 0.21);
    this._tone(wood ? 260 : 190, 68, 0.17, 'square', 0.11);
  }

  playCrash() {
    this._tone(290, 75, 0.32, 'sawtooth', 0.15);
    this._noise(0.26, 520, 0.2);
  }

  playBuy() {
    [587.3, 880, 1174.7].forEach((f, i) => this._tone(f, f, 0.18, 'triangle', 0.14, i * 0.06));
  }

  playMissionDone() {
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => this._tone(f, f, 0.24, 'triangle', 0.15, i * 0.07));
  }

  playRankUp() {
    [523.3, 659.3, 784, 1046.5, 1318.5, 1568].forEach((f, i) => {
      this._tone(f, f * 1.01, 0.32, 'triangle', 0.16, i * 0.065);
    });
  }

  playGameOver() {
    this._noise(0.48, 300, 0.25);
    [392, 349.2, 293.7, 220].forEach((f, i) => {
      this._tone(f, f * 0.93, 0.28, 'sawtooth', 0.11, i * 0.1);
    });
  }
}
