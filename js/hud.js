(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const STATUS_LABELS = Object.freeze({
    LOADING: 'LOADING',
    MAIN_MENU: 'MAIN MENU',
    LEVEL_SELECT: 'SELECT SECTOR',
    SETTINGS: 'SETTINGS',
    READY: 'GRID READY',
    PLAYING: 'RACING',
    PAUSED: 'PAUSED',
    LEVEL_COMPLETE: 'SECTOR CLEARED',
    GAME_OVER: 'RACE ENDED',
  });

  /**
   * Data-driven HUD controller updating all 8 real-time racing metrics
   * (score, level, remaining time, health, resources, route, distance, coins)
   * and low-resource warnings without level-specific branching.
   */
  class HUD {
    constructor(elements = {}) {
      this.els = {
        score: elements.score || null,
        timer: elements.timer || null,
        timerCell: elements.timerCell || null,
        level: elements.level || null,
        distance: elements.distance || null,
        coins: elements.coins || null,
        route: elements.route || null,
        energyBar: elements.energyBar || null,
        energyValue: elements.energyValue || null,
        energyCell: elements.energyCell || null,
        shields: elements.shields || null,
        hearts: elements.hearts || null,
        healthCell: elements.healthCell || null,
        multiplier: elements.multiplier || null,
        multiplierCell: elements.multiplierCell || null,
        statusPill: elements.statusPill || null,
        routeLeftBtn: elements.routeLeftBtn || null,
        routeRightBtn: elements.routeRightBtn || null,
        routeLockChip: elements.routeLockChip || null,
        overrideBtn: elements.overrideBtn || null,
        tutorialBanner: elements.tutorialBanner || null,
        tutorialText: elements.tutorialText || null,
      };

      this._cache = {
        score: '',
        timer: '',
        timerLow: null,
        level: '',
        distance: '',
        coins: '',
        multiplier: '',
        multiplierEnabled: null,
        route: '',
        routeKey: '',
        energy: '',
        energyLow: null,
        shields: '',
        healthLow: null,
        overrideKey: '',
        status: '',
        tutorial: '',
        tutorialTone: '',
      };
    }

    /**
     * Updates HUD DOM elements only when formatted values or warning flags change.
     * @param {object} state Snapshot provided by Game
     */
    update(state) {
      const scoreText = String(Math.max(0, Math.floor(state.score || 0))).padStart(6, '0');
      if (this.els.score && this._cache.score !== scoreText) {
        this.els.score.textContent = scoreText;
        this._cache.score = scoreText;
      }

      const levelLabel = this._formatLevel(state.levelNumber, state.levelName);
      if (this.els.level && this._cache.level !== levelLabel) {
        this.els.level.textContent = levelLabel;
        this._cache.level = levelLabel;
      }

      const remaining = Math.max(0, state.remainingTime ?? state.elapsedTime ?? 0);
      const timerText = this.formatTime(remaining);
      if (this.els.timer && this._cache.timer !== timerText) {
        this.els.timer.textContent = timerText;
        this._cache.timer = timerText;
      }

      const isPlayingOrPaused =
        state.mode === 'PLAYING' || state.mode === 'PAUSED';
      const lowTime =
        isPlayingOrPaused && remaining <= (state.lowTimeSeconds ?? 10);
      if (this.els.timerCell && this._cache.timerLow !== lowTime) {
        this.els.timerCell.classList.toggle('is-low', lowTime);
        this._cache.timerLow = lowTime;
      }

      const distMeters = Math.max(0, Math.floor(state.distanceMeters || 0));
      const targetMeters = Math.max(0, Math.floor(state.targetDistance || 0));
      const distText =
        targetMeters > 0
          ? `${String(distMeters).padStart(4, '0')} / ${targetMeters} M`
          : `${String(distMeters).padStart(4, '0')} M`;
      if (this.els.distance && this._cache.distance !== distText) {
        this.els.distance.textContent = distText;
        this._cache.distance = distText;
      }

      const coinsText = String(Math.max(0, Math.floor(state.coins || 0))).padStart(3, '0');
      if (this.els.coins && this._cache.coins !== coinsText) {
        this.els.coins.textContent = coinsText;
        this._cache.coins = coinsText;
      }

      const multEnabled = Boolean(state.multiplierEnabled);
      if (this.els.multiplierCell && this._cache.multiplierEnabled !== multEnabled) {
        this.els.multiplierCell.classList.toggle('is-hidden', !multEnabled);
        this._cache.multiplierEnabled = multEnabled;
      }
      const multText = `x${Number(state.scoreMultiplier ?? 1).toFixed(1)}`;
      if (this.els.multiplier && this._cache.multiplier !== multText) {
        this.els.multiplier.textContent = multText;
        this.els.multiplier.classList.toggle('hud-value--cyan', (state.scoreMultiplier ?? 1) >= 2.5);
        this.els.multiplier.classList.toggle('hud-value--amber', (state.scoreMultiplier ?? 1) < 2.5);
        this._cache.multiplier = multText;
      }

      const selectedRoute = state.selectedRoute === 'right' ? 'right' : 'left';
      const routeLocked = Boolean(state.routeLocked);
      const isDecisionWindow = Boolean(state.isDecisionWindow);
      const dangerSide = state.dangerBranch || state.activeDangerBranch || '';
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
      const routeKey = `${selectedRoute}:${routeLocked}:${chipLabel}:${dangerSide}`;
      if (this._cache.routeKey !== routeKey) {
        if (this.els.routeLeftBtn) {
          this.els.routeLeftBtn.classList.toggle('is-selected', selectedRoute === 'left');
          this.els.routeLeftBtn.classList.toggle('is-locked', routeLocked);
          this.els.routeLeftBtn.classList.toggle('is-danger', dangerSide === 'left');
        }
        if (this.els.routeRightBtn) {
          this.els.routeRightBtn.classList.toggle('is-selected', selectedRoute === 'right');
          this.els.routeRightBtn.classList.toggle('is-locked', routeLocked);
          this.els.routeRightBtn.classList.toggle('is-danger', dangerSide === 'right');
        }
        if (this.els.routeLockChip) {
          this.els.routeLockChip.textContent = chipLabel;
          this.els.routeLockChip.classList.toggle('is-locked', routeLocked);
        }
        this._cache.routeKey = routeKey;
      }

      const maxEnergy = Math.max(1, Math.round(state.maxEnergy ?? 100));
      const energyVal = Math.max(0, Math.min(maxEnergy, Math.round(state.energy ?? maxEnergy)));
      const energyPct = Math.round((energyVal / maxEnergy) * 100);
      const energyText = `${energyVal} / ${maxEnergy}`;
      const energyWidth = `${energyPct}%`;
      if (this._cache.energy !== energyText) {
        if (this.els.energyValue) {
          this.els.energyValue.textContent = energyText;
        }
        if (this.els.energyBar) {
          this.els.energyBar.style.width = energyWidth;
        }
        this._cache.energy = energyText;
      }

      const lowEnergy = energyPct <= (state.lowEnergyPercent ?? 25);
      if (this._cache.energyLow !== lowEnergy) {
        if (this.els.energyCell) {
          this.els.energyCell.classList.toggle('is-low', lowEnergy);
        }
        if (this.els.energyBar) {
          this.els.energyBar.classList.toggle('is-low', lowEnergy);
        }
        this._cache.energyLow = lowEnergy;
      }

      const health = Math.max(0, state.shields ?? 3);
      const maxHealth = Math.max(1, state.maxShields ?? 3);
      const shieldsText = `${health} / ${maxHealth}`;
      if (this._cache.shields !== shieldsText) {
        if (this.els.shields) {
          this.els.shields.textContent = shieldsText;
          this.els.shields.classList.toggle('hud-value--green', health === maxHealth);
          this.els.shields.classList.toggle('hud-value--amber', health > 1 && health < maxHealth);
          this.els.shields.classList.toggle('hud-value--coral', health <= 1);
        }
        if (this.els.hearts) {
          let heartsHtml = '';
          for (let h = 0; h < maxHealth; h += 1) {
            heartsHtml +=
              h < health
                ? '<span class="hud-heart is-filled">♥</span>'
                : '<span class="hud-heart">♡</span>';
          }
          this.els.hearts.innerHTML = heartsHtml;
          this.els.hearts.dataset.filled = String(health);
          this.els.hearts.dataset.max = String(maxHealth);
        }
        this._cache.shields = shieldsText;
      }

      const lowHealth = health <= (state.lowHealthThreshold ?? 1);
      if (this.els.healthCell && this._cache.healthLow !== lowHealth) {
        this.els.healthCell.classList.toggle('is-low', lowHealth);
        this._cache.healthLow = lowHealth;
      }

      const overrideVisible =
        Boolean(state.environmentalEnabled) && state.mode === 'PLAYING';
      const overrideCost = Math.max(0, Math.round(state.overrideCost ?? 0));
      const overrideDisabled = energyVal < overrideCost;
      const overrideKey = `${overrideVisible}:${overrideCost}:${overrideDisabled}`;
      if (this.els.overrideBtn && this._cache.overrideKey !== overrideKey) {
        this.els.overrideBtn.classList.toggle('is-hidden', !overrideVisible);
        this.els.overrideBtn.classList.toggle('is-disabled', overrideDisabled);
        this.els.overrideBtn.innerHTML = `EMP <kbd>F</kbd> -${overrideCost}`;
        this._cache.overrideKey = overrideKey;
      }

      const statusText = STATUS_LABELS[state.mode] || state.mode || 'STANDBY';
      if (this.els.statusPill && this._cache.status !== statusText) {
        this.els.statusPill.textContent = statusText;
        this._cache.status = statusText;
      }

      const hint = state.tutorialHint || '';
      const tone = state.tutorialTone || 'info';
      if (this._cache.tutorial !== hint || this._cache.tutorialTone !== tone) {
        if (this.els.tutorialText) {
          this.els.tutorialText.textContent = hint;
        }
        if (this.els.tutorialBanner) {
          this.els.tutorialBanner.classList.toggle('is-hidden', hint.length === 0);
          this.els.tutorialBanner.classList.toggle('is-danger', tone === 'danger');
        }
        this._cache.tutorial = hint;
        this._cache.tutorialTone = tone;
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
