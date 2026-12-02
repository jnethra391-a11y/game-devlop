(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * ObstacleManager provides the structural foundation for tracking,
   * updating, exposing normalized rect/circle hitboxes, and rendering obstacles.
   */
  class ObstacleManager {
    constructor(track) {
      this.track = track;
      this.items = [];
      this.spawnTimer = 0;
      this._nextId = 1;
    }

    /**
     * Clears active obstacles and resets spawn timing.
     */
    reset() {
      this.items.length = 0;
      this.spawnTimer = 0;
    }

    /**
     * Adds an obstacle descriptor (supports 'rect' or 'circle' shape).
     * @param {object} config
     * @returns {object}
     */
    addObstacle(config) {
      const shape = config.shape === 'circle' ? 'circle' : 'rect';
      const item = {
        id: config.id !== undefined ? config.id : this._nextId++,
        shape,
        x: config.x || 0,
        y: config.y || 0,
        width: config.width || 40,
        height: config.height || 40,
        radius: config.radius || 20,
        damage: config.damage || 1,
        color: config.color || '#ff4d6d',
        hit: false,
      };
      this.items.push(item);
      return item;
    }

    /**
     * Updates active obstacle positions and removes offscreen items.
     * @param {number} dt Delta time in seconds
     * @param {number} speed Current track speed
     */
    update(dt, speed) {
      for (let i = this.items.length - 1; i >= 0; i -= 1) {
        const obs = this.items[i];
        obs.y += speed * dt;
        const bottom = obs.shape === 'circle' ? obs.y - obs.radius : obs.y;
        if (bottom > this.track.height + 80) {
          this.items.splice(i, 1);
        }
      }
    }

    /**
     * Returns normalized rect/circle hitboxes for CollisionSystem.
     * @returns {Array<object>}
     */
    getActiveBounds() {
      return this.items.map((item) => {
        if (item.shape === 'circle') {
          return {
            id: item.id,
            ref: item,
            type: 'circle',
            x: item.x,
            y: item.y,
            radius: item.radius,
            damage: item.damage,
          };
        }
        return {
          id: item.id,
          ref: item,
          type: 'rect',
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
          damage: item.damage,
        };
      });
    }

    /**
     * Renders active obstacles onto the canvas.
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      ctx.save();
      for (let i = 0; i < this.items.length; i += 1) {
        const obs = this.items[i];
        ctx.globalAlpha = obs.hit ? 0.35 : 1;
        ctx.fillStyle = obs.color || '#ff4d6d';

        if (obs.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(obs.x, obs.y, obs.radius, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
        }
      }
      ctx.restore();
    }
  }

  SplitTrack.ObstacleManager = ObstacleManager;
})(window);
