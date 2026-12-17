(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * AudioManager handles Web Audio initialization, sound registry,
   * mute/volume controls, and lightweight synthesized arcade SFX cues.
   */
  class AudioManager {
    constructor() {
      this.context = null;
      this.masterGain = null;
      this.muted = false;
      this.engineEnabled = true;
      this.volume = 0.6;
      this.unlocked = false;
      this.sounds = new Map();

      this._engineOsc = null;
      this._engineSubOsc = null;
      this._engineFilter = null;
      this._engineGain = null;
    }

    /**
     * Lazily creates or resumes the Web Audio context after a user gesture.
     */
    unlock() {
      if (this.context) {
        if (this.context.state === 'suspended') {
          this.context.resume().then(() => {
            this.unlocked = true;
          }).catch(() => {});
        } else if (this.context.state === 'running') {
          this.unlocked = true;
        }
        return;
      }

      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) {
        return;
      }

      this.context = new AudioCtx();
      this.masterGain = this.context.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.context.destination);
      this._initEngineNodes();
      if (this.context.state === 'running') {
        this.unlocked = true;
      } else if (this.context.state === 'suspended') {
        this.context.resume().then(() => {
          this.unlocked = true;
        }).catch(() => {});
      }
    }

    _initEngineNodes() {
      if (!this.context || !this.masterGain || this._engineOsc) {
        return;
      }
      const now = this.context.currentTime;
      const filter = this.context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, now);

      const gain = this.context.createGain();
      gain.gain.setValueAtTime(0.0001, now);

      const osc = this.context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(64, now);

      const subOsc = this.context.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(96, now);

      osc.connect(filter);
      subOsc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      subOsc.start(now);

      this._engineOsc = osc;
      this._engineSubOsc = subOsc;
      this._engineFilter = filter;
      this._engineGain = gain;
    }

    /**
     * Enables or disables continuous engine hum audio.
     * @param {boolean} enabled
     */
    setEngineEnabled(enabled) {
      this.engineEnabled = Boolean(enabled);
      if (!this.engineEnabled && this._engineGain && this.context) {
        this._engineGain.gain.setTargetAtTime(0.0001, this.context.currentTime, 0.04);
      }
      return this.engineEnabled;
    }

    /**
     * Updates continuous engine pitch and volume dynamically based on racing speed.
     * Safely no-ops until audio has been unlocked via user gesture.
     * @param {boolean} active
     * @param {number} [speedRatio=0]
     * @param {boolean} [boostActive=false]
     */
    updateEngine(active, speedRatio = 0, boostActive = false) {
      if (
        !this.context ||
        !this._engineGain ||
        !this._engineOsc ||
        !this._engineSubOsc ||
        !this._engineFilter ||
        this.context.state !== 'running'
      ) {
        return;
      }

      const now = this.context.currentTime;
      if (!active || this.muted || !this.engineEnabled) {
        this._engineGain.gain.setTargetAtTime(0.0001, now, 0.05);
        return;
      }

      const clampedRatio = Math.max(0, Math.min(1, Number(speedRatio) || 0));
      const baseFreq = 58 + clampedRatio * 88 + (boostActive ? 34 : 0);
      const filterCutoff = 260 + clampedRatio * 480 + (boostActive ? 280 : 0);
      const targetGain = boostActive ? 0.075 : 0.046;

      this._engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
      this._engineSubOsc.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.06);
      this._engineFilter.frequency.setTargetAtTime(filterCutoff, now, 0.07);
      this._engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
    }

    /**
     * Registers an audio asset path for future preloading.
     * @param {string} key
     * @param {string} src
     */
    register(key, src) {
      this.sounds.set(key, { src, buffer: null });
    }

    /**
     * Toggles global mute state and returns the updated muted flag.
     * @returns {boolean}
     */
    toggleMute() {
      return this.setMuted(!this.muted);
    }

    /**
     * Sets muted state safely.
     * @param {boolean} muted
     * @returns {boolean}
     */
    setMuted(muted) {
      this.muted = Boolean(muted);
      if (this.masterGain && this.context) {
        this.masterGain.gain.setValueAtTime(
          this.muted ? 0 : this.volume,
          this.context.currentTime
        );
      }
      return this.muted;
    }

    /**
     * Sets master audio volume (0..1).
     * @param {number} volume
     * @returns {number}
     */
    setVolume(volume) {
      const clamped = Math.max(0, Math.min(1, Number(volume) || 0));
      this.volume = clamped;
      if (this.masterGain && this.context && !this.muted) {
        this.masterGain.gain.setValueAtTime(
          this.volume,
          this.context.currentTime
        );
      }
      return this.volume;
    }

    /**
     * Plays a synthesized arcade cue once audio has been unlocked by user gesture.
     * @param {'confirm'|'toggle'|'impact'|'coin'|'boost'|'repair'} type
     */
    playCue(type = 'confirm') {
      if (this.muted || !this.context || !this.masterGain) {
        return;
      }
      if (this.context.state !== 'running') {
        return;
      }

      if (type === 'switch_route') {
        this._playTone('triangle', 540, 880, 0.08, 0.13, 0);
        this._playTone('sine', 880, 1060, 0.08, 0.09, 0.045);
      } else if (type === 'blocked') {
        this._playTone('sawtooth', 210, 140, 0.08, 0.12, 0);
      } else if (type === 'toggle') {
        this._playTone('sine', 380, 460, 0.1, 0.12, 0);
      } else if (type === 'impact') {
        this._playTone('sawtooth', 165, 44, 0.22, 0.22, 0);
        this._playTone('square', 96, 36, 0.24, 0.14, 0.01);
      } else if (type === 'coin') {
        this._playTone('sine', 987.77, 987.77, 0.06, 0.12, 0);
        this._playTone('sine', 1318.51, 1318.51, 0.11, 0.13, 0.048);
      } else if (type === 'boost') {
        this._playTone('triangle', 320, 960, 0.2, 0.15, 0);
        this._playTone('sine', 480, 1320, 0.18, 0.09, 0.02);
      } else if (type === 'repair') {
        this._playTone('sine', 523.25, 587.33, 0.08, 0.12, 0);
        this._playTone('sine', 659.25, 783.99, 0.12, 0.13, 0.06);
      } else if (type === 'level_complete') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          this._playTone('triangle', freq, freq * 1.02, 0.16, 0.14, idx * 0.075);
        });
      } else if (type === 'victory') {
        [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, idx) => {
          this._playTone('triangle', freq, freq * 1.03, 0.22, 0.16, idx * 0.08);
        });
      } else if (type === 'grand_victory') {
        const melody = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51, 1567.98];
        melody.forEach((freq, idx) => {
          this._playTone('triangle', freq, freq * 1.02, 0.26, 0.17, idx * 0.09);
          if (idx >= 3) {
            this._playTone('sine', freq * 0.5, freq * 0.5, 0.28, 0.1, idx * 0.09);
          }
        });
      } else if (type === 'game_over') {
        [392.0, 311.13, 261.63, 174.61].forEach((freq, idx) => {
          this._playTone('sawtooth', freq, freq * 0.92, 0.16, 0.14, idx * 0.11);
        });
      } else {
        this._playTone('triangle', 520, 780, 0.11, 0.13, 0);
      }
    }

    _playTone(wave, startFreq, endFreq, duration, peakGain, delay = 0) {
      const startTime = this.context.currentTime + delay;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();

      osc.type = wave;
      osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        startTime + duration * 0.8
      );

      gain.gain.setValueAtTime(peakGain, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(startTime);
      osc.stop(startTime + duration + 0.015);
    }
  }

  SplitTrack.AudioManager = AudioManager;
})(window);
