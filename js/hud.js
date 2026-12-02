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
   * route selection status, resources, and cabinet status pill).
   */
  class HUD {
    constructor(elements = {}) {
      this.els = {
        score: elements.score || null,
        timer: elements.timer || null,
        level: elements.level || null,
        route: elements.route || null,
        energyBar: elements.energyBar || null,
        energyValue: elements.energyValue || null,
        shields: elements.shields || null,
        statusPill: elements.statusPill || null,
        routeLeftBtn: elements.routeLeftBtn || null,
        routeRightBtn: elements.routeRightBtn || null,
        routeLockChip: elements.routeLockChip || null,
      };

      this._cache = {
        score: '',
        timer: '',
        level: '',
        route: '',
        routeKey: '',
        energy: '',
        shields: '',
        status: '',
      };
    }

    /**
     * Updates HUD DOM elements only when formatted values change.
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

      const selectedRoute = state.selectedRoute === 'right' ? 'right' : 'left';
      const routeLocked = Boolean(state.routeLocked);
      const isDecisionWindow = Boolean(state.isDecisionWindow);
      const routeText =
        selectedRoute === 'left'
          ? `◀ LEFT · ${routeLocked ? 'LOCKED' : 'OPEN'}`
          : `RIGHT ▶ · ${routeLocked ? 'LOCKED' : 'OPEN'}`;

      if (this.els.route && this._cache.route !== routeText) {
        this.els.route.textContent = routeText;
        this.els.route.classList.toggle('hud-value--cyan', selectedRoute === 'left');
        this.els.route.classList.toggle('hud-value--coral', selectedRoute === 'right');
        this._cache.route = routeText;
      }

      const chipLabel = routeLocked
        ? 'LOCKED'
        : isDecisionWindow
          ? 'DECIDE!'
          : 'CHOOSE';
      const routeKey = `${selectedRoute}:${routeLocked}:${chipLabel}`;
      if (this._cache.routeKey !== routeKey) {
        if (this.els.routeLeftBtn) {
          this.els.routeLeftBtn.classList.toggle('is-selected', selectedRoute === 'left');
          this.els.routeLeftBtn.classList.toggle('is-locked', routeLocked);
        }
        if (this.els.routeRightBtn) {
          this.els.routeRightBtn.classList.toggle('is-selected', selectedRoute === 'right');
          this.els.routeRightBtn.classList.toggle('is-locked', routeLocked);
        }
        if (this.els.routeLockChip) {
          this.els.routeLockChip.textContent = chipLabel;
          this.els.routeLockChip.classList.toggle('is-locked', routeLocked);
        }
        this._cache.routeKey = routeKey;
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
