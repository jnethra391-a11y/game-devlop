(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * Track manages the 2D split-track road geometry, lane coordinates,
   * vertical scroll animation, and arcade road surface rendering.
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
      this.splitGap = 72;
      this.branchWidth = 220;
      this.dashLength = 36;
      this.dashGap = 28;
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
     * Advances the scrolling road markings.
     * @param {number} dt Delta time in seconds
     * @param {number} speed Scroll speed in pixels/second
     */
    update(dt, speed) {
      const period = this.dashLength + this.dashGap;
      this.scrollOffset = (this.scrollOffset + speed * dt) % period;
    }

    /**
     * Renders the split-track asphalt, curbs, center divider, and lane markings.
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      const geo = this.getGeometry();
      const { leftBranch, rightBranch } = geo;

      // Subtle arcade grid backdrop outside the track
      this._renderBackdropGrid(ctx);

      // Render both split branches
      this._renderBranch(ctx, leftBranch, this.level.accentColor);
      this._renderBranch(ctx, rightBranch, this.level.warningColor);

      // Center median strip emphasizing the split-track identity
      const medianX = leftBranch.x + leftBranch.width;
      ctx.fillStyle = '#0a101d';
      ctx.fillRect(medianX, 0, geo.splitGap, this.height);

      // Median neon chevron markers
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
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
      ctx.fillStyle = '#090e1a';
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
      for (let y = (this.scrollOffset % cell) - cell; y <= this.height; y += cell) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.width, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    _renderBranch(ctx, branch, edgeColor) {
      // Road shoulder & asphalt
      ctx.fillStyle = this.level.asphaltColor;
      ctx.fillRect(branch.x, 0, branch.width, this.height);

      // Outer neon curb rails
      ctx.fillStyle = edgeColor;
      ctx.fillRect(branch.x, 0, 5, this.height);
      ctx.fillRect(branch.x + branch.width - 5, 0, 5, this.height);

      // Dashed center lane line
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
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
