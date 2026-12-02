(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * AudioManager handles Web Audio initialization, sound registry,
   * and mute/volume controls without requiring external audio assets at startup.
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
      this.muted = !this.muted;
      if (this.masterGain && this.context) {
        this.masterGain.gain.setValueAtTime(
          this.muted ? 0 : this.volume,
          this.context.currentTime
        );
      }
      return this.muted;
    }

    /**
     * Plays a lightweight synthesized UI cue once audio has been unlocked
     * by a user gesture.
     * @param {'confirm'|'toggle'} type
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

      osc.type = type === 'confirm' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(type === 'confirm' ? 520 : 380, now);
      osc.frequency.exponentialRampToValueAtTime(
        type === 'confirm' ? 780 : 460,
        now + 0.08
      );

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 0.13);
    }
  }

  SplitTrack.AudioManager = AudioManager;
})(window);
