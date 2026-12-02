(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 600;

  /**
   * Canonical game states.
   */
  const GameState = Object.freeze({
    LOADING: 'LOADING',
    MAIN_MENU: 'MAIN_MENU',
    LEVEL_SELECT: 'LEVEL_SELECT',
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
    [GameState.MAIN_MENU]: [GameState.LEVEL_SELECT, GameState.READY],
    [GameState.LEVEL_SELECT]: [GameState.READY, GameState.MAIN_MENU],
    [GameState.READY]: [GameState.PLAYING, GameState.LEVEL_SELECT, GameState.MAIN_MENU],
    [GameState.PLAYING]: [
      GameState.PAUSED,
      GameState.LEVEL_COMPLETE,
      GameState.GAME_OVER,
      GameState.MAIN_MENU,
    ],
    [GameState.PAUSED]: [GameState.PLAYING, GameState.READY, GameState.MAIN_MENU],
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
      this.collision = new SplitTrack.CollisionSystem();

      this.score = 0;
      this.elapsedTime = 0;
      this.energy = 100;
      this.shields = 3;
      this.maxShields = 3;
      this.scrollSpeed = this.currentLevel.baseSpeed * 0.45;

      // Single-loop guard state
      this._rafId = null;
      this._isLoopRunning = false;
      this._loopToken = 0;
      this._lastTimestamp = 0;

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

    /**
     * Selects a level by index and refreshes track configuration.
     * @param {number} index
     */
    selectLevel(index) {
      const levels = SplitTrack.LevelRegistry.getAll();
      const safeIndex =
        Number.isInteger(index) && index >= 0 && index < levels.length ? index : 0;

      this.levelIndex = safeIndex;
      this.currentLevel = SplitTrack.LevelRegistry.getByIndex(safeIndex);
      this.track.setLevel(this.currentLevel);
      this._emitHudUpdate();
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
      this.audio.playCue(accepted ? 'confirm' : 'toggle');
      this._emitHudUpdate();
      return accepted;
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
          this.scrollSpeed = this.currentLevel.baseSpeed * 0.55;
          this.elapsedTime = 0;
          this.score = 0;
          this.energy = 100;
          this.shields = this.maxShields;
          this.track.reset();
          this.player.reset();
          this.obstacles.reset();
          break;

        case GameState.LEVEL_SELECT:
          this.scrollSpeed = this.currentLevel.baseSpeed * 0.45;
          break;

        case GameState.READY:
          this.elapsedTime = 0;
          this.score = 0;
          this.energy = 100;
          this.shields = this.maxShields;
          this.scrollSpeed = this.currentLevel.baseSpeed * 0.35;
          this.track.reset();
          this.player.reset();
          this.obstacles.reset();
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
          this.audio.playCue('toggle');
          break;

        case GameState.LEVEL_COMPLETE:
        case GameState.GAME_OVER:
          this.player.clearInputs();
          this.scrollSpeed = 0;
          this.audio.playCue('toggle');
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
      const isBoosting = isPlaying && this.player.input.boost && this.energy > 0;

      if (isPlaying) {
        this.elapsedTime += dt;

        // Smooth acceleration & boost speed ramp
        const targetSpeed =
          this.currentLevel.baseSpeed * (isBoosting ? 1.38 : 1.0);
        this.scrollSpeed +=
          (targetSpeed - this.scrollSpeed) * Math.min(1, dt * 4.5);

        if (isBoosting) {
          this.energy = Math.max(0, this.energy - 28 * dt);
        } else {
          this.energy = Math.min(100, this.energy + 12 * dt);
        }
      }

      const speedRatio = Math.min(
        1,
        this.scrollSpeed / (this.currentLevel.baseSpeed * 1.38)
      );

      this.track.update(dt, this.scrollSpeed);
      this.player.update(dt, {
        allowControl: isPlaying,
        speedRatio,
      });
      this.obstacles.update(dt, this.scrollSpeed);

      if (isPlaying) {
        this.collision.checkPlayerObstacles(this.player, this.obstacles);
      }

      this._emitHudUpdate();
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

      this.track.render(ctx, {
        selectedRoute: this.player.selectedRoute,
        routeLocked: this.player.routeLocked,
        showRouteFeedback: true,
      });
      this.obstacles.render(ctx);
      this.player.draw(ctx);

      ctx.restore();
    }

    getSnapshot() {
      const routeStatus = this.player.getRouteStatus();
      return {
        score: this.score,
        elapsedTime: this.elapsedTime,
        levelNumber: this.levelIndex + 1,
        levelName: this.currentLevel.name,
        selectedRoute: routeStatus.selectedRoute,
        routeLocked: routeStatus.routeLocked,
        isDecisionWindow: routeStatus.isDecisionWindow,
        currentBranch: routeStatus.currentBranch,
        sequenceIndex: routeStatus.sequenceIndex,
        sequenceCount: routeStatus.sequenceCount,
        sequenceLabel: routeStatus.sequenceLabel,
        energy: this.energy,
        shields: this.shields,
        maxShields: this.maxShields,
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
