(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const STATUS_LABELS = Object.freeze({
    LOADING: 'LOADING',
    MAIN_MENU: 'MAIN MENU',
    LEVEL_SELECT: 'SELECT SECTOR',
    READY: 'GRID READY',
    PLAYING: 'RACING',
    PAUSED: 'PAUSED',
    LEVEL_COMPLETE: 'SECTOR CLEARED',
    GAME_OVER: 'RACE ENDED',
  });

  /**
   * HUD manages all DOM-based telemetry UI updates (score, timer, level,
   * resources, and cabinet status pill), completely decoupled from Canvas rendering.
   */
  class HUD {
    constructor(elements = {}) {
      this.els = {
        score: elements.score || null,
        timer: elements.timer || null,
        level: elements.level || null,
        energyBar: elements.energyBar || null,
        energyValue: elements.energyValue || null,
        shields: elements.shields || null,
        statusPill: elements.statusPill || null,
      };

      this._cache = {
        score: '',
        timer: '',
        level: '',
        energy: '',
        shields: '',
        status: '',
      };
    }

    /**
     * Updates HUD DOM elements only when formatted values change.
     * @param {{
     *   score: number,
     *   elapsedTime: number,
     *   levelName: string,
     *   levelNumber: number,
     *   energy: number,
     *   shields: number,
     *   maxShields: number,
     *   mode: string
     * }} state
     */
    update(state) {
      const scoreText = String(Math.max(0, Math.floor(state.score || 0))).padStart(6, '0');
      if (this.els.score && this._cache.score !== scoreText) {
        this.els.score.textContent = scoreText;
        this._cache.score = scoreText;
      }

      const timerText = this.formatTime(state.elapsedTime || 0);
      if (this.els.timer && this._cache.timer !== timerText) {
        this.els.timer.textContent = timerText;
        this._cache.timer = timerText;
      }

      const levelLabel = this._formatLevel(state.levelNumber, state.levelName);
      if (this.els.level && this._cache.level !== levelLabel) {
        this.els.level.textContent = levelLabel;
        this._cache.level = levelLabel;
      }

      const energyPct = Math.max(0, Math.min(100, Math.round(state.energy ?? 100)));
      const energyText = `${energyPct}%`;
      if (this._cache.energy !== energyText) {
        if (this.els.energyValue) {
          this.els.energyValue.textContent = energyText;
        }
        if (this.els.energyBar) {
          this.els.energyBar.style.width = energyText;
        }
        this._cache.energy = energyText;
      }

      const shieldsText = `${state.shields ?? 3} / ${state.maxShields ?? 3}`;
      if (this.els.shields && this._cache.shields !== shieldsText) {
        this.els.shields.textContent = shieldsText;
        this._cache.shields = shieldsText;
      }

      const statusText = STATUS_LABELS[state.mode] || state.mode || 'STANDBY';
      if (this.els.statusPill && this._cache.status !== statusText) {
        this.els.statusPill.textContent = statusText;
        this._cache.status = statusText;
      }
    }

    formatTime(seconds) {
      const clamped = Math.max(0, seconds);
      const mins = Math.floor(clamped / 60);
      const secs = Math.floor(clamped % 60);
      const tenths = Math.floor((clamped * 10) % 10);
      return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
    }

    _formatLevel(levelNumber, levelName) {
      const num = String(levelNumber || 1).padStart(2, '0');
      if (!levelName) {
        return `LVL ${num}`;
      }
      const shortName = levelName.includes('//')
        ? levelName.split('//')[1].trim()
        : levelName;
      return `LVL ${num} // ${shortName}`;
    }
  }

  SplitTrack.HUD = HUD;
})(window);
