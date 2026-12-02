(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * Player represents the player's racer entity, bounds, and placeholder
   * arcade rendering. Full steering and split-branch switching will build on this.
   */
  class Player {
    constructor(track) {
      this.track = track;
      this.width = 40;
      this.height = 72;
      this.x = 0;
      this.y = 0;
      this.branch = 'left';
      this.laneIndex = 1;
      this.input = {
        left: false,
        right: false,
        boost: false,
      };
      this.reset();
    }

    /**
     * Resets the player vehicle to the default starting position.
     */
    reset() {
      const geo = this.track.getGeometry();
      const targetBranch =
        this.branch === 'right' ? geo.rightBranch : geo.leftBranch;
      const laneX = targetBranch.laneCenters[this.laneIndex] || geo.centerX;

      this.x = laneX - this.width * 0.5;
      this.y = this.track.height - this.height - 46;
    }

    /**
     * Updates player state for the current frame (foundation hook).
     * @param {number} _dt Delta time in seconds
     */
    update(_dt) {
      // Gameplay movement/steering will be implemented in a later phase.
    }

    /**
     * Returns an AABB bounding box for collision checks.
     */
    getBounds() {
      return {
        x: this.x,
        y: this.y,
        width: this.width,
        height: this.height,
      };
    }

    /**
     * Renders a crisp arcade vector racer placeholder.
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      const cx = this.x + this.width * 0.5;

      ctx.save();

      // Subtle underglow
      ctx.shadowColor = 'rgba(0, 229, 255, 0.55)';
      ctx.shadowBlur = 16;

      // Car chassis
      ctx.fillStyle = '#00e5ff';
      this._roundRect(ctx, this.x, this.y, this.width, this.height, 10);
      ctx.fill();

      ctx.shadowBlur = 0;

      // Racing stripe
      ctx.fillStyle = '#082f49';
      ctx.fillRect(cx - 5, this.y + 6, 10, this.height - 12);

      // Cockpit canopy
      ctx.fillStyle = '#0f172a';
      this._roundRect(ctx, this.x + 7, this.y + 18, this.width - 14, 24, 6);
      ctx.fill();

      // Headlight beams
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(this.x + 6, this.y + 2, 8, 5);
      ctx.fillRect(this.x + this.width - 14, this.y + 2, 8, 5);

      // Tail lights
      ctx.fillStyle = '#ff4d6d';
      ctx.fillRect(this.x + 6, this.y + this.height - 6, 9, 4);
      ctx.fillRect(this.x + this.width - 15, this.y + this.height - 6, 9, 4);

      ctx.restore();
    }

    _roundRect(ctx, x, y, width, height, radius) {
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + width - radius, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
      ctx.lineTo(x + width, y + height - radius);
      ctx.quadraticCurveTo(
        x + width,
        y + height,
        x + width - radius,
        y + height
      );
      ctx.lineTo(x + radius, y + height);
      ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
    }
  }

  SplitTrack.Player = Player;
})(window);
