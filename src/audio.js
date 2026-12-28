// ============================================================================
// 《奶蛙大冒险》— Audio Engine (Local bgm.mp3 + Web Audio Lookahead BGM + 7 Voices)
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

const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// 8-bar cheerful C-major Alpine Ski Adventure loop (64 eighth-note steps @ 132 BPM)
const BGM_STEP_SEC = 60 / 132 / 2; // ~0.2273s per 8th note
const BGM_CHORDS = [
  { root: 48, fifth: 43, triad: [60, 64, 67] }, // Bar 0: C
  { root: 43, fifth: 50, triad: [59, 62, 67] }, // Bar 1: G
  { root: 45, fifth: 52, triad: [60, 64, 69] }, // Bar 2: Am
  { root: 41, fifth: 48, triad: [60, 65, 69] }, // Bar 3: F
  { root: 48, fifth: 43, triad: [60, 64, 67] }, // Bar 4: C
  { root: 41, fifth: 48, triad: [60, 65, 69] }, // Bar 5: F
  { root: 43, fifth: 50, triad: [59, 62, 67] }, // Bar 6: G
  { root: 48, fifth: 43, triad: [60, 64, 67] }  // Bar 7: C
];
const BGM_MELODY = [
  76, 0, 79, 76, 72, 0, 74, 76, // Bar 0 (C)
  74, 0, 79, 74, 71, 0, 74, 0,  // Bar 1 (G)
  72, 0, 76, 72, 69, 0, 72, 76, // Bar 2 (Am)
  77, 0, 81, 77, 76, 74, 72, 0, // Bar 3 (F)
  79, 0, 84, 79, 76, 0, 79, 0,  // Bar 4 (C)
  81, 0, 81, 79, 77, 0, 76, 74, // Bar 5 (F)
  74, 76, 79, 0, 74, 0, 71, 74, // Bar 6 (G)
  72, 0, 76, 79, 72, 0, 0, 0    // Bar 7 (C)
];

