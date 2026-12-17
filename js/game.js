(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 600;
  const PIXELS_TO_METERS = 0.14;

  const DEFAULT_RULES = Object.freeze({
    timeLimit: 60,
    targetDistance: 2000,
    maxHealth: 3,
    invulnerabilityDuration: 1.4,
    maxEnergy: 100,
    boostDrainRate: 28,
    energyRegenRate: 12,
    overrideCost: 0,
    lowEnergyPercent: 25,
    lowTimeSeconds: 10,
    lowHealthThreshold: 1,
    decisionBonus: 250,
    collisionPenalty: 100,
    wrongDecisionPenalty: 150,
    distanceScorePerMeter: 2,
  });

  /**
   * Canonical game states.
   */
  const GameState = Object.freeze({
    LOADING: 'LOADING',
    MAIN_MENU: 'MAIN_MENU',
    LEVEL_SELECT: 'LEVEL_SELECT',
    SETTINGS: 'SETTINGS',
    READY: 'READY',
    PLAYING: 'PLAYING',
    PAUSED: 'PAUSED',
    LEVEL_COMPLETE: 'LEVEL_COMPLETE',
    GAME_OVER: 'GAME_OVER',
  });

  /**
   * Explicit transition graph preventing invalid or partial state jumps.
   */
  const VALID_TRANSITIONS = Object.freeze({
    [GameState.LOADING]: [GameState.MAIN_MENU],
    [GameState.MAIN_MENU]: [GameState.LEVEL_SELECT, GameState.READY, GameState.SETTINGS],
    [GameState.LEVEL_SELECT]: [GameState.READY, GameState.MAIN_MENU],
    [GameState.SETTINGS]: [GameState.MAIN_MENU, GameState.PAUSED],
    [GameState.READY]: [GameState.PLAYING, GameState.LEVEL_SELECT, GameState.MAIN_MENU],
    [GameState.PLAYING]: [
      GameState.PAUSED,
      GameState.LEVEL_COMPLETE,
      GameState.GAME_OVER,
      GameState.MAIN_MENU,
    ],
    [GameState.PAUSED]: [
      GameState.PLAYING,
      GameState.READY,
      GameState.MAIN_MENU,
      GameState.SETTINGS,
    ],
    [GameState.LEVEL_COMPLETE]: [
      GameState.READY,
      GameState.LEVEL_SELECT,
      GameState.MAIN_MENU,
    ],
    [GameState.GAME_OVER]: [
      GameState.READY,
      GameState.LEVEL_SELECT,
      GameState.MAIN_MENU,
    ],
  });

  /**
   * Centralized finite state manager with transition validation and listeners.
   */
  class StateManager {
    constructor(initialState = GameState.LOADING) {
      this._current = initialState;
      this._listeners = new Set();
    }

    getState() {
      return this._current;
    }

    is(state) {
      return this._current === state;
    }

    canTransition(nextState) {
      if (!nextState || nextState === this._current) {
        return false;
      }
      const allowed = VALID_TRANSITIONS[this._current];
      return Array.isArray(allowed) && allowed.includes(nextState);
    }

    /**
     * Safely transitions to nextState if allowed by VALID_TRANSITIONS.
     * @param {string} nextState
     * @param {object} [meta]
     * @returns {boolean}
     */
    transitionTo(nextState, meta = {}) {
      if (!this.canTransition(nextState)) {
        return false;
      }

      const prevState = this._current;
      this._current = nextState;

      this._listeners.forEach((listener) => {
        listener(nextState, prevState, meta);
      });

      return true;
    }

    /**
     * Subscribes to valid state changes.
     * @param {(nextState: string, prevState: string, meta: object) => void} listener
     * @returns {() => void} Unsubscribe function
     */
    subscribe(listener) {
      if (typeof listener !== 'function') {
        return () => {};
      }
      this._listeners.add(listener);
      return () => {
        this._listeners.delete(listener);
      };
    }
  }

  /**
   * Game coordinates the centralized StateManager, single guarded
   * requestAnimationFrame loop, aspect-preserving Canvas rendering, and subsystems.
   */
  class Game {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {SplitTrack.AudioManager} audio
     * @param {{
     *   onHudUpdate?: (state: object) => void,
     *   onStateChange?: (nextState: string, prevState: string, snapshot: object) => void
     * }} [options]
     */
    constructor(canvas, audio, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.audio = audio;
      this.onHudUpdate =
        typeof options.onHudUpdate === 'function' ? options.onHudUpdate : null;
      this.onStateChange =
        typeof options.onStateChange === 'function' ? options.onStateChange : null;

      this.logicalWidth = LOGICAL_WIDTH;
      this.logicalHeight = LOGICAL_HEIGHT;

      this.stateManager = new StateManager(GameState.LOADING);
      this.levelIndex = 0;
      this.currentLevel = SplitTrack.LevelRegistry.getByIndex(this.levelIndex);

      this.track = new SplitTrack.Track(this.logicalWidth, this.logicalHeight);
      this.track.setLevel(this.currentLevel);

      this.player = new SplitTrack.Player(this.track);
      this.obstacles = new SplitTrack.ObstacleManager(this.track);
      this.obstacles.setLevel(this.currentLevel);
      this.collision = new SplitTrack.CollisionSystem();

      this.rules = this._resolveRules(this.currentLevel);
      this.environmentalConfig =
        (this.currentLevel && this.currentLevel.environmentalConfig) || {
          enabled: false,
        };
      this.speedChallengeConfig =
        (this.currentLevel && this.currentLevel.speedChallengeConfig) || {
          enabled: false,
        };
      this.dangerousRoutesConfig =
        (this.currentLevel && this.currentLevel.dangerousRoutesConfig) || {
          enabled: false,
        };
      this.championshipConfig =
        (this.currentLevel && this.currentLevel.championshipConfig) || {
          enabled: false,
        };
      this.forestConfig =
        (this.currentLevel && this.currentLevel.forestConfig) || {
          enabled: false,
        };
      this.finaleConfig =
        (this.currentLevel && this.currentLevel.finaleConfig) || {
          enabled: false,
        };
      this.victoryActive = false;
      this.victoryTimer = 0;
      this._victoryBurstTimer = 0;
      this._runCoinsBanked = false;
      this.failureReason = '';
      this.score = 0;
      this.elapsedTime = 0;
      this.remainingTime = this.rules.timeLimit;
      this.distanceMeters = 0;
      this.coins = 0;
      this.collisionsCount = 0;
      this.scoreMultiplier = 1.0;
      this.peakMultiplier = 1.0;
      this.difficultyRamp = 0;
      this.successfulDecisions = 0;
      this.wrongDecisions = 0;
      this.maxEnergy = this.rules.maxEnergy;
      this.energy = this.maxEnergy;
      this.shields = this.player.health;
      this.maxShields = this.player.maxHealth;
      this.scrollSpeed = this.currentLevel.baseSpeed * 0.45;
      this.boostPickupTimer = 0;
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
      this._wasManualBoost = false;
      this._trailTimer = 0;
      this._activeSpeedRatio = 0;
      this._activeBoosting = false;
      this.particles = [];
      this.popups = [];
      this._wasRouteLocked = false;

      // Single-loop guard state
      this._rafId = null;
      this._isLoopRunning = false;
      this._loopToken = 0;
      this._lastTimestamp = 0;

      // Persistent career progression & settings via dedicated StorageManager
      this.storage = this._createStorage();
      this.settings = this.storage.getSettings();
      this._runCoinsBanked = false;
      this._applySettingsToSubsystems();

      this._loop = this._loop.bind(this);
      this.stateManager.subscribe((nextState, prevState) => {
        this._handleStateChanged(nextState, prevState);
      });

      this.resize();
      this._emitHudUpdate();
    }

    get mode() {
      return this.stateManager.getState();
    }

    getState() {
      return this.stateManager.getState();
    }

    /**
     * Centralized state transition entry point.
     * @param {string} nextState
     * @param {object} [meta]
     * @returns {boolean}
     */
    transitionTo(nextState, meta = {}) {
      return this.stateManager.transitionTo(nextState, meta);
    }

    _createStorage() {
      const levelsCount = SplitTrack.LevelRegistry.getAll().length;
      if (typeof SplitTrack.StorageManager === 'function') {
        return new SplitTrack.StorageManager({ levelCount: levelsCount });
      }
      // Minimal in-memory fallback if storage.js is omitted in an isolated unit harness
      const mem = {
        highestUnlocked: 0,
        completed: {},
        totalCoins: 0,
        settings: {
          muted: false,
          engineEnabled: true,
          volume: 0.6,
          screenShake: true,
          controlMode: 'auto',
        },
      };
      return {
        isLevelUnlocked: (i) => i === 0 || (i <= mem.highestUnlocked && Boolean(mem.completed[i - 1])),
        isLevelCompleted: (i) => Boolean(mem.completed[i]),
        getLevelRecord: (i) => ({
          index: i,
          unlocked: i === 0 || (i <= mem.highestUnlocked && Boolean(mem.completed[i - 1])),
          completed: Boolean(mem.completed[i]),
          bestScore: mem.completed[i] ? mem.completed[i].bestScore : 0,
          bestGrade: mem.completed[i] ? mem.completed[i].bestGrade : null,
        }),
        recordLevelCompletion: ({ levelIndex, score, grade, coinsEarned }) => {
          mem.completed[levelIndex] = { bestScore: Math.floor(score || 0), bestGrade: grade || 'C' };
          mem.totalCoins += Math.max(0, Math.floor(coinsEarned || 0));
          mem.highestUnlocked = Math.max(mem.highestUnlocked, Math.min(levelsCount - 1, levelIndex + 1));
          return true;
        },
        recordCoinsEarned: (c) => {
          mem.totalCoins += Math.max(0, Math.floor(c || 0));
          return true;
        },
        resetProgress: () => {
          mem.highestUnlocked = 0;
          mem.completed = {};
          mem.totalCoins = 0;
          return true;
        },
        getSettings: () => ({ ...mem.settings }),
        updateSettings: (patch) => {
          Object.assign(mem.settings, patch);
          return { ...mem.settings };
        },
        getSnapshot: () => ({
          highestUnlocked: mem.highestUnlocked,
          totalCoins: mem.totalCoins,
          completedCount: Object.keys(mem.completed).length,
          totalLevels: levelsCount,
          settings: { ...mem.settings },
        }),
      };
    }

    /**
     * Selects a level by index and refreshes track configuration.
     * Pass { enforceUnlock: true } from UI navigation to block locked levels.
     * @param {number} index
     * @param {{enforceUnlock?: boolean}} [options]
     * @returns {boolean}
     */
    selectLevel(index, options = {}) {
      const levels = SplitTrack.LevelRegistry.getAll();
      const safeIndex =
        Number.isInteger(index) && index >= 0 && index < levels.length ? index : 0;

      if (options.enforceUnlock && !this.isLevelUnlocked(safeIndex)) {
        this.audio.playCue('blocked');
        return false;
      }

      this.levelIndex = safeIndex;
      this.currentLevel = SplitTrack.LevelRegistry.getByIndex(safeIndex);
      this.rules = this._resolveRules(this.currentLevel);
      this.maxEnergy = this.rules.maxEnergy;
      this.track.setLevel(this.currentLevel);
      this.obstacles.setLevel(this.currentLevel);
      this._resetRunStats();
      this._emitHudUpdate();
      return true;
    }

    isLevelUnlocked(index) {
      return this.storage.isLevelUnlocked(index);
    }

    isLevelCompleted(index) {
      return this.storage.isLevelCompleted(index);
    }

    getLevelProgress(index) {
      return this.storage.getLevelRecord(index);
    }

    getHighestUnlockedLevel() {
      return this.storage.getSnapshot().highestUnlocked || 0;
    }

    getTotalCoins() {
      return this.storage.getSnapshot().totalCoins || 0;
    }

    _recordLevelCompletion() {
      const perf = this._computePerformance();
      const coinsEarned = this._runCoinsBanked ? 0 : this.coins;
      this._runCoinsBanked = true;
      this.storage.recordLevelCompletion({
        levelIndex: this.levelIndex,
        score: this.score,
        grade: perf.grade,
        elapsedTime: this.elapsedTime,
        coinsEarned,
      });
    }

    _bankRunCoinsOnDefeat() {
      if (!this._runCoinsBanked && this.coins > 0) {
        this._runCoinsBanked = true;
        this.storage.recordCoinsEarned(this.coins);
      }
    }

    resetProgress() {
      this.storage.resetProgress();
      this.selectLevel(0);
    }

    updateSettings(patch = {}) {
      this.settings = this.storage.updateSettings(patch);
      this._applySettingsToSubsystems();
      this._emitHudUpdate();
      return { ...this.settings };
    }

    _applySettingsToSubsystems() {
      if (this.audio) {
        if (typeof this.audio.setVolume === 'function') {
          this.audio.setVolume(this.settings.volume);
        }
        if (typeof this.audio.setMuted === 'function') {
          this.audio.setMuted(this.settings.muted);
        }
        if (typeof this.audio.setEngineEnabled === 'function') {
          this.audio.setEngineEnabled(this.settings.engineEnabled !== false);
        }
      }
    }

    destroy() {
      this.stopLoop();
      this.player.clearInputs();
      if (typeof this.audio.updateEngine === 'function') {
        this.audio.updateEngine(false, 0, false);
      }
      this.particles.length = 0;
      this.popups.length = 0;
      this.stateManager._listeners.clear();
    }

    _resolveRules(levelConfig) {
      const r = (levelConfig && levelConfig.rules) || {};
      return {
        timeLimit: Math.max(10, Number(r.timeLimit) || DEFAULT_RULES.timeLimit),
        targetDistance: Math.max(
          200,
          Number(r.targetDistance) || DEFAULT_RULES.targetDistance
        ),
        maxHealth: Math.max(1, Math.round(Number(r.maxHealth) || DEFAULT_RULES.maxHealth)),
        invulnerabilityDuration: Math.max(
          0.4,
          Number(r.invulnerabilityDuration) || DEFAULT_RULES.invulnerabilityDuration
        ),
        maxEnergy: Math.max(20, Number(r.maxEnergy) || DEFAULT_RULES.maxEnergy),
        boostDrainRate:
          r.boostDrainRate ?? DEFAULT_RULES.boostDrainRate,
        energyRegenRate:
          r.energyRegenRate ?? DEFAULT_RULES.energyRegenRate,
        overrideCost: r.overrideCost ?? DEFAULT_RULES.overrideCost,
        lowEnergyPercent:
          r.lowEnergyPercent ?? DEFAULT_RULES.lowEnergyPercent,
        lowTimeSeconds: r.lowTimeSeconds ?? DEFAULT_RULES.lowTimeSeconds,
        lowHealthThreshold:
          r.lowHealthThreshold ?? DEFAULT_RULES.lowHealthThreshold,
        decisionBonus: r.decisionBonus ?? DEFAULT_RULES.decisionBonus,
        collisionPenalty: r.collisionPenalty ?? DEFAULT_RULES.collisionPenalty,
        wrongDecisionPenalty:
          r.wrongDecisionPenalty ?? DEFAULT_RULES.wrongDecisionPenalty,
        distanceScorePerMeter:
          r.distanceScorePerMeter ?? DEFAULT_RULES.distanceScorePerMeter,
      };
    }

    _resetRunStats() {
      this.rules = this._resolveRules(this.currentLevel);
      this.environmentalConfig =
        (this.currentLevel && this.currentLevel.environmentalConfig) || {
          enabled: false,
        };
      this.speedChallengeConfig =
        (this.currentLevel && this.currentLevel.speedChallengeConfig) || {
          enabled: false,
        };
      this.dangerousRoutesConfig =
        (this.currentLevel && this.currentLevel.dangerousRoutesConfig) || {
          enabled: false,
        };
      this.championshipConfig =
        (this.currentLevel && this.currentLevel.championshipConfig) || {
          enabled: false,
        };
      this.forestConfig =
        (this.currentLevel && this.currentLevel.forestConfig) || {
          enabled: false,
        };
      this.finaleConfig =
        (this.currentLevel && this.currentLevel.finaleConfig) || {
          enabled: false,
        };
      this.victoryActive = false;
      this.victoryTimer = 0;
      this._victoryBurstTimer = 0;
      this._runCoinsBanked = false;
      this.failureReason = '';
      this.score = 0;
      this.elapsedTime = 0;
      this.remainingTime = this.rules.timeLimit;
      this.distanceMeters = 0;
      this.coins = 0;
      this.collisionsCount = 0;
      this.scoreMultiplier = 1.0;
      this.peakMultiplier = 1.0;
      this.difficultyRamp = 0;
      this.successfulDecisions = 0;
      this.wrongDecisions = 0;
      this.maxEnergy = this.rules.maxEnergy;
      this.energy = this.maxEnergy;
      this.boostPickupTimer = 0;
      this.shakeTimer = 0;
      this.particles.length = 0;
      this.popups.length = 0;
      this._wasRouteLocked = false;
      this.track.reset();
      this.player.setMaxHealth(this.rules.maxHealth);
      this.player.setInvulnerabilityDuration(this.rules.invulnerabilityDuration);
      this.player.reset();
      this.obstacles.reset();
      this.collision.reset();
      this.shields = this.player.health;
      this.maxShields = this.player.maxHealth;
    }

    /**
     * Advances to the next level (wrapping back to level 0 if at the end)
     * and transitions to READY.
     */
    advanceToNextLevel() {
      const levels = SplitTrack.LevelRegistry.getAll();
      const nextIndex = (this.levelIndex + 1) % levels.length;
      this.selectLevel(nextIndex);
      return this.transitionTo(GameState.READY);
    }

    /**
     * Requests a left/right track selection during active gameplay.
     * @param {'left'|'right'} route
     * @returns {boolean}
     */
    selectRoute(route) {
      if (!this.stateManager.is(GameState.PLAYING)) {
        return false;
      }
      const accepted = this.player.selectRoute(route);
      this.audio.playCue(accepted ? 'switch_route' : 'blocked');
      this._emitHudUpdate();
      return accepted;
    }

    /**
     * Triggers an energy-consuming EMP Pulse that disarms upcoming environmental
     * laser gates ahead of the player (Level 2 mechanic).
     * @returns {{triggered: boolean, disarmed: number, reason?: string}}
     */
    triggerSwitchOverride() {
      if (
        !this.stateManager.is(GameState.PLAYING) ||
        !this.environmentalConfig.enabled
      ) {
        return { triggered: false, disarmed: 0, reason: 'unavailable' };
      }

      const cost = Math.max(0, Number(this.rules.overrideCost) || 0);
      if (this.energy < cost) {
        this._spawnPopup(
          this.player.x + this.player.width * 0.5,
          this.player.y - 20,
          'LOW ENERGY!',
          '#ff4d6d'
        );
        this.audio.playCue('toggle');
        this._emitHudUpdate();
        return { triggered: false, disarmed: 0, reason: 'low_energy' };
      }

      this.energy = Math.max(0, this.energy - cost);
      const carWorldS = this.track.screenYToWorldS(this.player.y);
      const rangeS = this.environmentalConfig.pulseRangeS || 720;
      const disarmedGates = this.obstacles.pulseDeactivateAhead(carWorldS, rangeS);

      const cx = this.player.x + this.player.width * 0.5;
      const cy = this.player.y + this.player.height * 0.5;
      this._emitParticles(cx, cy, '#38bdf8', 20);

      for (let i = 0; i < disarmedGates.length; i += 1) {
        const g = disarmedGates[i];
        this._emitParticles(g.x + g.width * 0.5, g.y + g.height * 0.5, '#22c55e', 14);
      }

      const msg =
        disarmedGates.length > 0
          ? `EMP DISARMED x${disarmedGates.length}!`
          : `EMP PULSE (-${cost})`;
      this._spawnPopup(cx, this.player.y - 24, msg, '#38bdf8');
      this.audio.playCue('boost');
      this._emitHudUpdate();
      return { triggered: true, disarmed: disarmedGates.length };
    }

    /**
     * Pauses if currently PLAYING, or resumes if currently PAUSED.
     * @returns {boolean}
     */
    togglePause() {
      if (this.stateManager.is(GameState.PLAYING)) {
        return this.transitionTo(GameState.PAUSED);
      }
      if (this.stateManager.is(GameState.PAUSED)) {
        return this.transitionTo(GameState.PLAYING);
      }
      return false;
    }

    /**
     * Adjusts the Canvas backing store for crisp HiDPI rendering.
     */
    resize() {
      const container = this.canvas.parentElement;
      if (!container) {
        return;
      }

      const rect = container.getBoundingClientRect();
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const targetWidth = Math.max(1, Math.round(rect.width * dpr));
      const targetHeight = Math.max(1, Math.round(rect.height * dpr));

      if (
        this.canvas.width !== targetWidth ||
        this.canvas.height !== targetHeight
      ) {
        this.canvas.width = targetWidth;
        this.canvas.height = targetHeight;
      }
    }

    /**
     * Starts the single requestAnimationFrame loop. Safe against duplicate calls.
     */
    startLoop() {
      if (this._isLoopRunning || this._rafId !== null) {
        return;
      }
      this._isLoopRunning = true;
      this._loopToken += 1;
      const activeToken = this._loopToken;
      this._lastTimestamp = performance.now();
      this._rafId = global.requestAnimationFrame((ts) => this._loop(ts, activeToken));
    }

    /**
     * Stops the active requestAnimationFrame loop cleanly.
     */
    stopLoop() {
      this._isLoopRunning = false;
      this._loopToken += 1;
      if (this._rafId !== null) {
        global.cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    _handleStateChanged(nextState, prevState) {
      switch (nextState) {
        case GameState.MAIN_MENU:
          this._resetRunStats();
          this.scrollSpeed = this.currentLevel.baseSpeed * 0.55;
          if (typeof this.audio.updateEngine === 'function') {
            this.audio.updateEngine(false, 0, false);
          }
          break;

        case GameState.LEVEL_SELECT:
        case GameState.SETTINGS:
          this.scrollSpeed = this.currentLevel.baseSpeed * 0.45;
          if (typeof this.audio.updateEngine === 'function') {
            this.audio.updateEngine(false, 0, false);
          }
          break;

        case GameState.READY:
          this._resetRunStats();
          this.scrollSpeed = this.currentLevel.baseSpeed * 0.35;
          if (typeof this.audio.updateEngine === 'function') {
            this.audio.updateEngine(false, 0, false);
          }
          this.audio.playCue('toggle');
          break;

        case GameState.PLAYING:
          if (prevState !== GameState.PAUSED) {
            this.scrollSpeed = this.currentLevel.baseSpeed * 0.45;
          } else {
            this.scrollSpeed = this.currentLevel.baseSpeed;
          }
          this._lastTimestamp = performance.now();
          this.audio.playCue('confirm');
          break;

        case GameState.PAUSED:
          this.player.clearInputs();
          this._activeBoosting = false;
          if (typeof this.audio.updateEngine === 'function') {
            this.audio.updateEngine(false, 0, false);
          }
          this.audio.playCue('toggle');
          break;

        case GameState.LEVEL_COMPLETE:
          this.player.clearInputs();
          this.scrollSpeed = 0;
          this._activeBoosting = false;
          if (typeof this.audio.updateEngine === 'function') {
            this.audio.updateEngine(false, 0, false);
          }
          this._recordLevelCompletion();
          this.audio.playCue(
            this.championshipConfig && this.championshipConfig.isGrandFinale
              ? 'grand_victory'
              : this.championshipConfig && this.championshipConfig.enabled
                ? 'victory'
                : 'level_complete'
          );
          break;

        case GameState.GAME_OVER:
          this.player.clearInputs();
          this.scrollSpeed = 0;
          this._activeBoosting = false;
          if (typeof this.audio.updateEngine === 'function') {
            this.audio.updateEngine(false, 0, false);
          }
          this._bankRunCoinsOnDefeat();
          this.audio.playCue('game_over');
          break;

        default:
          break;
      }

      this._emitHudUpdate();
      if (this.onStateChange) {
        this.onStateChange(nextState, prevState, this.getSnapshot());
      }
    }

    _loop(timestamp, token) {
      if (!this._isLoopRunning || token !== this._loopToken) {
        return;
      }

      const rawDt = (timestamp - this._lastTimestamp) / 1000;
      this._lastTimestamp = timestamp;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      if (this._isLoopRunning && token === this._loopToken) {
        this._rafId = global.requestAnimationFrame((ts) => this._loop(ts, token));
      }
    }

    update(dt) {
      const state = this.stateManager.getState();

      // Freeze simulation cleanly while PAUSED, LEVEL_COMPLETE, or GAME_OVER
      if (
        state === GameState.PAUSED ||
        state === GameState.LEVEL_COMPLETE ||
        state === GameState.GAME_OVER
      ) {
        return;
      }

      const isPlaying = state === GameState.PLAYING;

      // Special Final Championship victory sequence after crossing finish line
      if (isPlaying && this.victoryActive) {
        this.victoryTimer = Math.max(0, this.victoryTimer - dt);
        this._victoryBurstTimer -= dt;
        this.scrollSpeed *= Math.exp(-1.2 * dt);

        if (this._victoryBurstTimer <= 0) {
          this._victoryBurstTimer = 0.28;
          const colors = ['#fbbf24', '#00e5ff', '#22c55e', '#f472b6'];
          const bx = 220 + ((this.particles.length * 73) % 520);
          const by = 110 + ((this.particles.length * 41) % 240);
          const color = colors[this.particles.length % colors.length];
          this._emitParticles(bx, by, color, 22);
        }

        this.track.update(dt, this.scrollSpeed);
        this.player.update(dt, { allowControl: false, speedRatio: 0.9 });
        this.obstacles.update(dt, this.scrollSpeed, { spawnActive: false });
        this._updateEffects(dt);

        if (this.victoryTimer <= 0) {
          this.victoryActive = false;
          this.transitionTo(GameState.LEVEL_COMPLETE);
        }
        this._emitHudUpdate();
        return;
      }

      const manualBoost = isPlaying && this.player.input.boost && this.energy > 0;
      const pickupBoost = isPlaying && this.boostPickupTimer > 0;
      const isBoosting = manualBoost || pickupBoost;

      if (isPlaying && manualBoost && !this._wasManualBoost) {
        this.audio.playCue('boost');
      }
      this._wasManualBoost = manualBoost;

      if (isPlaying) {
        this.elapsedTime += dt;
        this.remainingTime = Math.max(0, this.remainingTime - dt);
        this.collision.update(dt);
        this.difficultyRamp = Math.max(
          0,
          Math.min(1, this.distanceMeters / this.rules.targetDistance)
        );

        if (this.boostPickupTimer > 0) {
          this.boostPickupTimer = Math.max(0, this.boostPickupTimer - dt);
        }

        const scRamp = this.speedChallengeConfig.enabled
          ? 1 + ((this.speedChallengeConfig.maxSpeedRamp || 1.25) - 1) * this.difficultyRamp
          : 1.0;

        // Smooth acceleration, intra-level progression, & boost speed ramp
        const targetSpeed =
          this.currentLevel.baseSpeed * scRamp * (isBoosting ? 1.38 : 1.0);
        this.scrollSpeed +=
          (targetSpeed - this.scrollSpeed) * Math.min(1, dt * 4.8);

        const deltaMeters = this.scrollSpeed * dt * PIXELS_TO_METERS;
        this.distanceMeters += deltaMeters;
        this.score += deltaMeters * this.rules.distanceScorePerMeter;

        if (manualBoost && !pickupBoost) {
          this.energy = Math.max(0, this.energy - this.rules.boostDrainRate * dt);
        } else {
          this.energy = Math.min(
            this.maxEnergy,
            this.energy + this.rules.energyRegenRate * dt
          );
        }
      }

      const peakSpeedScale = this.speedChallengeConfig.enabled
        ? (this.speedChallengeConfig.maxSpeedRamp || 1.25) * 1.38
        : 1.38;
      const speedRatio = Math.min(
        1,
        this.scrollSpeed / (this.currentLevel.baseSpeed * peakSpeedScale)
      );
      this._activeSpeedRatio = speedRatio;
      this._activeBoosting = isBoosting;

      if (typeof this.audio.updateEngine === 'function') {
        this.audio.updateEngine(isPlaying && !this.victoryActive, speedRatio, isBoosting);
      }

      if (isPlaying && (isBoosting || Math.abs(this.player.vx) > 220)) {
        this._trailTimer -= dt;
        if (this._trailTimer <= 0) {
          this._trailTimer = isBoosting ? 0.035 : 0.065;
          const tailX = this.player.x + this.player.width * 0.5;
          const tailY = this.player.y + this.player.height;
          this._emitParticles(
            tailX + (Math.abs(this.player.vx) > 220 ? (this.player.vx > 0 ? -12 : 12) : 0),
            tailY,
            isBoosting ? '#00e5ff' : '#ffb703',
            3
          );
        }
      }

      this.track.update(dt, this.scrollSpeed);
      const trackSteerScale =
        (this.currentLevel.trackConfig &&
          this.currentLevel.trackConfig.steerResponsiveness) ||
        1;
      this.player.update(dt, {
        allowControl: isPlaying,
        speedRatio,
        steerScale: Math.max(
          this.speedChallengeConfig.steerResponsiveness || 1,
          trackSteerScale
        ),
      });
      this.obstacles.update(dt, this.scrollSpeed, {
        spawnActive: isPlaying,
        distanceMeters: this.distanceMeters,
        difficultyRamp: this.difficultyRamp,
      });
      this._updateEffects(dt);

      if (isPlaying) {
        // Evaluate route decision when locking into a split
        if (!this._wasRouteLocked && this.player.routeLocked) {
          const routeStatus = this.player.getRouteStatus();
          const cx = this.player.x + this.player.width * 0.5;
          const rMode = routeStatus.activeRouteMode;
          const isHighRiskOptional =
            rMode === 'risk-reward' || rMode === 'switch-combo';
          const isCostlyDangerLock =
            routeStatus.activeDangerBranch &&
            this.player.activeBranch === routeStatus.activeDangerBranch &&
            !isHighRiskOptional;

          if (isCostlyDangerLock) {
            // Incorrect costly decision (blocked route / mirage trap / Level 3 danger fork)
            this.wrongDecisions += 1;
            this.scoreMultiplier = 1.0;
            this.score = Math.max(0, this.score - this.rules.wrongDecisionPenalty);
            this.shakeTimer = 0.2;
            this.shakeIntensity = 7;
            const badLabel =
              rMode === 'blocked-vs-open'
                ? `BLOCKED! -${this.rules.wrongDecisionPenalty} · x1.0`
                : rMode === 'mirage-bait'
                  ? `TRAP BAIT! -${this.rules.wrongDecisionPenalty} · x1.0`
                  : `DANGER! -${this.rules.wrongDecisionPenalty} · x1.0`;
            this._spawnPopup(cx, this.player.y - 24, badLabel, '#ff2a5f');
            this.audio.playCue('impact');
          } else {
            this.successfulDecisions += 1;
            if (
              this.speedChallengeConfig.enabled &&
              (this.speedChallengeConfig.multiplierStep || 0) > 0
            ) {
              const step = this.speedChallengeConfig.multiplierStep;
              const maxMult = this.speedChallengeConfig.maxMultiplier || 4.0;
              this.scoreMultiplier = Math.min(
                maxMult,
                Math.round((this.scoreMultiplier + step) * 10) / 10
              );
              this.peakMultiplier = Math.max(
                this.peakMultiplier,
                this.scoreMultiplier
              );
            }
            const tookHighRisk =
              isHighRiskOptional &&
              routeStatus.activeDangerBranch &&
              this.player.activeBranch === routeStatus.activeDangerBranch;
            const riskBonus = tookHighRisk
              ? this.dangerousRoutesConfig.highRiskRewardBonus || 250
              : 0;
            const bonus =
              Math.round(this.rules.decisionBonus * this.scoreMultiplier) + riskBonus;
            this.score += bonus;
            const bonusText = tookHighRisk
              ? `+${bonus} HIGH RISK (x${this.scoreMultiplier.toFixed(1)})`
              : this.scoreMultiplier > 1
                ? `+${bonus} ROUTE (x${this.scoreMultiplier.toFixed(1)})`
                : `+${bonus} ROUTE!`;
            this._spawnPopup(
              cx,
              this.player.y - 24,
              bonusText,
              tookHighRisk ? '#ffb703' : '#00e5ff'
            );
          }
        }
        this._wasRouteLocked = this.player.routeLocked;

        this._resolvePickups();
        this._resolveCollisions();

        if (this.stateManager.is(GameState.PLAYING)) {
          if (this.distanceMeters >= this.rules.targetDistance) {
            if (this.championshipConfig.enabled) {
              this._startChampionshipVictory();
            } else {
              this.transitionTo(GameState.LEVEL_COMPLETE);
            }
          } else if (this.remainingTime <= 0) {
            this.failureReason = `TIME EXPIRED · ${Math.floor(this.distanceMeters)} / ${this.rules.targetDistance} M`;
            this.transitionTo(GameState.GAME_OVER);
          }
        }
      }

      this._emitHudUpdate();
    }

    _resolvePickups() {
      const pickups = this.collision.checkPlayerPickups(
        this.player,
        this.obstacles
      );
      for (let i = 0; i < pickups.length; i += 1) {
        const p = pickups[i];
        const multScore = Math.round((p.scoreBonus || 0) * this.scoreMultiplier);
        this.score += multScore;

        if (p.kind === 'switch') {
          const result = this.obstacles.applySwitch(
            p.targetGroup,
            p.switchAction,
            p.alternateGroup,
            {
              deactivateGroups: p.deactivateGroups,
              activateGroups: p.activateGroups,
              toggleGroups: p.toggleGroups,
            }
          );
          const swEnergy = Number(this.environmentalConfig.switchEnergyBonus) || 0;
          if (swEnergy > 0) {
            this.energy = Math.min(this.maxEnergy, this.energy + swEnergy);
          }
          this._emitParticles(p.x, p.y, '#38bdf8', 20);
          for (let j = 0; j < result.affectedItems.length; j += 1) {
            const gate = result.affectedItems[j];
            this._emitParticles(
              gate.x + gate.width * 0.5,
              gate.y + gate.height * 0.5,
              gate.active ? '#ff2a5f' : '#22c55e',
              12
            );
          }
          const tagNote = p.tag ? `[${p.tag}] ` : '';
          const swLabel =
            p.switchAction === 'combo'
              ? `${tagNote}COMBO FLIP!`
              : p.switchAction === 'toggle'
                ? `${tagNote}GATES FLIPPED!`
                : result.deactivated > 0
                  ? `${tagNote}HAZARD DISARMED!`
                  : `SWITCH +${multScore}`;
          this._spawnPopup(p.x, p.y - 12, swLabel, '#38bdf8');
          this.audio.playCue('confirm');
        } else if (p.kind === 'boost') {
          this.energy = Math.min(this.maxEnergy, this.energy + (p.energyBonus || 40));
          this.boostPickupTimer = Math.max(
            this.boostPickupTimer,
            p.boostDuration || 1.8
          );
          this._emitParticles(p.x, p.y, '#00e5ff', 18);
          this._spawnPopup(p.x, p.y - 12, 'BOOST!', '#00e5ff');
          this.audio.playCue('boost');
        } else if (p.kind === 'repair') {
          const healed = this.player.heal(p.healAmount || 1);
          this.shields = this.player.health;
          this._emitParticles(p.x, p.y, '#22c55e', 18);
          this._spawnPopup(
            p.x,
            p.y - 12,
            healed > 0 ? '+1 LIFE ♥' : 'LIVES MAX',
            '#22c55e'
          );
          this.audio.playCue('repair');
        } else {
          this.coins += 1;
          this._emitParticles(p.x, p.y, '#fbbf24', 14);
          this._spawnPopup(
            p.x,
            p.y - 10,
            `+${multScore || 150}`,
            '#fbbf24'
          );
          this.audio.playCue('coin');
        }
      }
    }

    _resolveCollisions() {
      const events = this.collision.detectCollisions(
        this.player,
        this.obstacles,
        this.track
      );
      if (events.length === 0) {
        return;
      }

      for (let i = 0; i < events.length; i += 1) {
        const evt = events[i];
        const dmg = this.player.applyDamage(evt.damage || 1);
        this.shields = this.player.health;

        if (dmg.damaged) {
          this.collisionsCount += 1;
          const lostMult = this.scoreMultiplier > 1;
          this.scoreMultiplier = 1.0;
          this.score = Math.max(0, this.score - this.rules.collisionPenalty);
          const obsKind = evt.obstacle ? evt.obstacle.kind : '';
          const isMajorImpact =
            dmg.defeated ||
            obsKind === 'roadblock' ||
            obsKind === 'blockade' ||
            obsKind === 'laser_gate' ||
            obsKind === 'trap_zone' ||
            obsKind === 'moving';
          this.shakeTimer = isMajorImpact ? 0.34 : 0.24;
          this.shakeIntensity = isMajorImpact ? 13 : 8;
          this.scrollSpeed = Math.max(
            this.currentLevel.baseSpeed * 0.45,
            this.scrollSpeed * 0.72
          );
          this._emitParticles(evt.x, evt.y, '#ff4d6d', isMajorImpact ? 24 : 16);
          if (isMajorImpact) {
            this._emitShockwave(evt.x, evt.y, '#ff4d6d', 64);
          }
          this._spawnPopup(
            evt.x,
            evt.y - 16,
            `-${this.rules.collisionPenalty} // -1 HP${lostMult ? ' · x1.0' : ''}`,
            '#ff4d6d'
          );
          this.audio.playCue('impact');

          if (dmg.defeated) {
            this.failureReason = `SHIELDS DEPLETED · ${Math.floor(this.distanceMeters)} / ${this.rules.targetDistance} M`;
            this.transitionTo(GameState.GAME_OVER);
            break;
          }
        }
      }
    }

    _emitParticles(x, y, color, count = 14) {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (i % 3) * 0.2;
        const speed = 75 + (i % 5) * 34;
        const life = 0.35 + (i % 4) * 0.08;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 2.5 + (i % 3),
          life,
          maxLife: life,
          color,
        });
      }
    }

    _emitShockwave(x, y, color, maxRadius = 60) {
      this.particles.push({
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 10,
        maxRadius,
        life: 0.32,
        maxLife: 0.32,
        color,
      });
    }

    _spawnPopup(x, y, text, color) {
      this.popups.push({
        x,
        y,
        text,
        color,
        life: 0.75,
        maxLife: 0.75,
      });
    }

    _updateEffects(dt) {
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      }

      for (let i = this.particles.length - 1; i >= 0; i -= 1) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= Math.exp(-4 * dt);
        pt.vy *= Math.exp(-4 * dt);
        if (pt.kind === 'ring') {
          const progress = 1 - Math.max(0, pt.life / pt.maxLife);
          pt.radius = 10 + (pt.maxRadius - 10) * progress;
        }
        pt.life -= dt;
        if (pt.life <= 0) {
          const last = this.particles.length - 1;
          if (i !== last) {
            this.particles[i] = this.particles[last];
          }
          this.particles.pop();
        }
      }
      if (this.particles.length > 220) {
        this.particles.length = 220;
      }

      for (let i = this.popups.length - 1; i >= 0; i -= 1) {
        const pop = this.popups[i];
        pop.y -= 42 * dt;
        pop.life -= dt;
        if (pop.life <= 0) {
          this.popups.splice(i, 1);
        }
      }
    }

    _renderEffects(ctx) {
      ctx.save();
      for (let i = 0; i < this.particles.length; i += 1) {
        const pt = this.particles[i];
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.globalAlpha = alpha;
        if (pt.kind === 'ring') {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 3 * alpha;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.textAlign = 'center';
      ctx.font = '800 13px Consolas, ui-monospace, monospace';
      for (let i = 0; i < this.popups.length; i += 1) {
        const pop = this.popups[i];
        ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.restore();
    }

    /**
     * Renders the racing environment using uniform scaling so game objects
     * never stretch regardless of screen aspect ratio.
     */
    render() {
      if (!this.ctx) {
        return;
      }

      const ctx = this.ctx;
      const canvasW = this.canvas.width;
      const canvasH = this.canvas.height;

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#070b15';
      ctx.fillRect(0, 0, canvasW, canvasH);

      const scale = Math.min(
        canvasW / this.logicalWidth,
        canvasH / this.logicalHeight
      );
      const drawW = this.logicalWidth * scale;
      const drawH = this.logicalHeight * scale;
      const offsetX = (canvasW - drawW) * 0.5;
      const offsetY = (canvasH - drawH) * 0.5;

      ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
      ctx.beginPath();
      ctx.rect(0, 0, this.logicalWidth, this.logicalHeight);
      ctx.clip();

      if (this.shakeTimer > 0 && (!this.settings || this.settings.screenShake !== false)) {
        const mag = this.shakeIntensity * (this.shakeTimer / 0.28);
        const sx = (Math.sin(this.elapsedTime * 95) || 0) * mag;
        const sy = (Math.cos(this.elapsedTime * 110) || 0) * mag * 0.6;
        ctx.translate(sx, sy);
      }

      this.track.render(ctx, {
        selectedRoute: this.player.selectedRoute,
        routeLocked: this.player.routeLocked,
        showRouteFeedback: true,
        finishScreenY:
          this.championshipConfig.enabled && this.championshipConfig.hasFinishLine
            ? this.player.y -
              (this.rules.targetDistance - this.distanceMeters) / PIXELS_TO_METERS
            : null,
        finishLabel: this.championshipConfig.finishLabel || 'CHAMPIONSHIP FINISH',
      });
      this.obstacles.render(ctx);
      this.player.draw(ctx);
      this._renderSpeedEffects(ctx);
      this._renderEffects(ctx);

      if (this.victoryActive) {
        this._renderVictoryOverlay(ctx);
      }

      ctx.restore();
    }

    _renderSpeedEffects(ctx) {
      const ratio = this._activeSpeedRatio || 0;
      const boosting = Boolean(this._activeBoosting);
      if (ratio <= 0.2 && !boosting) {
        return;
      }

      ctx.save();
      const intensity = Math.min(1, ratio * 0.85 + (boosting ? 0.35 : 0));
      const streakCount = boosting ? 18 : 12;
      const streakLen = 36 + intensity * 64;
      const span = this.logicalHeight + streakLen * 2;

      ctx.lineWidth = boosting ? 2.5 : 1.75;
      for (let i = 0; i < streakCount; i += 1) {
        const isLeft = i % 2 === 0;
        const laneOffset = 22 + ((i * 29) % 130);
        const x = isLeft ? laneOffset : this.logicalWidth - laneOffset;
        const speedMul = 1.45 + (i % 4) * 0.28 + (boosting ? 0.55 : 0);
        const y =
          ((this.track.distance * speedMul + i * 113) % span) - streakLen;
        ctx.strokeStyle = boosting
          ? i % 3 === 0
            ? `rgba(255, 183, 3, ${0.42 * intensity})`
            : `rgba(0, 229, 255, ${0.46 * intensity})`
          : `rgba(148, 163, 184, ${0.26 * intensity})`;

        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + streakLen);
        ctx.stroke();
      }

      if (boosting || ratio > 0.72) {
        const glowAlpha = boosting ? 0.14 : (ratio - 0.72) * 0.32;
        const edgeGrad = ctx.createLinearGradient(0, 0, this.logicalWidth, 0);
        edgeGrad.addColorStop(0, `rgba(0, 229, 255, ${glowAlpha})`);
        edgeGrad.addColorStop(0.14, 'rgba(0, 229, 255, 0)');
        edgeGrad.addColorStop(0.86, 'rgba(255, 183, 3, 0)');
        edgeGrad.addColorStop(1, `rgba(255, 183, 3, ${glowAlpha})`);
        ctx.fillStyle = edgeGrad;
        ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
      }
      ctx.restore();
    }

    _startChampionshipVictory() {
      this.victoryActive = true;
      this.victoryTimer = Math.max(0.8, Number(this.championshipConfig.victoryDuration) || 1.8);
      this._victoryBurstTimer = 0;
      this.player.clearInputs();
      this.player.invulnerableTimer = 99;
      this.score += 1000;
      this._emitParticles(
        this.player.x + this.player.width * 0.5,
        this.player.y,
        '#fbbf24',
        28
      );
      this._spawnPopup(
        this.player.x + this.player.width * 0.5,
        this.player.y - 36,
        'FINISH! +1000 CHAMPIONSHIP!',
        '#fbbf24'
      );
      this.audio.playCue('victory');
    }

    _renderVictoryOverlay(ctx) {
      ctx.save();
      ctx.fillStyle = 'rgba(9, 14, 26, 0.52)';
      ctx.fillRect(140, 195, this.logicalWidth - 280, 96);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.strokeRect(140, 195, this.logicalWidth - 280, 96);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#00e5ff';
      ctx.font = '800 13px Consolas, ui-monospace, monospace';
      ctx.fillText('FINISH LINE CROSSED', this.logicalWidth * 0.5, 224);

      ctx.fillStyle = '#fbbf24';
      ctx.font = '900 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('CHAMPIONSHIP VICTORY!', this.logicalWidth * 0.5, 260);
      ctx.restore();
    }

    _getTutorialHint(routeStatus) {
      if (!this.stateManager.is(GameState.PLAYING)) {
        return '';
      }

      if (this.dangerousRoutesConfig.enabled) {
        if (!routeStatus.isSplit && routeStatus.distanceToSplit <= 320 && routeStatus.dangerBranch) {
          const dangerSide = routeStatus.dangerBranch.toUpperCase();
          const safeSide =
            routeStatus.dangerBranch === 'left' ? 'RIGHT (E) ▶' : '◀ LEFT (Q)';
          if (routeStatus.routeMode === 'blocked-vs-open') {
            return `⛔ ${dangerSide} ROUTE BLOCKED — TAKE ${safeSide}!`;
          }
          if (routeStatus.routeMode === 'switch-combo') {
            return `⇄ SWITCH COMBO [A]/[B]: HIT TRACK SWITCHES OR EMP [F] TO UNLOCK ${dangerSide} LOOT!`;
          }
          if (routeStatus.routeMode === 'mirage-bait') {
            return `◈ MIRAGE BAIT ON ${dangerSide}! SHIMMER COINS GUARD A TRAP — TAKE ${safeSide}!`;
          }
          return `★ ROUTE CHOICE: ${safeSide} SAFE · ${dangerSide} HIGH RISK / HIGH LOOT!`;
        }
        return '';
      }

      if (this.speedChallengeConfig.enabled && this.speedChallengeConfig.dangerBranchesEnabled) {
        if (!routeStatus.isSplit && routeStatus.dangerBranch && routeStatus.distanceToSplit <= 320) {
          const safeSide =
            routeStatus.dangerBranch === 'left' ? 'RIGHT (E) ▶' : '◀ LEFT (Q)';
          return `⚠ DANGER ${routeStatus.dangerBranch.toUpperCase()} AHEAD — SWITCH TO ${safeSide}!`;
        }
        if (
          routeStatus.isSplit &&
          routeStatus.activeDangerBranch &&
          routeStatus.currentBranch === routeStatus.activeDangerBranch
        ) {
          return '⚠ DANGER BRANCH! WATCH FOR HIGH-SPEED DRONES & BARRICADES!';
        }
        return '';
      }

      if (this.forestConfig && this.forestConfig.enabled) {
        if (!routeStatus.isSplit && routeStatus.distanceToSplit <= 330) {
          return '🌲 FOREST SPLIT AHEAD — PICK ◀ LEFT (Q) OR RIGHT (E) ▶!';
        }
        return '';
      }

      if (this.finaleConfig && this.finaleConfig.enabled) {
        if (!routeStatus.isSplit && routeStatus.distanceToSplit <= 330) {
          return '🏁 FINALE FORK AHEAD — PICK ◀ LEFT (Q) OR RIGHT (E) ▶! [F] FOR EMP';
        }
        return '';
      }

      if (!(this.currentLevel.obstacleConfig && this.currentLevel.obstacleConfig.isGuidedIntro)) {
        return '';
      }
      if (this.distanceMeters < 105) {
        return 'CONTROLS: STEER WITH ← → / A D  •  HOLD SPACE TO BOOST';
      }
      if (!routeStatus.isSplit && this.distanceMeters < 320) {
        return 'SPLIT AHEAD! PICK ◀ LEFT (Q) OR RIGHT (E) ▶ BEFORE THE GATE';
      }
      if (routeStatus.isSplit && this.distanceMeters < 380) {
        return 'ROUTE LOCKED! FOLLOW THE BRANCH UNTIL THE TRACKS MERGE';
      }
      if (this.distanceMeters >= 360 && this.distanceMeters < 680) {
        return 'DODGE CONES & BARRIERS  •  COLLECT COINS & BOOST ORBS';
      }
      if (this.distanceMeters >= this.rules.targetDistance - 240) {
        return `FINAL STRETCH! REACH ${this.rules.targetDistance}M TO CLEAR THE STAGE`;
      }
      return '';
    }

    _computePerformance() {
      let grade = 'C';
      if (
        this.collisionsCount === 0 &&
        this.shields === this.maxShields &&
        this.remainingTime >= 15
      ) {
        grade = 'S';
      } else if (this.collisionsCount <= 1 && this.shields >= 2) {
        grade = 'A';
      } else if (this.shields >= 1 && this.collisionsCount <= 3) {
        grade = 'B';
      }

      const crashText =
        this.collisionsCount === 0
          ? 'CLEAN RUN'
          : `${this.collisionsCount} HIT${this.collisionsCount > 1 ? 'S' : ''}`;
      const multPart = this.speedChallengeConfig.enabled
        ? ` · PEAK x${this.peakMultiplier.toFixed(1)}`
        : '';
      return {
        grade,
        summary: `${crashText}${multPart} · ${this.coins} COINS · ${Math.ceil(this.remainingTime)}S LEFT`,
      };
    }

    getSnapshot() {
      const routeStatus = this.player.getRouteStatus();
      const performance = this._computePerformance();
      const tutorialHint = this._getTutorialHint(routeStatus);
      const tutorialTone =
        this.speedChallengeConfig.enabled && tutorialHint.length > 0
          ? 'danger'
          : 'info';
      const saveSnap = this.storage.getSnapshot();
      return {
        score: this.score,
        elapsedTime: this.elapsedTime,
        remainingTime: this.remainingTime,
        distanceMeters: this.distanceMeters,
        targetDistance: this.rules.targetDistance,
        coins: this.coins,
        collisionsCount: this.collisionsCount,
        scoreMultiplier: this.scoreMultiplier,
        peakMultiplier: this.peakMultiplier,
        multiplierEnabled: Boolean(
          this.speedChallengeConfig.enabled &&
            (this.speedChallengeConfig.multiplierStep || 0) > 0
        ),
        difficultyRamp: this.difficultyRamp,
        currentSpeed: this.scrollSpeed,
        levelNumber: this.levelIndex + 1,
        levelName: this.currentLevel.name,
        levelBriefing: this.currentLevel.briefing || '',
        tutorialHint,
        tutorialTone,
        performanceGrade: performance.grade,
        performanceSummary: performance.summary,
        selectedRoute: routeStatus.selectedRoute,
        routeLocked: routeStatus.routeLocked,
        isDecisionWindow: routeStatus.isDecisionWindow,
        currentBranch: routeStatus.currentBranch,
        dangerBranch: routeStatus.dangerBranch,
        activeDangerBranch: routeStatus.activeDangerBranch,
        routeMode: routeStatus.routeMode,
        activeRouteMode: routeStatus.activeRouteMode,
        dangerousRoutesEnabled: Boolean(this.dangerousRoutesConfig.enabled),
        isChampionship: Boolean(this.championshipConfig.enabled),
        isGrandFinale: Boolean(
          this.championshipConfig && this.championshipConfig.isGrandFinale
        ),
        completionTheme: (this.currentLevel && this.currentLevel.completionTheme) || '',
        victoryActive: Boolean(this.victoryActive),
        failureReason:
          this.failureReason ||
          `RUN TERMINATED · ${Math.floor(this.distanceMeters)} / ${this.rules.targetDistance} M`,
        sequenceIndex: routeStatus.sequenceIndex,
        sequenceCount: routeStatus.sequenceCount,
        sequenceLabel: routeStatus.sequenceLabel,
        energy: this.energy,
        maxEnergy: this.maxEnergy,
        overrideCost: this.rules.overrideCost,
        environmentalEnabled: Boolean(this.environmentalConfig.enabled),
        hasActiveHazards: this.obstacles.hasActiveEnvironmentalHazards(),
        lowEnergyPercent: this.rules.lowEnergyPercent,
        lowTimeSeconds: this.rules.lowTimeSeconds,
        lowHealthThreshold: this.rules.lowHealthThreshold,
        shields: this.shields,
        maxShields: this.maxShields,
        highestUnlocked: saveSnap.highestUnlocked,
        completedCount: saveSnap.completedCount,
        totalCoins: saveSnap.totalCoins,
        totalLevels: saveSnap.totalLevels,
        settings: saveSnap.settings,
        mode: this.stateManager.getState(),
        loopCount: this._isLoopRunning ? 1 : 0,
      };
    }

    _emitHudUpdate() {
      if (this.onHudUpdate) {
        this.onHudUpdate(this.getSnapshot());
      }
    }
  }

  SplitTrack.GameState = GameState;
  SplitTrack.StateManager = StateManager;
  SplitTrack.Game = Game;
})(window);
