(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const DEFAULT_TRACK_CONFIG = Object.freeze({
    branchWidth: 200,
    sequences: [
      {
        id: 'default-fork',
        label: 'FORK 01',
        mainLength: 460,
        splitLength: 480,
        branchLength: 640,
        mergeLength: 480,
        halfGap: 92,
      },
    ],
  });

  /**
   * Track is a deterministic, configurable dynamic split-and-merge road engine.
   * Supports multiple branching sequences per level with varying split, branch,
   * lateral gap, and merge distances while preserving C1 curve continuity.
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

      this.sequences = [];
      this.segments = [];
      this.cycleLength = 0;
      this.decisionWindow = 260;
      this._slicePool = [];
      this._renderSliceTmp = {};
      this._backdropGrad = null;
      this._backdropGradCtx = null;
      this._backdropTheme = null;
      this.level = SplitTrack.LevelRegistry.getByIndex(0);

      this.setLevel(this.level);
    }

    /**
     * Applies a level configuration and deterministically compiles its track sequences.
     * @param {object} levelConfig
     */
    setLevel(levelConfig) {
      if (levelConfig) {
        this.level = levelConfig;
      }
      const config =
        (this.level && this.level.trackConfig) || DEFAULT_TRACK_CONFIG;
      this.configure(config);
    }

    /**
     * Deterministically builds continuous segments from a track configuration.
     * @param {{branchWidth?: number, sequences?: Array<object>}} config
     */
    configure(config = DEFAULT_TRACK_CONFIG) {
      const safeBranchWidth = Math.max(
        140,
        Math.min(240, Number(config.branchWidth) || 200)
      );
      this.branchWidth = safeBranchWidth;
      this.decisionWindow = Math.max(
        90,
        Math.min(340, Number(config.decisionWindow) || 260)
      );

      const rawSequences =
        Array.isArray(config.sequences) && config.sequences.length > 0
          ? config.sequences
          : DEFAULT_TRACK_CONFIG.sequences;

      const compiledSequences = [];
      const compiledSegments = [];
      let cursor = 0;
      let peakHalfGap = 0;

      // Clamp lateral gap so branches stay comfortably inside the logical canvas
      const maxAllowedHalfGap = Math.max(
        48,
        Math.floor(this.width * 0.5 - this.branchWidth - this.shoulderWidth - 18)
      );

      for (let i = 0; i < rawSequences.length; i += 1) {
        const seq = rawSequences[i] || {};
        const mainLength = Math.max(180, Number(seq.mainLength) || 420);
        const splitLength = Math.max(220, Number(seq.splitLength) || 460);
        const branchLength = Math.max(200, Number(seq.branchLength) || 600);
        const mergeLength = Math.max(220, Number(seq.mergeLength) || 460);
        const decisionWindow = Math.max(
          90,
          Math.min(
            340,
            Number(seq.decisionWindow) || this.decisionWindow || 260
          )
        );
        const halfGap = Math.max(
          48,
          Math.min(maxAllowedHalfGap, Number(seq.halfGap) || 92)
        );
        peakHalfGap = Math.max(peakHalfGap, halfGap);

        const seqStartS = cursor;
        const splitStartS = seqStartS + mainLength;
        const branchStartS = splitStartS + splitLength;
        const mergeStartS = branchStartS + branchLength;
        const mergeEndS = mergeStartS + mergeLength;
        const label = seq.label || `FORK ${String(i + 1).padStart(2, '0')}`;
        const dangerBranch =
          seq.dangerBranch === 'left' || seq.dangerBranch === 'right'
            ? seq.dangerBranch
            : null;
        const routeMode = seq.routeMode || null;

        const seqMeta = {
          index: i,
          id: seq.id || `seq-${i + 1}`,
          label,
          mainLength,
          splitLength,
          branchLength,
          mergeLength,
          halfGap,
          decisionWindow,
          dangerBranch,
          routeMode,
          startS: seqStartS,
          splitStartS,
          mergeStartS,
          mergeEndS,
        };
        compiledSequences.push(seqMeta);

        compiledSegments.push(
          {
            type: 'MAIN',
            sequenceIndex: i,
            label,
            routeMode,
            startS: seqStartS,
            endS: splitStartS,
            length: mainLength,
            halfGap,
            splitStartS,
            mergeEndS,
          },
          {
            type: 'SPLIT_OUT',
            sequenceIndex: i,
            label,
            routeMode,
            startS: splitStartS,
            endS: branchStartS,
            length: splitLength,
            halfGap,
            splitStartS,
            mergeEndS,
          },
          {
            type: 'SPLIT',
            sequenceIndex: i,
            label,
            routeMode,
            startS: branchStartS,
            endS: mergeStartS,
            length: branchLength,
            halfGap,
            splitStartS,
            mergeEndS,
          },
          {
            type: 'MERGE_IN',
            sequenceIndex: i,
            label,
            routeMode,
            startS: mergeStartS,
            endS: mergeEndS,
            length: mergeLength,
            halfGap,
            splitStartS,
            mergeEndS,
          }
        );

        cursor = mergeEndS;
      }

      this.sequences = compiledSequences;
      this.segments = compiledSegments;
      this.cycleLength = cursor;
      this.maxHalfGap = peakHalfGap;
    }

    /**
     * Generates deterministic branching sequences from a numeric seed.
     * Useful for procedural yet reproducible level variants.
     * @param {number} seed
     * @param {number} [count=3]
     * @returns {Array<object>}
     */
    static generateSeededSequences(seed, count = 3) {
      let state = (Number(seed) || 1) >>> 0;
      const nextRand = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };

      const sequences = [];
      for (let i = 0; i < count; i += 1) {
        sequences.push({
          id: `seeded-${seed}-${i + 1}`,
          label: `SECTOR FORK ${i + 1}`,
          mainLength: Math.round(300 + nextRand() * 220),
          splitLength: Math.round(360 + nextRand() * 200),
          branchLength: Math.round(440 + nextRand() * 440),
          mergeLength: Math.round(360 + nextRand() * 200),
          halfGap: Math.round(80 + nextRand() * 38),
        });
      }
      return sequences;
    }

    /**
     * Resets scroll distance cleanly to the start of the first MAIN segment.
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
     * Uses C1-smooth cosine curves per segment so different split/merge distances join seamlessly.
     * @param {number} worldS
     */
    getSliceAtWorldS(worldS) {
      return this.getSliceAtWorldSInto(worldS, {});
    }

    /**
     * Populates a pre-allocated slice object with road geometry at worldS,
     * eliminating per-frame object allocations during rendering and updates.
     * @param {number} worldS
     * @param {object} out
     */
    getSliceAtWorldSInto(worldS, out) {
      const cycleS =
        ((worldS % this.cycleLength) + this.cycleLength) % this.cycleLength;

      let activeSeg = this.segments[0];
      for (let i = 0; i < this.segments.length; i += 1) {
        const seg = this.segments[i];
        if (cycleS < seg.endS || i === this.segments.length - 1) {
          activeSeg = seg;
          break;
        }
      }

      const localT = Math.max(
        0,
        Math.min(1, (cycleS - activeSeg.startS) / activeSeg.length)
      );

      let splitFactor = 0;
      let dSplitDs = 0;

      if (activeSeg.type === 'MAIN') {
        splitFactor = 0;
        dSplitDs = 0;
      } else if (activeSeg.type === 'SPLIT_OUT') {
        splitFactor = 0.5 * (1 - Math.cos(Math.PI * localT));
        dSplitDs =
          (0.5 * Math.PI * Math.sin(Math.PI * localT)) / activeSeg.length;
      } else if (activeSeg.type === 'SPLIT') {
        splitFactor = 1;
        dSplitDs = 0;
      } else if (activeSeg.type === 'MERGE_IN') {
        splitFactor = 0.5 * (1 + Math.cos(Math.PI * localT));
        dSplitDs =
          (-0.5 * Math.PI * Math.sin(Math.PI * localT)) / activeSeg.length;
      }

      const centerX = this.width * 0.5;
      const halfGap = activeSeg.halfGap * splitFactor;
      const branchW = this.branchWidth;

      const leftInnerX = centerX - halfGap;
      const leftOuterX = leftInnerX - branchW;
      const rightInnerX = centerX + halfGap;
      const rightOuterX = rightInnerX + branchW;

      const curveRate = activeSeg.halfGap * dSplitDs;

      out.worldS = worldS;
      out.cycleS = cycleS;
      out.segment = activeSeg;
      out.segmentType = activeSeg.type;
      out.sequenceIndex = activeSeg.sequenceIndex;
      out.sequenceLabel = activeSeg.label;
      out.localT = localT;
      out.splitFactor = splitFactor;
      out.halfGap = halfGap;
      out.centerX = centerX;
      out.leftOuterX = leftOuterX;
      out.leftInnerX = leftInnerX;
      out.rightInnerX = rightInnerX;
      out.rightOuterX = rightOuterX;
      out.leftCenterX = (leftOuterX + leftInnerX) * 0.5;
      out.rightCenterX = (rightInnerX + rightOuterX) * 0.5;
      out.leftSlopeAngle = -Math.atan(curveRate);
      out.rightSlopeAngle = Math.atan(curveRate);
      return out;
    }

    /**
     * Convenience wrapper returning geometry at a given screen Y coordinate.
     * @param {number} screenY
     */
    getSliceAtScreenY(screenY) {
      return this.getSliceAtWorldS(this.screenYToWorldS(screenY));
    }

    /**
     * Returns the deterministic dangerous branch ('left' | 'right' | null)
     * for a given cycle and sequence index when danger branches are active.
     */
    getSequenceDangerBranch(cycleIndex, sequenceIndex) {
      const sc = this.level && this.level.speedChallengeConfig;
      if (!sc || !sc.enabled || !sc.dangerBranchesEnabled) {
        return null;
      }
      const seq = this.sequences[sequenceIndex];
      if (!seq) {
        return null;
      }
      const base =
        seq.dangerBranch === 'left' || seq.dangerBranch === 'right'
          ? seq.dangerBranch
          : (sequenceIndex % 2 === 0 ? 'right' : 'left');
      if (cycleIndex % 2 !== 0 && this.sequences.length % 2 === 1) {
        return base === 'left' ? 'right' : 'left';
      }
      return base;
    }

    /**
     * Returns the deterministic dangerous branch at continuous world distance s.
     */
    getDangerBranchAtWorldS(worldS) {
      const slice = this.getSliceAtWorldS(worldS);
      const cycleIndex = Math.floor(worldS / this.cycleLength);
      return this.getSequenceDangerBranch(cycleIndex, slice.sequenceIndex);
    }

    /**
     * Returns decision-point timing, sequence metadata, and split state relative to screenY.
     * @param {number} screenY
     */
    getSplitContext(screenY) {
      const worldS = this.screenYToWorldS(screenY);
      const slice = this.getSliceAtWorldS(worldS);
      const seg = slice.segment;
      const isSplit = slice.halfGap > 2;
      const cycleIndex = Math.floor(worldS / this.cycleLength);

      let distanceToSplit = 0;
      let distanceToMerge = 0;
      let upcomingSequence = this.sequences[seg.sequenceIndex] || this.sequences[0];
      let upcomingCycleIndex = cycleIndex;

      if (isSplit) {
        distanceToSplit = 0;
        distanceToMerge = Math.max(0, seg.mergeEndS - slice.cycleS);
      } else if (seg.type === 'MAIN') {
        distanceToSplit = Math.max(0, seg.splitStartS - slice.cycleS);
      } else if (seg.type === 'SPLIT_OUT') {
        distanceToSplit = 0;
      } else {
        // End tail of MERGE_IN: next split belongs to the following sequence
        const nextIdx = (seg.sequenceIndex + 1) % this.sequences.length;
        if (nextIdx === 0) {
          upcomingCycleIndex += 1;
        }
        upcomingSequence = this.sequences[nextIdx];
        distanceToSplit =
          Math.max(0, seg.mergeEndS - slice.cycleS) +
          upcomingSequence.mainLength;
      }

      const activeWin = upcomingSequence.decisionWindow || this.decisionWindow || 260;
      const dangerBranch = this.getSequenceDangerBranch(
        upcomingCycleIndex,
        upcomingSequence.index
      );
      const activeDangerBranch = this.getSequenceDangerBranch(
        cycleIndex,
        seg.sequenceIndex
      );
      const currentSequence = this.sequences[seg.sequenceIndex] || this.sequences[0];

      return {
        slice,
        isSplit,
        segmentType: slice.segmentType,
        sequenceIndex: seg.sequenceIndex,
        sequenceCount: this.sequences.length,
        sequenceLabel: upcomingSequence.label,
        distanceToSplit,
        distanceToMerge,
        decisionWindow: activeWin,
        isDecisionWindow: !isSplit && distanceToSplit <= activeWin,
        dangerBranch,
        activeDangerBranch,
        routeMode: upcomingSequence.routeMode || null,
        activeRouteMode: currentSequence.routeMode || null,
      };
    }

    /**
     * Returns unified or branch-specific drivable bounds at the requested screen Y.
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
     * Geometry snapshot centered around the lower road section.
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
     * Renders the complete dynamic split-and-merge racing environment onto the Canvas.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{selectedRoute?: 'left'|'right', routeLocked?: boolean, showRouteFeedback?: boolean}} [routeState]
     */
    render(ctx, routeState = {}) {
      const slices = this._sampleScreenSlices();

      this._renderBackdropGrid(ctx);
      this._renderOuterShoulders(ctx, slices);
      this._renderAsphaltRibbons(ctx, slices);

      if (routeState.showRouteFeedback !== false) {
        this._renderRouteFeedback(ctx, slices, routeState);
      }

      this._renderMedianDetails(ctx, slices);
      this._renderLaneMarkings(ctx, slices);
      this._renderCurbBoundaries(ctx, slices);
      this._renderRoadsidePylons(ctx);

      if (
        typeof routeState.finishScreenY === 'number' &&
        routeState.finishScreenY >= -48 &&
        routeState.finishScreenY <= this.height + 48
      ) {
        this._renderFinishLine(
          ctx,
          routeState.finishScreenY,
          routeState.finishLabel || 'CHAMPIONSHIP FINISH'
        );
      }
    }

    _renderFinishLine(ctx, finishY, label) {
      const slice = this.getSliceAtScreenY(
        Math.max(0, Math.min(this.height, finishY))
      );
      ctx.save();

      const drawBand = (x1, x2) => {
        const w = x2 - x1;
        if (w <= 8) return;
        const cols = Math.max(8, Math.floor(w / 14));
        const cellW = w / cols;
        const rows = 2;
        const cellH = 9;
        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
            ctx.fillRect(x1 + c * cellW, finishY - cellH + r * cellH, cellW + 0.5, cellH);
          }
        }
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.strokeRect(x1, finishY - cellH, w, cellH * rows);
      };

      if (slice.halfGap > 2) {
        drawBand(slice.leftOuterX + 6, slice.leftInnerX - 6);
        drawBand(slice.rightInnerX + 6, slice.rightOuterX - 6);
      } else {
        drawBand(slice.leftOuterX + 6, slice.rightOuterX - 6);
      }

      // Overhead championship gantry banner
      const bannerW = 240;
      const bannerH = 22;
      const bx = slice.centerX - bannerW * 0.5;
      const by = finishY - 36;
      ctx.fillStyle = 'rgba(9, 14, 26, 0.92)';
      ctx.fillRect(bx, by, bannerW, bannerH);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bannerW, bannerH);

      ctx.fillStyle = '#fbbf24';
      ctx.font = '900 11px Consolas, ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`🏁 ${label}`, slice.centerX, by + 15);
      ctx.restore();
    }

    _sampleScreenSlices() {
      const pad = 16;
      let idx = 0;
      for (let y = -pad; y <= this.height + pad; y += this.sliceStep) {
        let slot = this._slicePool[idx];
        if (!slot) {
          slot = {};
          this._slicePool[idx] = slot;
        }
        this.getSliceAtWorldSInto(this.screenYToWorldS(y), slot);
        slot.y = y;
        idx += 1;
      }
      this._slicePool.length = idx;
      return this._slicePool;
    }

    _renderBackdropGrid(ctx) {
      ctx.save();
      const theme = (this.level && this.level.theme) || 'neon';

      if (
        !this._backdropGrad ||
        this._backdropGradCtx !== ctx ||
        this._backdropTheme !== theme
      ) {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
        if (theme === 'forest') {
          bgGrad.addColorStop(0, '#071a10');
          bgGrad.addColorStop(0.5, '#0f2e1d');
          bgGrad.addColorStop(1, '#081c12');
        } else if (theme === 'finale') {
          bgGrad.addColorStop(0, '#13092c');
          bgGrad.addColorStop(0.5, '#21114d');
          bgGrad.addColorStop(1, '#0c1328');
        } else {
          bgGrad.addColorStop(0, '#060a14');
          bgGrad.addColorStop(0.5, '#0b1222');
          bgGrad.addColorStop(1, '#070c18');
        }
        this._backdropGrad = bgGrad;
        this._backdropGradCtx = ctx;
        this._backdropTheme = theme;
      }
      ctx.fillStyle = this._backdropGrad;
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.strokeStyle =
        theme === 'forest'
          ? 'rgba(74, 222, 128, 0.055)'
          : theme === 'finale'
            ? 'rgba(251, 191, 36, 0.055)'
            : 'rgba(0, 229, 255, 0.045)';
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

      ctx.restore();
    }

    /**
     * Highlights the chosen route, dims the alternate branch, draws leading guide
     * chevrons, and renders crisp pre-decision fork & merge indicators per sequence.
     */
    _renderRouteFeedback(ctx, slices, routeState) {
      const selected = routeState.selectedRoute === 'right' ? 'right' : 'left';
      const locked = Boolean(routeState.routeLocked);
      const selectedTint =
        selected === 'left'
          ? locked
            ? 'rgba(0, 229, 255, 0.16)'
            : 'rgba(0, 229, 255, 0.11)'
          : locked
            ? 'rgba(255, 77, 109, 0.16)'
            : 'rgba(255, 77, 109, 0.11)';

      ctx.save();

      // Highlight selected ribbon
      ctx.fillStyle = selectedTint;
      ctx.beginPath();
      if (selected === 'left') {
        ctx.moveTo(slices[0].leftOuterX, slices[0].y);
        for (let i = 1; i < slices.length; i += 1) {
          ctx.lineTo(slices[i].leftOuterX, slices[i].y);
        }
        for (let i = slices.length - 1; i >= 0; i -= 1) {
          ctx.lineTo(slices[i].leftInnerX, slices[i].y);
        }
      } else {
        ctx.moveTo(slices[0].rightInnerX, slices[0].y);
        for (let i = 1; i < slices.length; i += 1) {
          ctx.lineTo(slices[i].rightInnerX, slices[i].y);
        }
        for (let i = slices.length - 1; i >= 0; i -= 1) {
          ctx.lineTo(slices[i].rightOuterX, slices[i].y);
        }
      }
      ctx.closePath();
      ctx.fill();

      // Dim unselected branch
      ctx.fillStyle = 'rgba(4, 7, 14, 0.34)';
      ctx.beginPath();
      if (selected === 'left') {
        ctx.moveTo(slices[0].rightInnerX, slices[0].y);
        for (let i = 1; i < slices.length; i += 1) {
          ctx.lineTo(slices[i].rightInnerX, slices[i].y);
        }
        for (let i = slices.length - 1; i >= 0; i -= 1) {
          ctx.lineTo(slices[i].rightOuterX, slices[i].y);
        }
      } else {
        ctx.moveTo(slices[0].leftOuterX, slices[0].y);
        for (let i = 1; i < slices.length; i += 1) {
          ctx.lineTo(slices[i].leftOuterX, slices[i].y);
        }
        for (let i = slices.length - 1; i >= 0; i -= 1) {
          ctx.lineTo(slices[i].leftInnerX, slices[i].y);
        }
      }
      ctx.closePath();
      ctx.fill();

      // Forward guide chevrons along selected route
      const chevronStep = 96;
      const startS = Math.floor(this.distance / chevronStep) * chevronStep;
      const endS = this.distance + this.height + chevronStep;
      ctx.strokeStyle =
        selected === 'left'
          ? 'rgba(0, 229, 255, 0.52)'
          : 'rgba(255, 77, 109, 0.52)';
      ctx.lineWidth = 2.5;

      for (let s = startS; s <= endS; s += chevronStep) {
        const sl = this.getSliceAtWorldS(s);
        const y = this.height - (s - this.distance);
        const cx = selected === 'left' ? sl.leftCenterX : sl.rightCenterX;

        ctx.beginPath();
        ctx.moveTo(cx - 12, y + 8);
        ctx.lineTo(cx, y - 3);
        ctx.lineTo(cx + 12, y + 8);
        ctx.stroke();
      }

      // Highlight dangerous branch segments with clear hazard warning tint
      const scCfg = this.level && this.level.speedChallengeConfig;
      if (scCfg && scCfg.enabled && scCfg.dangerBranchesEnabled) {
        this._renderDangerBranchOverlay(ctx, slices);
      }

      // Render exact pre-decision fork gates and merge beacons for every visible sequence
      const minCycle = Math.floor((this.distance - 80) / this.cycleLength);
      const maxCycle = Math.floor(
        (this.distance + this.height + 240) / this.cycleLength
      );

      for (let c = minCycle; c <= maxCycle; c += 1) {
        const baseS = c * this.cycleLength;
        for (let q = 0; q < this.sequences.length; q += 1) {
          const seq = this.sequences[q];
          const forkWorldS = baseS + seq.splitStartS;
          const forkY = this.height - (forkWorldS - this.distance);
          const dangerBranch = this.getSequenceDangerBranch(c, q);

          if (forkY >= -40 && forkY <= this.height + 220) {
            this._renderDecisionGate(
              ctx,
              forkWorldS,
              forkY,
              seq,
              selected,
              locked,
              dangerBranch
            );
          }

          const mergeWorldS = baseS + seq.mergeEndS;
          const mergeY = this.height - (mergeWorldS - this.distance);
          if (mergeY >= -30 && mergeY <= this.height + 60) {
            const mergeSlice = this.getSliceAtWorldS(mergeWorldS);
            ctx.fillStyle = '#00e5ff';
            ctx.beginPath();
            ctx.arc(mergeSlice.centerX, mergeY, 6, 0, Math.PI * 2);
            ctx.fill();

            if (mergeY >= 0 && mergeY <= this.height) {
              ctx.fillStyle = 'rgba(0, 229, 255, 0.85)';
              ctx.font = '700 10px Consolas, ui-monospace, monospace';
              ctx.textAlign = 'center';
              ctx.fillText('MERGE', mergeSlice.centerX, mergeY - 10);
            }
          }
        }
      }

      ctx.restore();
    }

    _renderDangerBranchOverlay(ctx, slices) {
      ctx.save();
      for (let i = 0; i < slices.length - 1; i += 1) {
        const sl = slices[i];
        const nextSl = slices[i + 1];
        const danger = this.getDangerBranchAtWorldS(sl.worldS);
        if (!danger) {
          continue;
        }
        // Highlight split branches and the approach zone right before split
        const seg = sl.segment;
        const approachingSplit =
          sl.segmentType === 'MAIN' && seg.splitStartS - sl.cycleS <= 220;
        if (sl.halfGap <= 1 && !approachingSplit) {
          continue;
        }

        const xStart = danger === 'left' ? sl.leftOuterX : sl.rightInnerX;
        const xEnd = danger === 'left' ? sl.leftInnerX : sl.rightOuterX;
        const nxStart = danger === 'left' ? nextSl.leftOuterX : nextSl.rightInnerX;
        const nxEnd = danger === 'left' ? nextSl.leftInnerX : nextSl.rightOuterX;

        ctx.fillStyle = approachingSplit
          ? 'rgba(255, 42, 95, 0.14)'
          : 'rgba(255, 42, 95, 0.18)';
        ctx.beginPath();
        ctx.moveTo(xStart, sl.y);
        ctx.lineTo(xEnd, sl.y);
        ctx.lineTo(nxEnd, nextSl.y);
        ctx.lineTo(nxStart, nextSl.y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _renderDecisionGate(ctx, forkWorldS, forkY, seq, selected, locked, dangerBranch = null) {
      const sl = this.getSliceAtWorldS(forkWorldS);

      // Approach warning arrows on MAIN road below the fork
      for (let offset = 38; offset <= 152; offset += 38) {
        const arrowY = forkY + offset;
        if (arrowY < -10 || arrowY > this.height + 10) {
          continue;
        }

        const leftDangerous = dangerBranch === 'left';
        const rightDangerous = dangerBranch === 'right';

        ctx.strokeStyle = leftDangerous
          ? 'rgba(255, 42, 95, 0.92)'
          : selected === 'left'
            ? 'rgba(0, 229, 255, 0.85)'
            : 'rgba(0, 229, 255, 0.35)';
        ctx.lineWidth = leftDangerous || selected === 'left' ? 3 : 2;
        if (leftDangerous) {
          // Hazard X glyph on left approach
          ctx.beginPath();
          ctx.moveTo(sl.centerX - 48, arrowY - 6);
          ctx.lineTo(sl.centerX - 34, arrowY + 8);
          ctx.moveTo(sl.centerX - 34, arrowY - 6);
          ctx.lineTo(sl.centerX - 48, arrowY + 8);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(sl.centerX - 36, arrowY + 8);
          ctx.lineTo(sl.centerX - 48, arrowY - 4);
          ctx.lineTo(sl.centerX - 32, arrowY - 4);
          ctx.stroke();
        }

        ctx.strokeStyle = rightDangerous
          ? 'rgba(255, 42, 95, 0.92)'
          : selected === 'right'
            ? 'rgba(255, 77, 109, 0.85)'
            : 'rgba(255, 77, 109, 0.35)';
        ctx.lineWidth = rightDangerous || selected === 'right' ? 3 : 2;
        if (rightDangerous) {
          ctx.beginPath();
          ctx.moveTo(sl.centerX + 34, arrowY - 6);
          ctx.lineTo(sl.centerX + 48, arrowY + 8);
          ctx.moveTo(sl.centerX + 48, arrowY - 6);
          ctx.lineTo(sl.centerX + 34, arrowY + 8);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(sl.centerX + 36, arrowY + 8);
          ctx.lineTo(sl.centerX + 48, arrowY - 4);
          ctx.lineTo(sl.centerX + 32, arrowY - 4);
          ctx.stroke();
        }
      }

      if (forkY < -20 || forkY > this.height + 20) {
        return;
      }

      // Dashed decision gate bar
      ctx.strokeStyle = locked
        ? 'rgba(148, 163, 184, 0.48)'
        : dangerBranch
          ? 'rgba(255, 42, 95, 0.95)'
          : 'rgba(255, 183, 3, 0.88)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(sl.leftOuterX + 8, forkY);
      ctx.lineTo(sl.rightOuterX - 8, forkY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Fork apex diamond
      ctx.fillStyle = dangerBranch ? '#ff2a5f' : '#ffb703';
      ctx.beginPath();
      ctx.moveTo(sl.centerX, forkY - 8);
      ctx.lineTo(sl.centerX + 7, forkY);
      ctx.lineTo(sl.centerX, forkY + 8);
      ctx.lineTo(sl.centerX - 7, forkY);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = dangerBranch ? '#ffccd5' : locked ? '#cbd5e1' : '#ffb703';
      ctx.font = '800 10px Consolas, ui-monospace, monospace';
      ctx.textAlign = 'center';
      let labelText = `${seq.label} // ${locked ? 'LOCKED' : 'DECISION'}`;
      if (dangerBranch) {
        const safeSide = dangerBranch === 'left' ? 'RIGHT ▶' : '◀ LEFT';
        const riskSide = dangerBranch.toUpperCase();
        if (seq.routeMode === 'blocked-vs-open') {
          labelText = `⛔ ${riskSide} BLOCKED // TAKE ${safeSide}`;
        } else if (seq.routeMode === 'switch-combo') {
          labelText = `⇄ SWITCH COMBO // ${riskSide} HIGH LOOT`;
        } else if (seq.routeMode === 'mirage-bait') {
          labelText = `◈ ${riskSide} DECOY BAIT // TAKE ${safeSide}`;
        } else if (seq.routeMode === 'risk-reward') {
          labelText = `★ ${safeSide} SAFE · ${riskSide} HIGH RISK ++`;
        } else {
          labelText = `⚠ DANGER ${riskSide} // TAKE ${safeSide}`;
        }
      }
      ctx.fillText(labelText, sl.centerX, forkY - 11);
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

      ctx.restore();
    }

    _renderLaneMarkings(ctx, slices) {
      ctx.save();
      const period = this.dashLength + this.dashGap;

      ctx.strokeStyle = 'rgba(248, 250, 252, 0.38)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'butt';

      this._strokeWorldDashedPath(ctx, slices, (s) => s.leftCenterX, period);
      this._strokeWorldDashedPath(ctx, slices, (s) => s.rightCenterX, period);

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

      ctx.strokeStyle = this.level.accentColor;
      ctx.beginPath();
      ctx.moveTo(slices[0].leftOuterX + this.curbWidth * 0.5, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        ctx.lineTo(slices[i].leftOuterX + this.curbWidth * 0.5, slices[i].y);
      }
      ctx.stroke();

      ctx.strokeStyle = this.level.warningColor;
      ctx.beginPath();
      ctx.moveTo(slices[0].rightOuterX - this.curbWidth * 0.5, slices[0].y);
      for (let i = 1; i < slices.length; i += 1) {
        ctx.lineTo(slices[i].rightOuterX - this.curbWidth * 0.5, slices[i].y);
      }
      ctx.stroke();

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
      const theme = (this.level && this.level.theme) || 'neon';
      const step = this.pylonSpacing;
      const startS = Math.floor(this.distance / step) * step;
      const endS = this.distance + this.height + step;
      const finaleColors = ['#fbbf24', '#00e5ff', '#f472b6', '#4ade80'];

      for (let s = startS; s <= endS; s += step) {
        const slice = this.getSliceAtWorldS(s);
        const y = this.height - (s - this.distance);
        const postIndex = Math.abs(Math.round(s / step));

        if (theme === 'forest') {
          this._drawPineTree(ctx, slice.leftOuterX - 48, y, postIndex % 2 === 0 ? 1 : 0.86);
          this._drawPineTree(ctx, slice.rightOuterX + 48, y, postIndex % 2 === 1 ? 1 : 0.86);
          if (slice.halfGap >= 82 && postIndex % 2 === 0) {
            this._drawPineTree(ctx, slice.centerX, y, 0.78);
          }

          ctx.fillStyle = '#92400e';
          ctx.fillRect(slice.leftOuterX - 18, y, 9, 5);
          ctx.fillRect(slice.rightOuterX + 9, y, 9, 5);
          ctx.fillStyle = '#fde68a';
          ctx.fillRect(slice.leftOuterX - 16, y + 1, 5, 2);
          ctx.fillRect(slice.rightOuterX + 11, y + 1, 5, 2);
        } else if (theme === 'finale') {
          const cLeft = finaleColors[postIndex % finaleColors.length];
          const cRight = finaleColors[(postIndex + 2) % finaleColors.length];
          ctx.fillStyle = cLeft;
          ctx.fillRect(slice.leftOuterX - 20, y, 12, 6);
          ctx.fillStyle = cRight;
          ctx.fillRect(slice.rightOuterX + 8, y, 12, 6);

          // Colorful stadium pennant flags outside shoulders
          ctx.fillStyle = cRight;
          ctx.beginPath();
          ctx.moveTo(slice.leftOuterX - 40, y - 8);
          ctx.lineTo(slice.leftOuterX - 24, y - 2);
          ctx.lineTo(slice.leftOuterX - 40, y + 4);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = cLeft;
          ctx.beginPath();
          ctx.moveTo(slice.rightOuterX + 40, y - 8);
          ctx.lineTo(slice.rightOuterX + 24, y - 2);
          ctx.lineTo(slice.rightOuterX + 40, y + 4);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(0, 229, 255, 0.72)';
          ctx.fillRect(slice.leftOuterX - 18, y, 10, 5);

          ctx.fillStyle = 'rgba(255, 77, 109, 0.72)';
          ctx.fillRect(slice.rightOuterX + 8, y, 10, 5);
        }
      }

      ctx.restore();
    }

    _drawPineTree(ctx, x, y, scale = 1) {
      const r = 18 * scale;
      // Ground shadow
      ctx.fillStyle = 'rgba(4, 15, 9, 0.5)';
      ctx.beginPath();
      ctx.ellipse(x + 2, y + 4 * scale, r * 0.9, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      // Trunk
      ctx.fillStyle = '#78350f';
      ctx.fillRect(x - 3 * scale, y - 2 * scale, 6 * scale, 8 * scale);

      // Lower & upper canopy layers
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.moveTo(x, y - 28 * scale);
      ctx.lineTo(x - r, y - 2 * scale);
      ctx.lineTo(x + r, y - 2 * scale);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(x, y - 34 * scale);
      ctx.lineTo(x - r * 0.72, y - 12 * scale);
      ctx.lineTo(x + r * 0.72, y - 12 * scale);
      ctx.closePath();
      ctx.fill();
    }
  }

  SplitTrack.Track = Track;
})(window);
