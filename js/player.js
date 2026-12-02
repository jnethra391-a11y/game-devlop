(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * Player represents the player's racer entity, bounds, and pure Canvas rendering.
   * Track switching and full steering controls will be added in a subsequent step.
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
      this._animClock = 0;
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
      this.y = this.track.height - this.height - 44;
    }

    /**
     * Updates subtle engine animation timing (no track switching yet).
     * @param {number} dt Delta time in seconds
     */
    update(dt) {
      this._animClock += dt;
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
     * Renders the stylized arcade racer onto the Canvas.
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      const cx = this.x + this.width * 0.5;
      const pulse = 0.5 + 0.5 * Math.sin(this._animClock * 18);

      ctx.save();

      // Headlight road cones
      const beamGrad = ctx.createLinearGradient(0, this.y - 46, 0, this.y + 4);
      beamGrad.addColorStop(0, 'rgba(224, 242, 254, 0)');
      beamGrad.addColorStop(1, 'rgba(224, 242, 254, 0.2)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(this.x + 5, this.y + 2);
      ctx.lineTo(this.x - 10, this.y - 46);
      ctx.lineTo(this.x + this.width + 10, this.y - 46);
      ctx.lineTo(this.x + this.width - 5, this.y + 2);
      ctx.closePath();
      ctx.fill();

      // Thruster exhaust glow
      const flameLen = 10 + pulse * 8;
      ctx.fillStyle = 'rgba(0, 229, 255, 0.85)';
      ctx.fillRect(this.x + 10, this.y + this.height - 2, 6, flameLen);
      ctx.fillRect(this.x + this.width - 16, this.y + this.height - 2, 6, flameLen);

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

      // Headlight strips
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
