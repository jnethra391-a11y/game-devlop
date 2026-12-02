(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * ObstacleManager provides the structural foundation for spawning,
   * pooling, updating, and rendering track obstacles.
   */
  class ObstacleManager {
    constructor(track) {
      this.track = track;
      this.items = [];
      this.spawnTimer = 0;
    }

    /**
     * Clears active obstacles and resets spawn timing.
     */
    reset() {
      this.items.length = 0;
      this.spawnTimer = 0;
    }

    /**
     * Updates obstacle positions and spawn cadence (foundation hook).
     * @param {number} _dt Delta time in seconds
     * @param {number} _speed Current track speed
     */
    update(_dt, _speed) {
      // Obstacle spawning and movement will be implemented during gameplay phase.
    }

    /**
     * Returns active obstacle bounding boxes for CollisionSystem.
     * @returns {Array<{x: number, y: number, width: number, height: number}>}
     */
    getActiveBounds() {
      return this.items.map((item) => ({
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
      }));
    }

    /**
     * Renders active obstacles onto the canvas.
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      for (let i = 0; i < this.items.length; i += 1) {
        const obs = this.items[i];
        ctx.fillStyle = obs.color || '#ff4d6d';
        ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
      }
    }
  }

  SplitTrack.ObstacleManager = ObstacleManager;
})(window);
