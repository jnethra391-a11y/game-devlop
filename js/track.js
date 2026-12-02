(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * Track manages the central 2D racing road geometry, lane dividers,
   * valid road boundaries, scrolling speed cues, and pure Canvas rendering.
   */
  class Track {
    /**
     * @param {number} width Logical canvas width
     * @param {number} height Logical canvas height
     */
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.scrollOffset = 0;
      this.pylonOffset = 0;
      this.roadWidth = 460;
      this.curbWidth = 8;
      this.laneCount = 4;
      this.dashLength = 38;
      this.dashGap = 28;
      this.pylonSpacing = 120;
      this.level = SplitTrack.LevelRegistry.getByIndex(0);
    }

    /**
     * Applies a level configuration to the track.
     * @param {object} levelConfig
     */
    setLevel(levelConfig) {
      if (levelConfig) {
        this.level = levelConfig;
      }
    }

    /**
     * Returns road layout geometry centered horizontally on the canvas.
     */
    getGeometry() {
      const centerX = this.width * 0.5;
      const roadX = centerX - this.roadWidth * 0.5;
      const laneWidth = this.roadWidth / this.laneCount;
      const laneCenters = [];

      for (let i = 0; i < this.laneCount; i += 1) {
        laneCenters.push(roadX + laneWidth * (i + 0.5));
      }

      return {
        centerX,
        roadX,
        roadWidth: this.roadWidth,
        curbWidth: this.curbWidth,
        laneWidth,
        laneCenters,
      };
    }

    /**
     * Returns valid drivable horizontal bounds inside the road curbs.
     * @param {number} [padding=8] Extra inner clearance from the curb edge
     */
    getRoadBounds(padding = 8) {
      const geo = this.getGeometry();
      const inset = geo.curbWidth + padding;
      return {
        minX: geo.roadX + inset,
        maxX: geo.roadX + geo.roadWidth - inset,
        centerX: geo.centerX,
        width: geo.roadWidth - inset * 2,
      };
    }

    /**
     * Advances the scrolling road markings and roadside markers.
     * @param {number} dt Delta time in seconds
     * @param {number} speed Scroll speed in pixels/second
     */
    update(dt, speed) {
      const dashPeriod = this.dashLength + this.dashGap;
      this.scrollOffset = (this.scrollOffset + speed * dt) % dashPeriod;
      this.pylonOffset = (this.pylonOffset + speed * dt) % this.pylonSpacing;
    }

    /**
     * Renders the central racing environment onto the Canvas.
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      const geo = this.getGeometry();

      this._renderBackdropGrid(ctx);
      this._renderShoulders(ctx, geo);
      this._renderRoadSurface(ctx, geo);
      this._renderLaneMarkings(ctx, geo);
    }

    _renderBackdropGrid(ctx) {
      ctx.save();

      const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
      bgGrad.addColorStop(0, '#070b15');
      bgGrad.addColorStop(0.5, '#0b1222');
      bgGrad.addColorStop(1, '#080d19');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.strokeStyle = 'rgba(0, 229, 255, 0.045)';
      ctx.lineWidth = 1;
      const cell = 48;
      for (let x = 0; x <= this.width; x += cell) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.height);
        ctx.stroke();
      }
      for (let y = (this.pylonOffset % cell) - cell; y <= this.height; y += cell) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.width, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    _renderShoulders(ctx, geo) {
      ctx.save();
      const shoulderW = 30;
      const leftShoulderX = geo.roadX - shoulderW;
      const rightShoulderX = geo.roadX + geo.roadWidth;

      ctx.fillStyle = this.level.shoulderColor;
      ctx.fillRect(leftShoulderX, 0, shoulderW, this.height);
      ctx.fillRect(rightShoulderX, 0, shoulderW, this.height);

      // Scrolling roadside light pylons for smooth speed perception
      for (
        let y = -this.pylonSpacing + this.pylonOffset;
        y < this.height + this.pylonSpacing;
        y += this.pylonSpacing
      ) {
        ctx.fillStyle = 'rgba(0, 229, 255, 0.72)';
        ctx.fillRect(leftShoulderX + 8, y, 12, 5);

        ctx.fillStyle = 'rgba(255, 77, 109, 0.72)';
        ctx.fillRect(rightShoulderX + 10, y, 12, 5);
      }
      ctx.restore();
    }

    _renderRoadSurface(ctx, geo) {
      // Main asphalt surface
      ctx.fillStyle = this.level.asphaltColor;
      ctx.fillRect(geo.roadX, 0, geo.roadWidth, this.height);

      // Subtle road shading for depth
      const laneGrad = ctx.createLinearGradient(
        geo.roadX,
        0,
        geo.roadX + geo.roadWidth,
        0
      );
      laneGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
      laneGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.025)');
      laneGrad.addColorStop(1, 'rgba(0, 0, 0, 0.24)');
      ctx.fillStyle = laneGrad;
      ctx.fillRect(geo.roadX, 0, geo.roadWidth, this.height);

      // Left & Right neon curb rails
      ctx.fillStyle = this.level.accentColor;
      ctx.fillRect(geo.roadX, 0, geo.curbWidth, this.height);

      ctx.fillStyle = this.level.warningColor;
      ctx.fillRect(
        geo.roadX + geo.roadWidth - geo.curbWidth,
        0,
        geo.curbWidth,
        this.height
      );
    }

    _renderLaneMarkings(ctx, geo) {
      ctx.save();

      // Central split-zone guide line (visual anticipation without active switching)
      ctx.strokeStyle = 'rgba(255, 183, 3, 0.45)';
      ctx.lineWidth = 3;
      ctx.setLineDash([this.dashLength, this.dashGap]);
      ctx.lineDashOffset = -this.scrollOffset;

      ctx.beginPath();
      ctx.moveTo(geo.centerX - 3, -this.dashLength);
      ctx.lineTo(geo.centerX - 3, this.height + this.dashLength);
      ctx.moveTo(geo.centerX + 3, -this.dashLength);
      ctx.lineTo(geo.centerX + 3, this.height + this.dashLength);
      ctx.stroke();

      // Secondary inner lane dividers
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.28)';
      ctx.lineWidth = 2;
      for (let i = 1; i < this.laneCount; i += 1) {
        if (i === this.laneCount / 2) {
          continue;
        }
        const x = geo.roadX + geo.laneWidth * i;
        ctx.beginPath();
        ctx.moveTo(x, -this.dashLength);
        ctx.lineTo(x, this.height + this.dashLength);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  SplitTrack.Track = Track;
})(window);
