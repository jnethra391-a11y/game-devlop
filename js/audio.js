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
      this.volume = 0.6;
      this.sounds = new Map();
    }

    /**
     * Lazily creates or resumes the Web Audio context after a user gesture.
     */
    unlock() {
      if (this.context) {
        if (this.context.state === 'suspended') {
          this.context.resume().catch(() => {});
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

      const now = this.context.currentTime;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();

      let startFreq = 520;
      let endFreq = 780;
      let duration = 0.12;
      let wave = 'triangle';
      let peakGain = 0.14;

      if (type === 'toggle') {
        wave = 'sine';
        startFreq = 380;
        endFreq = 460;
      } else if (type === 'impact') {
        wave = 'sawtooth';
        startFreq = 165;
        endFreq = 52;
        duration = 0.2;
        peakGain = 0.2;
      } else if (type === 'coin') {
        wave = 'sine';
        startFreq = 740;
        endFreq = 1180;
        duration = 0.11;
        peakGain = 0.12;
      } else if (type === 'boost') {
        wave = 'triangle';
        startFreq = 420;
        endFreq = 980;
        duration = 0.18;
        peakGain = 0.15;
      } else if (type === 'repair') {
        wave = 'sine';
        startFreq = 520;
        endFreq = 840;
        duration = 0.16;
        peakGain = 0.14;
      } else if (type === 'victory') {
        wave = 'triangle';
        startFreq = 523.25;
        endFreq = 1046.5;
        duration = 0.42;
        peakGain = 0.18;
      }

      osc.type = wave;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration * 0.75);

      gain.gain.setValueAtTime(peakGain, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + duration + 0.01);
    }
  }

  SplitTrack.AudioManager = AudioManager;
})(window);
