(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * Track manages the 2D central racing environment geometry, lane coordinates,
   * scrolling speed cues, and pure Canvas rendering.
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
      this.splitGap = 76;
      this.branchWidth = 224;
      this.dashLength = 36;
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
     * Returns the left and right split-track geometry bounds.
     */
    getGeometry() {
      const centerX = this.width * 0.5;
      const halfGap = this.splitGap * 0.5;
      const leftX = centerX - halfGap - this.branchWidth;
      const rightX = centerX + halfGap;

      return {
        centerX,
        splitGap: this.splitGap,
        branchWidth: this.branchWidth,
        leftBranch: {
          x: leftX,
          width: this.branchWidth,
          laneCenters: [
            leftX + this.branchWidth * 0.25,
            leftX + this.branchWidth * 0.75,
          ],
        },
        rightBranch: {
          x: rightX,
          width: this.branchWidth,
          laneCenters: [
            rightX + this.branchWidth * 0.25,
            rightX + this.branchWidth * 0.75,
          ],
        },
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
     * Renders the central split-track racing environment onto the Canvas.
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      const geo = this.getGeometry();
      const { leftBranch, rightBranch } = geo;

      this._renderBackdropGrid(ctx);
      this._renderOuterShoulders(ctx, leftBranch, rightBranch);

      // Render both highway branches
      this._renderBranch(ctx, leftBranch, this.level.accentColor);
      this._renderBranch(ctx, rightBranch, this.level.warningColor);

      // Center median strip emphasizing the split-track structure
      const medianX = leftBranch.x + leftBranch.width;
      ctx.fillStyle = '#090f1c';
      ctx.fillRect(medianX, 0, geo.splitGap, this.height);

      // Subtle median border glow
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(medianX + 2, 0, 2, this.height);
      ctx.fillRect(medianX + geo.splitGap - 4, 0, 2, this.height);

      // Median neon chevron markers
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 2;
      const step = this.dashLength + this.dashGap;
      for (let y = -step + this.scrollOffset; y < this.height + step; y += step) {
        ctx.beginPath();
        ctx.moveTo(geo.centerX - 10, y + 12);
        ctx.lineTo(geo.centerX, y);
        ctx.lineTo(geo.centerX + 10, y + 12);
        ctx.stroke();
      }
      ctx.restore();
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

    _renderOuterShoulders(ctx, leftBranch, rightBranch) {
      ctx.save();
      const shoulderW = 24;
      const leftShoulderX = leftBranch.x - shoulderW;
      const rightShoulderX = rightBranch.x + rightBranch.width;

      ctx.fillStyle = this.level.shoulderColor;
      ctx.fillRect(leftShoulderX, 0, shoulderW, this.height);
      ctx.fillRect(rightShoulderX, 0, shoulderW, this.height);

      // Scrolling roadside light pylons for smooth speed perception
      for (
        let y = -this.pylonSpacing + this.pylonOffset;
        y < this.height + this.pylonSpacing;
        y += this.pylonSpacing
      ) {
        ctx.fillStyle = 'rgba(0, 229, 255, 0.65)';
        ctx.fillRect(leftShoulderX + 6, y, 10, 4);

        ctx.fillStyle = 'rgba(255, 77, 109, 0.65)';
        ctx.fillRect(rightShoulderX + 8, y, 10, 4);
      }
      ctx.restore();
    }

    _renderBranch(ctx, branch, edgeColor) {
      // Road asphalt surface
      ctx.fillStyle = this.level.asphaltColor;
      ctx.fillRect(branch.x, 0, branch.width, this.height);

      // Subtle inner track vignette for visual depth
      const laneGrad = ctx.createLinearGradient(branch.x, 0, branch.x + branch.width, 0);
      laneGrad.addColorStop(0, 'rgba(0, 0, 0, 0.22)');
      laneGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
      laneGrad.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
      ctx.fillStyle = laneGrad;
      ctx.fillRect(branch.x, 0, branch.width, this.height);

      // Outer neon curb rails
      ctx.fillStyle = edgeColor;
      ctx.fillRect(branch.x, 0, 5, this.height);
      ctx.fillRect(branch.x + branch.width - 5, 0, 5, this.height);

      // Dashed center lane line
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.36)';
      ctx.lineWidth = 3;
      ctx.setLineDash([this.dashLength, this.dashGap]);
      ctx.lineDashOffset = -this.scrollOffset;

      const laneDividerX = branch.x + branch.width * 0.5;
      ctx.beginPath();
      ctx.moveTo(laneDividerX, -this.dashLength);
      ctx.lineTo(laneDividerX, this.height + this.dashLength);
      ctx.stroke();
      ctx.restore();
    }
  }

  SplitTrack.Track = Track;
})(window);
