(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 600;

  /**
   * Game coordinates the core animation loop, canvas scaling,
   * state transitions, and modular subsystem updates/renders.
   */
  class Game {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {SplitTrack.AudioManager} audio
     */
    constructor(canvas, audio) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.audio = audio;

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
      this.hud = new SplitTrack.HUD();

      this.score = 0;
      this.scrollSpeed = this.currentLevel.baseSpeed;
      this._rafId = null;
      this._lastTimestamp = 0;

      this._loop = this._loop.bind(this);
      this.resize();
    }

    /**
     * Adjusts the canvas backing store for sharp HiDPI rendering
     * while preserving the logical 960x600 coordinate space.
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
     * Starts the render/update loop.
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
      this.scrollSpeed = this.currentLevel.baseSpeed * 0.6;
      this.player.reset();
      this.obstacles.reset();
    }

    /**
     * Transitions from title screen into the active foundation preview state.
     */
    enterReadyState() {
      this.mode = 'READY';
      this.scrollSpeed = this.currentLevel.baseSpeed;
      this.player.reset();
      this.obstacles.reset();
      this.audio.playCue('confirm');
    }

    _loop(timestamp) {
      const rawDt = (timestamp - this._lastTimestamp) / 1000;
      this._lastTimestamp = timestamp;
      // Clamp delta time to prevent jumps when switching tabs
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
        this.collision.checkPlayerObstacles(this.player, this.obstacles);
      }

      this.hud.update({
        score: this.score,
        speed: this.scrollSpeed,
        levelName: this.currentLevel.name,
      });
    }

    render() {
      if (!this.ctx) {
        return;
      }

      const scaleX = this.canvas.width / this.logicalWidth;
      const scaleY = this.canvas.height / this.logicalHeight;

      this.ctx.save();
      this.ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      this.track.render(this.ctx);
      this.obstacles.render(this.ctx);
      this.player.render(this.ctx);
      this.hud.render(this.ctx, {
        mode: this.mode,
        width: this.logicalWidth,
        height: this.logicalHeight,
      });

      this.ctx.restore();
    }
  }

  SplitTrack.Game = Game;
})(window);
