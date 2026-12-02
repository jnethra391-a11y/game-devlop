(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * Repeatable segment blueprint for one full Split Track cycle.
   * Each cycle transitions seamlessly: MAIN -> SPLIT_OUT -> SPLIT -> MERGE_IN.
   */
  const TRACK_SEGMENTS = Object.freeze([
    { type: 'MAIN', length: 480 },
    { type: 'SPLIT_OUT', length: 520 },
    { type: 'SPLIT', length: 760 },
    { type: 'MERGE_IN', length: 520 },
  ]);

  const CYCLE_LENGTH = TRACK_SEGMENTS.reduce((sum, seg) => sum + seg.length, 0);

  /**
   * Track generates continuous, repeatable split-and-merge road geometry,
   * renders smooth curved left/right branches with boundaries and lane markings,
   * and exposes exact road bounds at any screen Y for player alignment.
   */
  class Track {
    /**
     * @param {number} width Logical canvas width
     * @param {number} height Logical canvas height
     */
    constructor(width, height) {
      this.width = width;
      this.height = height;

      this.distance = 0;
      this.branchWidth = 200;
      this.maxHalfGap = 96;
      this.curbWidth = 7;
      this.shoulderWidth = 26;
      this.dashLength = 36;
      this.dashGap = 28;
      this.pylonSpacing = 120;
      this.sliceStep = 8;

      this.segments = TRACK_SEGMENTS;
      this.cycleLength = CYCLE_LENGTH;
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
     * Resets scroll distance cleanly to the start of a MAIN segment.
     */
    reset() {
      this.distance = 0;
    }

    /**
     * Advances forward road scrolling continuously.
     * @param {number} dt Delta time in seconds
     * @param {number} speed Forward scroll speed in pixels/second
     */
    update(dt, speed) {
      this.distance += speed * dt;
    }

    /**
     * Maps a screen Y coordinate (0 = top, height = bottom) to continuous world distance.
     * @param {number} screenY
     * @returns {number}
     */
    screenYToWorldS(screenY) {
      return this.distance + (this.height - screenY);
    }

    /**
     * Computes exact road geometry and tangent slope at any continuous world distance s.
     * Uses C1-smooth cosine curves so segments join with zero gaps or kinks.
     * @param {number} worldS
     */
    getSliceAtWorldS(worldS) {
      const cycleS =
        ((worldS % this.cycleLength) + this.cycleLength) % this.cycleLength;

      let cursor = 0;
      let segmentType = 'MAIN';
      let localT = 0;

      for (let i = 0; i < this.segments.length; i += 1) {
        const seg = this.segments[i];
        if (cycleS < cursor + seg.length || i === this.segments.length - 1) {
          segmentType = seg.type;
          localT = Math.max(0, Math.min(1, (cycleS - cursor) / seg.length));
          break;
        }
        cursor += seg.length;
      }

      let splitFactor = 0;
      let dSplitDs = 0;

      if (segmentType === 'MAIN') {
        splitFactor = 0;
        dSplitDs = 0;
      } else if (segmentType === 'SPLIT_OUT') {
        splitFactor = 0.5 * (1 - Math.cos(Math.PI * localT));
        const segLen = this.segments[1].length;
        dSplitDs = (0.5 * Math.PI * Math.sin(Math.PI * localT)) / segLen;
      } else if (segmentType === 'SPLIT') {
        splitFactor = 1;
        dSplitDs = 0;
      } else if (segmentType === 'MERGE_IN') {
        splitFactor = 0.5 * (1 + Math.cos(Math.PI * localT));
        const segLen = this.segments[3].length;
        dSplitDs = (-0.5 * Math.PI * Math.sin(Math.PI * localT)) / segLen;
      }

      const centerX = this.width * 0.5;
      const halfGap = this.maxHalfGap * splitFactor;
      const branchW = this.branchWidth;

      const leftInnerX = centerX - halfGap;
      const leftOuterX = leftInnerX - branchW;
      const rightInnerX = centerX + halfGap;
      const rightOuterX = rightInnerX + branchW;

      // Tangent dx/dy (note dy = -ds, so outward split has negative dx/dy on left branch)
      const curveRate = this.maxHalfGap * dSplitDs;

      return {
        worldS,
        cycleS,
        segmentType,
        localT,
        splitFactor,
        halfGap,
        centerX,
        leftOuterX,
        leftInnerX,
        rightInnerX,
        rightOuterX,
        leftCenterX: (leftOuterX + leftInnerX) * 0.5,
        rightCenterX: (rightInnerX + rightOuterX) * 0.5,
        leftSlopeAngle: -Math.atan(curveRate),
        rightSlopeAngle: Math.atan(curveRate),
      };
    }

    /**
     * Convenience wrapper returning geometry at a given screen Y coordinate.
     * @param {number} screenY
     */
    getSliceAtScreenY(screenY) {
      return this.getSliceAtWorldS(this.screenYToWorldS(screenY));
    }

    /**
     * Returns unified or branch-specific drivable bounds at the requested screen Y.
     * Used by Player to stay visually aligned inside valid road boundaries.
     * @param {number} [screenY]
     * @param {'left'|'right'|null} [branch]
     * @param {number} [padding=8]
     */
    getRoadBounds(screenY = this.height - 85, branch = null, padding = 8) {
      const slice = this.getSliceAtScreenY(screenY);
      const inset = this.curbWidth + padding;
      const isSplit = slice.halfGap > 2;

      if (!isSplit) {
        return {
          isSplit: false,
          branch: 'main',
          minX: slice.leftOuterX + inset,
          maxX: slice.rightOuterX - inset,
          centerX: slice.centerX,
          slopeAngle: 0,
          slice,
        };
      }

      const activeBranch = branch === 'right' ? 'right' : 'left';
      if (activeBranch === 'right') {
        return {
          isSplit: true,
          branch: 'right',
          minX: slice.rightInnerX + inset,
          maxX: slice.rightOuterX - inset,
          centerX: slice.rightCenterX,
          slopeAngle: slice.rightSlopeAngle,
          slice,
        };
      }

      return {
        isSplit: true,
        branch: 'left',
        minX: slice.leftOuterX + inset,
        maxX: slice.leftInnerX - inset,
        centerX: slice.leftCenterX,
        slopeAngle: slice.leftSlopeAngle,
        slice,
      };
    }

    /**
     * Legacy-compatible geometry snapshot centered around the lower road section.
     */
    getGeometry() {
      const slice = this.getSliceAtScreenY(this.height - 85);
      return {
        centerX: slice.centerX,
        roadX: slice.leftOuterX,
        roadWidth: slice.rightOuterX - slice.leftOuterX,
        curbWidth: this.curbWidth,
        leftBranch: {
          x: slice.leftOuterX,
          width: this.branchWidth,
          laneCenters: [
            slice.leftOuterX + this.branchWidth * 0.25,
            slice.leftOuterX + this.branchWidth * 0.75,
          ],
        },
        rightBranch: {
          x: slice.rightInnerX,
          width: this.branchWidth,
          laneCenters: [
            slice.rightInnerX + this.branchWidth * 0.25,
            slice.rightInnerX + this.branchWidth * 0.75,
          ],
        },
      };
    }

    /**
     * Renders the complete split-and-merge racing environment onto the Canvas.
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      const slices = this._sampleScreenSlices();

      this._renderBackdropGrid(ctx);
      this._renderOuterShoulders(ctx, slices);
      this._renderAsphaltRibbons(ctx, slices);
      this._renderMedianDetails(ctx, slices);
      this._renderLaneMarkings(ctx, slices);
      this._renderCurbBoundaries(ctx, slices);
      this._renderRoadsidePylons(ctx);
    }

    _sampleScreenSlices() {
      const slices = [];
      const pad = 16;
      for (let y = -pad; y <= this.height + pad; y += this.sliceStep) {
        const s = this.getSliceAtScreenY(y);
        s.y = y;
        slices.push(s);
      }
      return slices;
    }

    _renderBackdropGrid(ctx) {
      ctx.save();

      const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
      bgGrad.addColorStop(0, '#060a14');
      bgGrad.addColorStop(0.5, '#0b1222');
      bgGrad.addColorStop(1, '#070c18');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.strokeStyle = 'rgba(0, 229, 255, 0.045)';
      ctx.lineWidth = 1;
      const cell = 48;
      const offsetY = this.distance % cell;

      for (let x = 0; x <= this.width; x += cell) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.height);
        ctx.stroke();
      }

      for (let y = offsetY - cell; y <= this.height + cell; y += cell) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.width, y);
        ctx.stroke();
      }

      ctx.restore();
    }

    _renderOuterShoulders(ctx, slices) {
      ctx.save();
      ctx.fillStyle = this.level.shoulderColor;

      // Left outer shoulder
      ctx.beginPath();
      ctx.moveTo(slices[0].leftOuterX - this.shoulderWidth, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        ctx.lineTo(slices[i].leftOuterX - this.shoulderWidth, slices[i].y);
      }
      for (let i = slices.length - 1; i >= 0; i -= 1) {
        ctx.lineTo(slices[i].leftOuterX, slices[i].y);
      }
      ctx.closePath();
      ctx.fill();

      // Right outer shoulder
      ctx.beginPath();
      ctx.moveTo(slices[0].rightOuterX, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        ctx.lineTo(slices[i].rightOuterX, slices[i].y);
      }
      for (let i = slices.length - 1; i >= 0; i -= 1) {
        ctx.lineTo(slices[i].rightOuterX + this.shoulderWidth, slices[i].y);
      }
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    _renderAsphaltRibbons(ctx, slices) {
      ctx.save();
      ctx.fillStyle = this.level.asphaltColor;

      // Left branch ribbon (overlaps center by 0.5px when joined to guarantee zero seam)
      ctx.beginPath();
      ctx.moveTo(slices[0].leftOuterX, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        ctx.lineTo(slices[i].leftOuterX, slices[i].y);
      }
      for (let i = slices.length - 1; i >= 0; i -= 1) {
        const overlap = slices[i].halfGap < 1 ? 0.6 : 0;
        ctx.lineTo(slices[i].leftInnerX + overlap, slices[i].y);
      }
      ctx.closePath();
      ctx.fill();

      // Right branch ribbon
      ctx.beginPath();
      ctx.moveTo(slices[0].rightInnerX, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        const overlap = slices[i].halfGap < 1 ? -0.6 : 0;
        ctx.lineTo(slices[i].rightInnerX + overlap, slices[i].y);
      }
      for (let i = slices.length - 1; i >= 0; i -= 1) {
        ctx.lineTo(slices[i].rightOuterX, slices[i].y);
      }
      ctx.closePath();
      ctx.fill();

      // Subtle inner-branch highlight strip along each branch centerline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
      ctx.lineWidth = this.branchWidth * 0.45;
      ctx.beginPath();
      ctx.moveTo(slices[0].leftCenterX, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        ctx.lineTo(slices[i].leftCenterX, slices[i].y);
      }
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(slices[0].rightCenterX, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        ctx.lineTo(slices[i].rightCenterX, slices[i].y);
      }
      ctx.stroke();

      ctx.restore();
    }

    _renderMedianDetails(ctx, slices) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 2;

      const step = 64;
      const startS = Math.floor(this.distance / step) * step;
      const endS = this.distance + this.height + step;

      for (let s = startS; s <= endS; s += step) {
        const slice = this.getSliceAtWorldS(s);
        if (slice.halfGap < 18) {
          continue;
        }
        const y = this.height - (s - this.distance);
        const chevronW = Math.min(12, slice.halfGap * 0.35);

        ctx.beginPath();
        ctx.moveTo(slice.centerX - chevronW, y + 10);
        ctx.lineTo(slice.centerX, y);
        ctx.lineTo(slice.centerX + chevronW, y + 10);
        ctx.stroke();
      }

      // Highlight split apex & merge apex markers cleanly
      for (let i = 1; i < slices.length; i += 1) {
        const prev = slices[i - 1];
        const curr = slices[i];
        if (
          (prev.halfGap <= 1 && curr.halfGap > 1) ||
          (prev.halfGap > 1 && curr.halfGap <= 1)
        ) {
          ctx.fillStyle = '#ffb703';
          ctx.beginPath();
          ctx.arc(curr.centerX, curr.y, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    _renderLaneMarkings(ctx, slices) {
      ctx.save();
      const period = this.dashLength + this.dashGap;

      // Dashed lane centerlines inside both left and right branches
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.38)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'butt';

      this._strokeWorldDashedPath(ctx, slices, (s) => s.leftCenterX, period);
      this._strokeWorldDashedPath(ctx, slices, (s) => s.rightCenterX, period);

      // Center divider line along the unified MAIN road
      ctx.strokeStyle = 'rgba(255, 183, 3, 0.55)';
      ctx.lineWidth = 3;
      this._strokeWorldDashedPath(
        ctx,
        slices,
        (s) => (s.halfGap <= 1 ? s.centerX : null),
        period
      );

      ctx.restore();
    }

    _strokeWorldDashedPath(ctx, slices, getX, period) {
      let drawing = false;
      ctx.beginPath();

      for (let i = 0; i < slices.length; i += 1) {
        const slice = slices[i];
        const x = getX(slice);
        const phase = ((slice.worldS % period) + period) % period;
        const isDash = x !== null && phase < this.dashLength;

        if (isDash) {
          if (!drawing) {
            ctx.moveTo(x, slice.y);
            drawing = true;
          } else {
            ctx.lineTo(x, slice.y);
          }
        } else {
          drawing = false;
        }
      }

      ctx.stroke();
    }

    _renderCurbBoundaries(ctx, slices) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = this.curbWidth;

      // Outer left cyan curb
      ctx.strokeStyle = this.level.accentColor;
      ctx.beginPath();
      ctx.moveTo(slices[0].leftOuterX + this.curbWidth * 0.5, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        ctx.lineTo(slices[i].leftOuterX + this.curbWidth * 0.5, slices[i].y);
      }
      ctx.stroke();

      // Outer right coral/warning curb
      ctx.strokeStyle = this.level.warningColor;
      ctx.beginPath();
      ctx.moveTo(slices[0].rightOuterX - this.curbWidth * 0.5, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        ctx.lineTo(slices[i].rightOuterX - this.curbWidth * 0.5, slices[i].y);
      }
      ctx.stroke();

      // Inner split curbs (drawn wherever branches are separated)
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.85)';
      this._strokeConditionalPath(ctx, slices, (s) =>
        s.halfGap > 1 ? s.leftInnerX - 2.5 : null
      );

      ctx.strokeStyle = 'rgba(255, 77, 109, 0.85)';
      this._strokeConditionalPath(ctx, slices, (s) =>
        s.halfGap > 1 ? s.rightInnerX + 2.5 : null
      );

      ctx.restore();
    }

    _strokeConditionalPath(ctx, slices, getX) {
      let drawing = false;
      ctx.beginPath();

      for (let i = 0; i < slices.length; i += 1) {
        const x = getX(slices[i]);
        if (x !== null) {
          if (!drawing) {
            ctx.moveTo(x, slices[i].y);
            drawing = true;
          } else {
            ctx.lineTo(x, slices[i].y);
          }
        } else {
          drawing = false;
        }
      }

      ctx.stroke();
    }

    _renderRoadsidePylons(ctx) {
      ctx.save();
      const step = this.pylonSpacing;
      const startS = Math.floor(this.distance / step) * step;
      const endS = this.distance + this.height + step;

      for (let s = startS; s <= endS; s += step) {
        const slice = this.getSliceAtWorldS(s);
        const y = this.height - (s - this.distance);

        ctx.fillStyle = 'rgba(0, 229, 255, 0.72)';
        ctx.fillRect(slice.leftOuterX - 18, y, 10, 5);

        ctx.fillStyle = 'rgba(255, 77, 109, 0.72)';
        ctx.fillRect(slice.rightOuterX + 8, y, 10, 5);
      }

      ctx.restore();
    }
  }

  SplitTrack.Track = Track;
})(window);
