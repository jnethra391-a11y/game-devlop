(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * Player encapsulates the top-down 2D racing car, steering physics,
   * left/right track selection, decision-point route locking, curve following,
   * and reusable update(dt) / draw(ctx) methods.
   */
  class Player {
    constructor(track) {
      this.track = track;
      this.width = 44;
      this.height = 78;
      this.x = 0;
      this.y = 0;
      this.baseY = 0;

      // Track branch & route selection state
      this.activeBranch = 'main'; // 'main' | 'left' | 'right'
      this.selectedRoute = 'left'; // 'left' | 'right'
      this.routeLocked = false;
      this.blockedSwitchTimer = 0;
      this._routeGlideActive = false;

      this._prevLeftCenterX = null;
      this._prevRightCenterX = null;

      // Smooth steering & acceleration physics
      this.vx = 0;
      this.maxSteerSpeed = 430;
      this.steerAcceleration = 2500;
      this.steerDamping = 10.5;
      this.tiltAngle = 0;
      this.maxTiltAngle = 0.14;

      // Forward boost / acceleration visual state (0..1)
      this.accelerationLevel = 0;
      this._animClock = 0;
      this._cachedBodyGrad = null;
      this._cachedBodyGradCtx = null;
      this._hitboxCache = {
        type: 'rect',
        x: 0,
        y: 0,
        width: this.width - 8,
        height: this.height - 10,
      };

      // Health, damage & temporary invulnerability system
      this.maxHealth = 3;
      this.health = this.maxHealth;
      this.invulnerabilityDuration = 1.4;
      this.invulnerableTimer = 0;
      this.damageFlashTimer = 0;
      this.shieldPulseTimer = 0;
      this._pendingBoundaryImpact = null;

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
      const splitCtx = this.track.getSplitContext(carCenterY);

      this.selectedRoute = 'left';
      this.routeLocked = splitCtx.isSplit;
      this.activeBranch = splitCtx.isSplit ? this.selectedRoute : 'main';
      this.blockedSwitchTimer = 0;
      this._routeGlideActive = false;

      const bounds = this.track.getRoadBounds(
        carCenterY,
        this.activeBranch === 'main' ? null : this.activeBranch
      );
      this.x = bounds.centerX - this.width * 0.5;
      this._prevLeftCenterX = splitCtx.slice.leftCenterX;
      this._prevRightCenterX = splitCtx.slice.rightCenterX;

      this.vx = 0;
      this.tiltAngle = 0;
      this.accelerationLevel = 0;
      this.health = this.maxHealth;
      this.invulnerableTimer = 0;
      this.damageFlashTimer = 0;
      this.shieldPulseTimer = 0;
      this._pendingBoundaryImpact = null;
      this.clearInputs();
    }

    /**
     * Configures maximum shield/health limit for the active level and resets health.
     * @param {number} maxHealth
     */
    setMaxHealth(maxHealth) {
      this.maxHealth = Math.max(1, Math.round(Number(maxHealth) || 3));
      this.health = this.maxHealth;
    }

    /**
     * Configures temporary post-collision invincibility duration in seconds.
     * @param {number} seconds
     */
    setInvulnerabilityDuration(seconds) {
      this.invulnerabilityDuration = Math.max(0.4, Number(seconds) || 1.4);
    }

    /**
     * Returns whether temporary post-damage invulnerability is active.
     * @returns {boolean}
     */
    isInvulnerable() {
      return this.invulnerableTimer > 0;
    }

    /**
     * Applies damage unless currently invulnerable or already defeated.
     * @param {number} [amount=1]
     * @returns {{damaged: boolean, health: number, defeated: boolean}}
     */
    applyDamage(amount = 1) {
      if (this.isInvulnerable() || this.health <= 0 || amount <= 0) {
        return {
          damaged: false,
          health: this.health,
          defeated: this.health <= 0,
        };
      }

      this.health = Math.max(0, this.health - amount);
      this.invulnerableTimer = this.invulnerabilityDuration;
      this.damageFlashTimer = 0.35;

      return {
        damaged: true,
        health: this.health,
        defeated: this.health <= 0,
      };
    }

    /**
     * Restores player health up to maxHealth and triggers a pickup pulse.
     * @param {number} [amount=1]
     * @returns {number} Actual health restored
     */
    heal(amount = 1) {
      if (amount <= 0 || this.health <= 0) {
        return 0;
      }
      const prev = this.health;
      this.health = Math.min(this.maxHealth, this.health + amount);
      this.shieldPulseTimer = 0.45;
      return this.health - prev;
    }

    /**
     * Returns and clears any curb impact flagged during the latest update step.
     * @returns {{hit: boolean, side: 'left'|'right'}|null}
     */
    consumeBoundaryImpact() {
      const impact = this._pendingBoundaryImpact;
      this._pendingBoundaryImpact = null;
      return impact;
    }

    /**
     * Requests a left or right track selection before the decision point passes.
     * Prevents invalid route switching once locked or when arguments are invalid.
     * @param {'left'|'right'} route
     * @returns {boolean} Whether the route selection succeeded
     */
    selectRoute(route) {
      if (route !== 'left' && route !== 'right') {
        return false;
      }

      const carCenterY = this.y + this.height * 0.5;
      const splitCtx = this.track.getSplitContext(carCenterY);
      const forgivingGap =
        (this.track.level &&
          this.track.level.trackConfig &&
          this.track.level.trackConfig.forgivingHalfGap) ||
        2;

      if (this.routeLocked || splitCtx.slice.halfGap >= forgivingGap) {
        this.blockedSwitchTimer = 0.35;
        return false;
      }

      this.selectedRoute = route;
      if (splitCtx.isSplit) {
        this.activeBranch = route;
      }
      this._routeGlideActive = true;
      return true;
    }

    /**
     * Returns current branch detection and route locking status.
     */
    getRouteStatus() {
      const carCenterY = this.y + this.height * 0.5;
      const splitCtx = this.track.getSplitContext(carCenterY);
      return {
        currentBranch: this.activeBranch,
        selectedRoute: this.selectedRoute,
        routeLocked: this.routeLocked,
        isSplit: splitCtx.isSplit,
        isDecisionWindow: splitCtx.isDecisionWindow,
        sequenceIndex: splitCtx.sequenceIndex,
        sequenceCount: splitCtx.sequenceCount,
        sequenceLabel: splitCtx.sequenceLabel,
        distanceToSplit: splitCtx.distanceToSplit,
        distanceToMerge: splitCtx.distanceToMerge,
        dangerBranch: splitCtx.dangerBranch || null,
        activeDangerBranch: splitCtx.activeDangerBranch || null,
        routeMode: splitCtx.routeMode || null,
        activeRouteMode: splitCtx.activeRouteMode || null,
      };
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
     * Reusable per-frame player update with route selection, decision-point
     * locking, smooth branch transitions, and road-boundary clamping.
     * @param {number} dt Delta time in seconds
     * @param {{allowControl?: boolean, speedRatio?: number}} [options]
     */
    update(dt, options = {}) {
      this._animClock += dt;
      if (this.blockedSwitchTimer > 0) {
        this.blockedSwitchTimer = Math.max(0, this.blockedSwitchTimer - dt);
      }
      if (this.invulnerableTimer > 0) {
        this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
      }
      if (this.damageFlashTimer > 0) {
        this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
      }
      if (this.shieldPulseTimer > 0) {
        this.shieldPulseTimer = Math.max(0, this.shieldPulseTimer - dt);
      }
      this._pendingBoundaryImpact = null;

      const allowControl = options.allowControl !== false;
      const carCenterY = this.y + this.height * 0.5;
      const splitCtx = this.track.getSplitContext(carCenterY);
      const probeSlice = splitCtx.slice;
      const forgivingGap =
        (this.track.level &&
          this.track.level.trackConfig &&
          this.track.level.trackConfig.forgivingHalfGap) ||
        2;

      // Detect and lock/unlock branch as decision point and merge pass
      if (splitCtx.isSplit && probeSlice.halfGap >= forgivingGap) {
        if (!this.routeLocked) {
          this.routeLocked = true;
          this.activeBranch = this.selectedRoute;
          this._routeGlideActive = false;
        }
      } else if (splitCtx.isSplit) {
        this.activeBranch = this.selectedRoute;
      } else {
        if (this.routeLocked) {
          this.routeLocked = false;
        }
        this.activeBranch = 'main';
      }

      const steerDir = allowControl
        ? (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0)
        : 0;

      if (allowControl && steerDir !== 0) {
        this._routeGlideActive = false;
        if (!this.routeLocked) {
          this.selectedRoute = steerDir < 0 ? 'left' : 'right';
        }
      }

      // Scale lateral responsiveness seamlessly for high-speed levels
      const steerScale = Math.max(1, Number(options.steerScale) || 1);
      const effectiveMaxSteer = this.maxSteerSpeed * steerScale;
      const effectiveAccel = this.steerAcceleration * steerScale;
      const effectiveDamping = this.steerDamping * Math.sqrt(steerScale);

      // Compute horizontal velocity from manual steering, route glide, or pre-split guide
      if (steerDir !== 0) {
        this.vx += steerDir * effectiveAccel * dt;
        this.vx = Math.max(
          -effectiveMaxSteer,
          Math.min(effectiveMaxSteer, this.vx)
        );
      } else if (allowControl && !this.routeLocked && this._routeGlideActive) {
        const targetCenter =
          this.selectedRoute === 'left'
            ? probeSlice.leftCenterX
            : probeSlice.rightCenterX;
        const targetX = targetCenter - this.width * 0.5;
        const dx = targetX - this.x;

        if (Math.abs(dx) <= 4) {
          this.x = targetX;
          this.vx = 0;
          this._routeGlideActive = false;
        } else {
          const desiredVx = Math.max(
            -effectiveMaxSteer,
            Math.min(effectiveMaxSteer, dx * 7.5 * steerScale)
          );
          this.vx += (desiredVx - this.vx) * Math.min(1, dt * 16 * steerScale);
        }
      } else {
        const decay = Math.exp(-effectiveDamping * dt);
        this.vx *= decay;
        if (Math.abs(this.vx) < 2) {
          this.vx = 0;
        }
      }

      // Apply continuous lateral road curve displacement so the car follows its branch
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

      // Pre-split smooth wedge alignment: guarantees the car cannot get stuck between branches
      if (!splitCtx.isSplit && splitCtx.distanceToSplit <= 140) {
        const safeInset = this.track.curbWidth + 9;
        const wedgeWindow = 110;
        const wedgeT =
          splitCtx.distanceToSplit <= wedgeWindow
            ? 1 - Math.max(0, splitCtx.distanceToSplit / wedgeWindow)
            : 0;

        if (this.selectedRoute === 'left') {
          const openMaxX = probeSlice.rightOuterX - safeInset - this.width;
          const forkMaxX = probeSlice.centerX - safeInset - this.width;
          const dynamicMaxX = openMaxX + (forkMaxX - openMaxX) * wedgeT;
          if (this.x > forkMaxX) {
            this.x += (forkMaxX - this.x) * Math.min(1, dt * 8 * steerScale);
          }
          if (this.x > dynamicMaxX) {
            this.x = dynamicMaxX;
            if (this.vx > 0) {
              this.vx = 0;
            }
          }
        } else {
          const openMinX = probeSlice.leftOuterX + safeInset;
          const forkMinX = probeSlice.centerX + safeInset;
          const dynamicMinX = openMinX + (forkMinX - openMinX) * wedgeT;
          if (this.x < forkMinX) {
            this.x += (forkMinX - this.x) * Math.min(1, dt * 8 * steerScale);
          }
          if (this.x < dynamicMinX) {
            this.x = dynamicMinX;
            if (this.vx < 0) {
              this.vx = 0;
            }
          }
        }
      }

      // Clamp strictly within valid unified or locked branch boundaries
      const bounds = this.track.getRoadBounds(
        carCenterY,
        this.activeBranch === 'main' ? null : this.activeBranch
      );
      const maxCarX = bounds.maxX - this.width;
      if (this.x < bounds.minX) {
        if (allowControl && steerDir < 0 && this.vx <= -180) {
          this._pendingBoundaryImpact = { hit: true, side: 'left' };
        }
        this.x = bounds.minX;
        if (this.vx < 0) {
          this.vx = 0;
        }
      } else if (this.x > maxCarX) {
        if (allowControl && steerDir > 0 && this.vx >= 180) {
          this._pendingBoundaryImpact = { hit: true, side: 'right' };
        }
        this.x = maxCarX;
        if (this.vx > 0) {
          this.vx = 0;
        }
      }

      // Sync selectedRoute with car side when steering freely across MAIN center
      if (!this.routeLocked && steerDir === 0 && !this._routeGlideActive) {
        const carCenterX = this.x + this.width * 0.5;
        if (carCenterX < probeSlice.centerX - 10) {
          this.selectedRoute = 'left';
        } else if (carCenterX > probeSlice.centerX + 10) {
          this.selectedRoute = 'right';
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
     * Returns an AABB bounding box for general layout checks.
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
     * Returns a slightly inset sprite hitbox for accurate, fair collisions.
     */
    getHitbox() {
      this._hitboxCache.x = this.x + 4;
      this._hitboxCache.y = this.y + 5;
      this._hitboxCache.width = this.width - 8;
      this._hitboxCache.height = this.height - 10;
      return this._hitboxCache;
    }

    /**
     * Reusable Canvas draw method rendering the top-down 2D racing car
     * with banking tilt, route indicator accent, wheels, and engine animation.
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
      const routeColor =
        this.selectedRoute === 'right' ? '#ff4d6d' : '#00e5ff';

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.tiltAngle);

      // Blink subtly during temporary post-damage invulnerability
      if (this.invulnerableTimer > 0 && Math.floor(this.invulnerableTimer * 16) % 2 === 0) {
        ctx.globalAlpha = 0.45;
      }

      // Protective shield ring during invulnerability or repair pulse
      if (this.invulnerableTimer > 0 || this.shieldPulseTimer > 0) {
        const shieldColor =
          this.shieldPulseTimer > 0
            ? 'rgba(34, 197, 94, 0.72)'
            : 'rgba(0, 229, 255, 0.6)';
        ctx.strokeStyle = shieldColor;
        ctx.lineWidth = 2.5;
        this._roundRect(ctx, -halfW - 7, -halfH - 7, w + 14, h + 14, 14);
        ctx.stroke();
      }

      // Brief warning halo if an invalid switch was blocked while locked
      if (this.blockedSwitchTimer > 0) {
        const alpha = Math.min(1, this.blockedSwitchTimer * 2.5);
        ctx.strokeStyle = `rgba(255, 183, 3, ${alpha})`;
        ctx.lineWidth = 3;
        this._roundRect(ctx, -halfW - 8, -halfH - 8, w + 16, h + 16, 14);
        ctx.stroke();
      }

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

      // Forward route indicator chevron just ahead of the nose
      ctx.strokeStyle = routeColor;
      ctx.lineWidth = this.routeLocked ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(-10, -halfH - 12);
      ctx.lineTo(0, -halfH - 21);
      ctx.lineTo(10, -halfH - 12);
      ctx.stroke();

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

      // Twin animated engine exhaust flames (loop without per-frame array/closure allocation)
      const baseFlame = 9 + this.accelerationLevel * 16;
      const flameLen = baseFlame + flamePulse * (6 + this.accelerationLevel * 6);
      const outerColor =
        this.accelerationLevel > 0.65
          ? 'rgba(255, 183, 3, 0.9)'
          : 'rgba(0, 229, 255, 0.85)';

      for (let fIdx = 0; fIdx < 2; fIdx += 1) {
        const offsetX = fIdx === 0 ? -10 : 4;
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
      }

      // Route-tinted neon chassis underglow
      ctx.shadowColor =
        this.selectedRoute === 'right'
          ? 'rgba(255, 77, 109, 0.65)'
          : 'rgba(0, 229, 255, 0.65)';
      ctx.shadowBlur = 14 + this.accelerationLevel * 10;

      // Sculpted metallic body shell (gradient cached per canvas context)
      if (!this._cachedBodyGrad || this._cachedBodyGradCtx !== ctx) {
        const bodyGrad = ctx.createLinearGradient(-halfW, -halfH, halfW, halfH);
        bodyGrad.addColorStop(0, '#22d3ee');
        bodyGrad.addColorStop(0.55, '#00b4d8');
        bodyGrad.addColorStop(1, '#0284c7');
        this._cachedBodyGrad = bodyGrad;
        this._cachedBodyGradCtx = ctx;
      }
      ctx.fillStyle = this._cachedBodyGrad;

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

      // Rear wing / spoiler with route-colored endplates
      ctx.fillStyle = '#0f172a';
      this._roundRect(ctx, -halfW + 2, halfH - 12, w - 4, 7, 2);
      ctx.fill();
      ctx.fillStyle = routeColor;
      ctx.fillRect(-halfW + 2, halfH - 12, 4, 7);
      ctx.fillRect(halfW - 6, halfH - 12, 4, 7);

      // Headlights
      ctx.fillStyle = '#f0f9ff';
      ctx.fillRect(-halfW + 7, -halfH + 4, 8, 4);
      ctx.fillRect(halfW - 15, -halfH + 4, 8, 4);

      // Tail lights
      ctx.fillStyle = '#ff4d6d';
      ctx.fillRect(-halfW + 7, halfH - 5, 9, 3);
      ctx.fillRect(halfW - 16, halfH - 5, 9, 3);

      // Brief red/coral impact flash overlay on damage
      if (this.damageFlashTimer > 0) {
        ctx.fillStyle = `rgba(255, 77, 109, ${Math.min(0.65, this.damageFlashTimer * 2)})`;
        this._roundRect(ctx, -halfW, -halfH, w, h, 10);
        ctx.fill();
      }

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