export class AudioEngine {
  constructor() {
    this.muted = false;
    this.paused = false;
    this.ctx = null;

    // Primary background music (bgm.mp3); Web Audio synth only serves as error fallback
    this.bgm = new Audio('bgm.mp3');
    this.bgm.preload = 'auto';
    this.bgm.loop = true;
    this.bgm.volume = 0.42;
    this.bgmAvailable = true;
    this.bgmWantPlay = false;

    // Web Audio lookahead BGM fallback state
    this.bgmBus = null;
    this.bgmGain = null;
    this.synthTimer = null;
    this.synthStep = 0;
    this.nextNoteTime = 0;

    this.bgm.addEventListener('error', () => {
      this.bgmAvailable = false;
      this.bgm = null;
      if (this.bgmWantPlay && !this.muted && !this.paused) this._ensureBgmPlaying();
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

    // Cleanly pause/resume BGM when switching apps or locking mobile screen (prevents note pile-ups)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._suspendBgmOutput();
      } else if (this.bgmWantPlay && !this.muted && !this.paused) {
        this._ensureBgmPlaying();
      }
    });
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this._buildContinuousNodes();
      }
    }
    this.bgmWantPlay = true;
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => {
        if (!this.bgmAvailable && this.bgmWantPlay && !this.muted && !this.paused && !document.hidden) {
          this._ensureBgmPlaying();
        }
      }).catch(() => {});
    }
    // Call synchronously inside user gesture so iOS Safari / WeChat unlock <audio> reliably
    if (!this.muted && !this.paused && !document.hidden) {
      this._ensureBgmPlaying();
    }
  }

  _ensureBgmPlaying() {
    if (this.muted || this.paused || document.hidden) return;
    if (this.bgmAvailable && this.bgm) {
      this._stopSynthBgm();
      if (this.bgm.paused) {
        this.bgm.play().catch((err) => {
          // Only fall back to synth on actual media load failure, never on autoplay-policy rejection
          if (err && (err.name === 'NotSupportedError' || !this.bgm || this.bgm.error)) {
            this.bgmAvailable = false;
            this._startSynthBgm();
          }
        });
      }
      return;
    }
    this._startSynthBgm();
  }

  _suspendBgmOutput() {
    if (this.bgm) {
      try { this.bgm.pause(); } catch {}
    }
    this._stopSynthBgm();
    this.updateContinuous({});
  }

  // Sample-accurate Web Audio lookahead BGM scheduler (zero jitter, zero burst pile-ups)
  _startSynthBgm() {
    if (this.muted || this.paused || document.hidden || !this.ctx || !this.bgmGain) return;
    if (this.ctx.state !== 'running') {
      this.ctx.resume().then(() => {
        if (this.bgmWantPlay && !this.muted && !this.paused && !document.hidden && this.bgmAvailable === false) {
          this._startSynthBgm();
        }
      }).catch(() => {});
      return;
    }
    if (this.synthTimer) return;

    const now = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setTargetAtTime(0.36, now, 0.04);
    this.nextNoteTime = now + 0.05;

    this.synthTimer = setInterval(() => this._tickSynthBgm(), 25);
  }

  _stopSynthBgm() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(0.0001, now, 0.02);
    }
  }

  _tickSynthBgm() {
    if (this.muted || this.paused || document.hidden || !this.ctx || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    // Never catch up missed beats after background/lag — completely prevents chaotic note bursts
    if (this.nextNoteTime < now - 0.12) {
      this.nextNoteTime = now + 0.04;
    }
    while (this.nextNoteTime < now + 0.12) {
      this._scheduleBgmStep(this.synthStep, this.nextNoteTime);
      this.nextNoteTime += BGM_STEP_SEC;
      this.synthStep = (this.synthStep + 1) % BGM_MELODY.length;
    }
  }

  _bgmNote(freq, startTime, dur, type, vol) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(vol, startTime + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(g);
    g.connect(this.bgmBus);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  _bgmKick(startTime) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, startTime);
    osc.frequency.exponentialRampToValueAtTime(46, startTime + 0.085);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(0.24, startTime + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.095);
    osc.connect(g);
    g.connect(this.bgmBus);
    osc.start(startTime);
    osc.stop(startTime + 0.11);
  }

  _bgmShaker(startTime) {
    if (!this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.setValueAtTime(5500, startTime);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.04, startTime);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.032);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.bgmBus);
    src.start(startTime);
    src.stop(startTime + 0.04);
  }

  _scheduleBgmStep(step, t) {
    const bar = Math.floor(step / 8);
    const beat = step % 8;
    const chord = BGM_CHORDS[bar];
    const leadMidi = BGM_MELODY[step];

    // 1. Crisp cheerful marimba/arcade lead melody
    if (leadMidi > 0) {
      const f = midiToHz(leadMidi);
      const nextIsRest = BGM_MELODY[(step + 1) % BGM_MELODY.length] === 0;
      const dur = nextIsRest ? BGM_STEP_SEC * 1.65 : BGM_STEP_SEC * 0.85;
      this._bgmNote(f, t, dur, 'triangle', 0.22);
      this._bgmNote(f * 2, t, Math.min(dur * 0.55, 0.11), 'sine', 0.055);
    }

    // 2. Bouncy alpine oom-pah bass & soft kick on beats 1 & 3
    if (beat === 0 || beat === 4) {
      const bMidi = beat === 0 ? chord.root : chord.fifth;
      this._bgmNote(midiToHz(bMidi), t, BGM_STEP_SEC * 1.4, 'triangle', 0.24);
      this._bgmKick(t);
    }

    // 3. Light rhythmic off-beat chord pluck & snow-shaker on beats 2 & 4
    if (beat === 2 || beat === 6) {
      for (const n of chord.triad) {
        this._bgmNote(midiToHz(n), t, BGM_STEP_SEC * 0.58, 'triangle', 0.062);
      }
      this._bgmShaker(t);
    }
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

    // Dedicated warm-filtered BGM bus
    const bgmFlt = this.ctx.createBiquadFilter();
    bgmFlt.type = 'lowpass';
    bgmFlt.frequency.value = 2600;
    const bgmGain = this.ctx.createGain();
    bgmGain.gain.value = 0.0001;
    bgmFlt.connect(bgmGain);
    bgmGain.connect(this.ctx.destination);
    this.bgmBus = bgmFlt;
    this.bgmGain = bgmGain;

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
    const off = this.muted || this.paused || document.hidden;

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
      this._suspendBgmOutput();
      Object.values(this.voices).forEach(a => { try { a.pause(); } catch {} });
    } else {
      this.unlock();
    }
    return this.muted;
  }

  setPaused(paused) {
    this.paused = paused;
    if (paused) {
      this._suspendBgmOutput();
    } else if (this.bgmWantPlay && !this.muted) {
      this._ensureBgmPlaying();
    }
  }

  _tone(f0, f1, dur, type = 'triangle', vol = 0.15, delay = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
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
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.noiseBuf) return;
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
