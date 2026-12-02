(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * Player encapsulates the top-down 2D racing car: smooth steering physics,
   * split-track curve alignment, road-boundary clamping, acceleration feel,
   * engine animation, and reusable update(dt) / draw(ctx) methods.
   */
  class Player {
    constructor(track) {
      this.track = track;
      this.width = 44;
      this.height = 78;
      this.x = 0;
      this.y = 0;
      this.baseY = 0;

      // Active branch alignment ('main' when unified, 'left' or 'right' when split)
      this.activeBranch = 'main';
      this._prevLeftCenterX = null;
      this._prevRightCenterX = null;

      // Smooth steering & acceleration physics
      this.vx = 0;
      this.maxSteerSpeed = 430;
      this.steerAcceleration = 2400;
      this.steerDamping = 10.5;
      this.tiltAngle = 0;
      this.maxTiltAngle = 0.14;

      // Forward boost / acceleration visual state (0..1)
      this.accelerationLevel = 0;
      this._animClock = 0;

      this.input = {
        left: false,
        right: false,
        boost: false,
      };

      this.reset();
    }

    /**
     * Resets the player car to the lower-middle starting position.
     */
    reset() {
      this.baseY = this.track.height - this.height - 46;
      this.y = this.baseY;
      const carCenterY = this.y + this.height * 0.5;
      const bounds = this.track.getRoadBounds(carCenterY, 'left');

      this.activeBranch = bounds.isSplit ? 'left' : 'main';
      this.x = bounds.centerX - this.width * 0.5;
      this._prevLeftCenterX = bounds.slice.leftCenterX;
      this._prevRightCenterX = bounds.slice.rightCenterX;

      this.vx = 0;
      this.tiltAngle = 0;
      this.accelerationLevel = 0;
      this.clearInputs();
    }

    /**
     * Sets a directional or boost input flag safely.
     * @param {'left'|'right'|'boost'} action
     * @param {boolean} active
     */
    setInput(action, active) {
      if (Object.prototype.hasOwnProperty.call(this.input, action)) {
        this.input[action] = Boolean(active);
      }
    }

    /**
     * Releases all active input flags (e.g. on pause or window blur).
     */
    clearInputs() {
      this.input.left = false;
      this.input.right = false;
      this.input.boost = false;
    }

    /**
     * Reusable per-frame player update with split-branch alignment and clamping.
     * @param {number} dt Delta time in seconds
     * @param {{allowControl?: boolean, speedRatio?: number}} [options]
     */
    update(dt, options = {}) {
      this._animClock += dt;

      const allowControl = options.allowControl !== false;
      const steerDir = allowControl
        ? (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0)
        : 0;

      // Horizontal acceleration & smooth damping
      if (steerDir !== 0) {
        this.vx += steerDir * this.steerAcceleration * dt;
        this.vx = Math.max(
          -this.maxSteerSpeed,
          Math.min(this.maxSteerSpeed, this.vx)
        );
      } else {
        const decay = Math.exp(-this.steerDamping * dt);
        this.vx *= decay;
        if (Math.abs(this.vx) < 2) {
          this.vx = 0;
        }
      }

      const carCenterY = this.y + this.height * 0.5;
      const probeSlice = this.track.getSliceAtScreenY(carCenterY);

      if (probeSlice.halfGap <= 2) {
        this.activeBranch = 'main';
      } else if (this.activeBranch === 'main') {
        const carCenterX = this.x + this.width * 0.5;
        this.activeBranch =
          carCenterX < probeSlice.centerX ? 'left' : 'right';
      }

      // Apply continuous lateral road curve displacement so the car stays aligned
      if (this._prevLeftCenterX !== null && this._prevRightCenterX !== null) {
        if (this.activeBranch === 'left') {
          this.x += probeSlice.leftCenterX - this._prevLeftCenterX;
        } else if (this.activeBranch === 'right') {
          this.x += probeSlice.rightCenterX - this._prevRightCenterX;
        }
      }
      this._prevLeftCenterX = probeSlice.leftCenterX;
      this._prevRightCenterX = probeSlice.rightCenterX;

      this.x += this.vx * dt;

      // Clamp strictly within valid unified or branch road boundaries
      const bounds = this.track.getRoadBounds(
        carCenterY,
        this.activeBranch === 'main' ? null : this.activeBranch
      );
      const maxCarX = bounds.maxX - this.width;
      if (this.x < bounds.minX) {
        this.x = bounds.minX;
        if (this.vx < 0) {
          this.vx = 0;
        }
      } else if (this.x > maxCarX) {
        this.x = maxCarX;
        if (this.vx > 0) {
          this.vx = 0;
        }
      }

      // Smooth visual body bank combining steering velocity and curved road tangent
      const steerTilt = (this.vx / this.maxSteerSpeed) * this.maxTiltAngle;
      const roadTilt = bounds.slopeAngle * 0.85;
      const targetTilt = steerTilt + roadTilt;
      const tiltLerp = Math.min(1, dt * 14);
      this.tiltAngle += (targetTilt - this.tiltAngle) * tiltLerp;

      // Smooth longitudinal acceleration / boost surge
      const targetAccel =
        allowControl && this.input.boost
          ? 1
          : Math.max(0, Math.min(1, options.speedRatio ?? 0.35));
      const accelLerp = Math.min(1, dt * 6);
      this.accelerationLevel += (targetAccel - this.accelerationLevel) * accelLerp;

      const surgeOffset = this.accelerationLevel * 12;
      this.y = this.baseY - surgeOffset;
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
     * Reusable Canvas draw method rendering the top-down 2D racing car
     * with banking tilt, wheels, cockpit, lighting, and engine animation.
     * @param {CanvasRenderingContext2D} ctx
     */
    draw(ctx) {
      const w = this.width;
      const h = this.height;
      const halfW = w * 0.5;
      const halfH = h * 0.5;

      const engineVibY = Math.sin(this._animClock * 44) * 0.5;
      const flamePulse = 0.5 + 0.5 * Math.sin(this._animClock * 28);
      const cx = this.x + halfW;
      const cy = this.y + halfH + engineVibY;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.tiltAngle);

      // Headlight road cones
      const beamAlpha = 0.16 + this.accelerationLevel * 0.08;
      const beamGrad = ctx.createLinearGradient(0, -halfH - 58, 0, -halfH + 4);
      beamGrad.addColorStop(0, 'rgba(224, 242, 254, 0)');
      beamGrad.addColorStop(1, `rgba(224, 242, 254, ${beamAlpha})`);
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(-halfW + 6, -halfH + 3);
      ctx.lineTo(-halfW - 16, -halfH - 58);
      ctx.lineTo(halfW + 16, -halfH - 58);
      ctx.lineTo(halfW - 6, -halfH + 3);
      ctx.closePath();
      ctx.fill();

      // Ground contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      this._roundRect(ctx, -halfW + 2, -halfH + 5, w, h, 10);
      ctx.fill();

      // Four tires
      ctx.fillStyle = '#090d16';
      this._roundRect(ctx, -halfW - 3, -halfH + 10, 6, 16, 2);
      ctx.fill();
      this._roundRect(ctx, halfW - 3, -halfH + 10, 6, 16, 2);
      ctx.fill();
      this._roundRect(ctx, -halfW - 3, halfH - 25, 6, 18, 2);
      ctx.fill();
      this._roundRect(ctx, halfW - 3, halfH - 25, 6, 18, 2);
      ctx.fill();

      // Twin animated engine exhaust flames
      const baseFlame = 9 + this.accelerationLevel * 16;
      const flameLen = baseFlame + flamePulse * (6 + this.accelerationLevel * 6);
      const outerColor =
        this.accelerationLevel > 0.65
          ? 'rgba(255, 183, 3, 0.9)'
          : 'rgba(0, 229, 255, 0.85)';

      [-10, 4].forEach((offsetX) => {
        ctx.fillStyle = outerColor;
        ctx.beginPath();
        ctx.moveTo(offsetX, halfH - 2);
        ctx.lineTo(offsetX + 6, halfH - 2);
        ctx.lineTo(offsetX + 3, halfH + flameLen);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(offsetX + 1.5, halfH - 2);
        ctx.lineTo(offsetX + 4.5, halfH - 2);
        ctx.lineTo(offsetX + 3, halfH + flameLen * 0.55);
        ctx.closePath();
        ctx.fill();
      });

      // Neon chassis underglow
      ctx.shadowColor = 'rgba(0, 229, 255, 0.6)';
      ctx.shadowBlur = 14 + this.accelerationLevel * 10;

      // Sculpted metallic body shell
      const bodyGrad = ctx.createLinearGradient(-halfW, -halfH, halfW, halfH);
      bodyGrad.addColorStop(0, '#22d3ee');
      bodyGrad.addColorStop(0.55, '#00b4d8');
      bodyGrad.addColorStop(1, '#0284c7');
      ctx.fillStyle = bodyGrad;

      ctx.beginPath();
      ctx.moveTo(-halfW + 9, -halfH);
      ctx.lineTo(halfW - 9, -halfH);
      ctx.quadraticCurveTo(halfW, -halfH + 4, halfW, -halfH + 16);
      ctx.lineTo(halfW, halfH - 10);
      ctx.quadraticCurveTo(halfW, halfH, halfW - 7, halfH);
      ctx.lineTo(-halfW + 7, halfH);
      ctx.quadraticCurveTo(-halfW, halfH, -halfW, halfH - 10);
      ctx.lineTo(-halfW, -halfH + 16);
      ctx.quadraticCurveTo(-halfW, -halfH + 4, -halfW + 9, -halfH);
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;

      // Front carbon splitter lip
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-halfW + 7, -halfH, w - 14, 4);

      // Center racing stripe
      ctx.fillStyle = '#082f49';
      ctx.fillRect(-5, -halfH + 4, 10, h - 10);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-1.2, -halfH + 4, 2.4, h - 12);

      // Side aero vents
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.fillRect(-halfW + 3, -4, 4, 18);
      ctx.fillRect(halfW - 7, -4, 4, 18);

      // Tinted cockpit canopy + specular highlight
      ctx.fillStyle = '#0b1324';
      this._roundRect(ctx, -halfW + 8, -16, w - 16, 30, 7);
      ctx.fill();

      ctx.fillStyle = 'rgba(186, 230, 253, 0.25)';
      ctx.beginPath();
      ctx.moveTo(-halfW + 11, -13);
      ctx.lineTo(0, -13);
      ctx.lineTo(-4, -3);
      ctx.lineTo(-halfW + 10, -3);
      ctx.closePath();
      ctx.fill();

      // Rear wing / spoiler
      ctx.fillStyle = '#0f172a';
      this._roundRect(ctx, -halfW + 2, halfH - 12, w - 4, 7, 2);
      ctx.fill();
      ctx.fillStyle = '#00e5ff';
      ctx.fillRect(-halfW + 2, halfH - 12, 3, 7);
      ctx.fillRect(halfW - 5, halfH - 12, 3, 7);

      // Headlights
      ctx.fillStyle = '#f0f9ff';
      ctx.fillRect(-halfW + 7, -halfH + 4, 8, 4);
      ctx.fillRect(halfW - 15, -halfH + 4, 8, 4);

      // Tail lights
      ctx.fillStyle = '#ff4d6d';
      ctx.fillRect(-halfW + 7, halfH - 5, 9, 3);
      ctx.fillRect(halfW - 16, halfH - 5, 9, 3);

      ctx.restore();
    }

    /**
     * Backwards-compatible alias for draw(ctx).
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      this.draw(ctx);
    }

    _roundRect(ctx, x, y, width, height, radius) {
      const r = Math.min(radius, width * 0.5, height * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + width - r, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
      ctx.lineTo(x + width, y + height - radius);
      ctx.quadraticCurveTo(
        x + width,
        y + height,
        x + width - r,
        y + height
      );
      ctx.lineTo(x + r, y + height);
      ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  SplitTrack.Player = Player;
})(window);
