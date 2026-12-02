(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 600;

  /**
   * Game coordinates the requestAnimationFrame loop, aspect-preserving
   * Canvas scaling, state transitions, and pure Canvas rendering.
   * UI updates are delegated outward via an optional onHudUpdate callback.
   */
  class Game {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {SplitTrack.AudioManager} audio
     * @param {{onHudUpdate?: (state: object) => void}} [options]
     */
    constructor(canvas, audio, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.audio = audio;
      this.onHudUpdate =
        typeof options.onHudUpdate === 'function' ? options.onHudUpdate : null;

      this.logicalWidth = LOGICAL_WIDTH;
      this.logicalHeight = LOGICAL_HEIGHT;
      this.mode = 'LOADING'; // LOADING | TITLE | READY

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
      this.scrollSpeed = this.currentLevel.baseSpeed;

      this._rafId = null;
      this._lastTimestamp = 0;

      this._loop = this._loop.bind(this);
      this.resize();
      this._emitHudUpdate();
    }

    /**
     * Adjusts the Canvas backing store for crisp HiDPI rendering
     * without stretching logical coordinates.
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
     * Starts the requestAnimationFrame rendering loop.
     */
    startLoop() {
      if (this._rafId !== null) {
        return;
      }
      this._lastTimestamp = performance.now();
      this._rafId = global.requestAnimationFrame(this._loop);
    }

    /**
     * Transitions from loading state into the interactive title screen.
     */
    enterTitle() {
      this.mode = 'TITLE';
      this.elapsedTime = 0;
      this.scrollSpeed = this.currentLevel.baseSpeed * 0.65;
      this.player.reset();
      this.obstacles.reset();
      this._emitHudUpdate();
    }

    /**
     * Transitions from title screen into the active racing viewport.
     */
    enterReadyState() {
      this.mode = 'READY';
      this.elapsedTime = 0;
      this.scrollSpeed = this.currentLevel.baseSpeed;
      this.player.reset();
      this.obstacles.reset();
      this.audio.playCue('confirm');
      this._emitHudUpdate();
    }

    _loop(timestamp) {
      const rawDt = (timestamp - this._lastTimestamp) / 1000;
      this._lastTimestamp = timestamp;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      this._rafId = global.requestAnimationFrame(this._loop);
    }

    update(dt) {
      this.track.update(dt, this.scrollSpeed);
      this.player.update(dt);
      this.obstacles.update(dt, this.scrollSpeed);

      if (this.mode === 'READY') {
        this.elapsedTime += dt;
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

      this.track.render(ctx);
      this.obstacles.render(ctx);
      this.player.render(ctx);

      ctx.restore();
    }

    _emitHudUpdate() {
      if (!this.onHudUpdate) {
        return;
      }
      this.onHudUpdate({
        score: this.score,
        elapsedTime: this.elapsedTime,
        levelNumber: this.levelIndex + 1,
        levelName: this.currentLevel.name,
        energy: this.energy,
        shields: this.shields,
        maxShields: this.maxShields,
        mode: this.mode,
      });
    }
  }

  SplitTrack.Game = Game;
})(window);
