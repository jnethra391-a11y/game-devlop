(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const DEFAULT_OBSTACLE_CONFIG = Object.freeze({
    isGuidedIntro: false,
    safeDistanceMeters: 0,
    introConesDistanceMeters: 0,
    spawnSpacing: 330,
    movingSpeed: 95,
    movingChance: 0.2,
    heavyHazardChance: 0.35,
    rewardDensity: 0.8,
    difficulty: 1,
  });

  const ITEM_SPECS = Object.freeze({
    barrier: {
      category: 'hazard',
      shape: 'rect',
      width: 68,
      height: 20,
      damage: 1,
      color: '#ff6b35',
    },
    wooden_barrier: {
      category: 'hazard',
      shape: 'rect',
      width: 74,
      height: 22,
      damage: 1,
      color: '#b45309',
    },
    forest_stump: {
      category: 'hazard',
      shape: 'circle',
      radius: 15,
      damage: 1,
      color: '#78350f',
    },
    cone: {
      category: 'hazard',
      shape: 'circle',
      radius: 13,
      damage: 1,
      color: '#fb923c',
    },
    roadblock: {
      category: 'hazard',
      shape: 'rect',
      width: 92,
      height: 26,
      damage: 1,
      color: '#ef4444',
    },
    moving: {
      category: 'hazard',
      shape: 'rect',
      width: 38,
      height: 60,
      damage: 1,
      color: '#f43f5e',
    },
    coin: {
      category: 'pickup',
      shape: 'circle',
      radius: 13,
      scoreBonus: 150,
      color: '#fbbf24',
    },
    boost: {
      category: 'pickup',
      shape: 'circle',
      radius: 15,
      scoreBonus: 100,
      energyBonus: 40,
      boostDuration: 1.8,
      color: '#00e5ff',
    },
    repair: {
      category: 'pickup',
      shape: 'circle',
      radius: 15,
      scoreBonus: 100,
      healAmount: 1,
      color: '#22c55e',
    },
    laser_gate: {
      category: 'hazard',
      shape: 'rect',
      width: 146,
      height: 16,
      damage: 1,
      color: '#ff2a5f',
    },
    switch: {
      category: 'pickup',
      shape: 'circle',
      radius: 17,
      scoreBonus: 150,
      color: '#38bdf8',
    },
    blockade: {
      category: 'hazard',
      shape: 'rect',
      width: 148,
      height: 24,
      damage: 1,
      color: '#ef4444',
    },
    trap_zone: {
      category: 'hazard',
      shape: 'rect',
      width: 78,
      height: 74,
      damage: 1,
      color: '#f43f5e',
    },
  });

  /**
   * ObstacleManager spawns, aligns, updates, and renders both road hazards
   * (barriers, cones, roadblocks, moving obstacles) and collectible rewards
   * (coins, boost pickups, repair pickups) locked to their respective tracks.
   */
  class ObstacleManager {
    constructor(track) {
      this.track = track;
      this.items = [];
      this._nextId = 1;
      this._nextSpawnS = 540;
      this._waveIndex = 0;
      this._animClock = 0;
      this._rngState = 1337;
      this._lastBlockadeKey = '';
      this._sliceTmp = {};
      this._boundsCache = [];
      this.environmentalEnabled = false;
      this.speedChallengeEnabled = false;
      this.dangerousRoutesEnabled = false;
      this.limitedRecovery = false;
      this.recoveryWaveInterval = 7;
      this.difficultyRamp = 0;
      this.config = { ...DEFAULT_OBSTACLE_CONFIG };
    }

    /**
     * Applies per-level obstacle difficulty and resets wave state.
     * @param {object} levelConfig
     */
    setLevel(levelConfig) {
      const cfg =
        (levelConfig && levelConfig.obstacleConfig) || DEFAULT_OBSTACLE_CONFIG;
      this.environmentalEnabled = Boolean(
        levelConfig &&
          levelConfig.environmentalConfig &&
          levelConfig.environmentalConfig.enabled
      );
      this.switchRadius = Math.max(
        15,
        Number(
          levelConfig &&
            levelConfig.environmentalConfig &&
            levelConfig.environmentalConfig.switchRadius
        ) || ITEM_SPECS.switch.radius
      );
      this.speedChallengeEnabled = Boolean(
        levelConfig &&
          levelConfig.speedChallengeConfig &&
          levelConfig.speedChallengeConfig.enabled
      );
      this.dangerousRoutesEnabled = Boolean(
        levelConfig &&
          levelConfig.dangerousRoutesConfig &&
          levelConfig.dangerousRoutesConfig.enabled
      );
      this.dangerousRoutesEasy = Boolean(
        levelConfig &&
          levelConfig.dangerousRoutesConfig &&
          levelConfig.dangerousRoutesConfig.easyMode
      );
      this.limitedRecovery = Boolean(
        levelConfig &&
          levelConfig.survivalConfig &&
          levelConfig.survivalConfig.limitedRecovery
      );
      this.recoveryWaveInterval = Math.max(
        3,
        Number(
          levelConfig &&
            levelConfig.survivalConfig &&
            levelConfig.survivalConfig.recoveryWaveInterval
        ) || 7
      );
      this.forestEnabled = Boolean(
        levelConfig &&
          levelConfig.forestConfig &&
          levelConfig.forestConfig.enabled
      );
      this.finaleEnabled = Boolean(
        levelConfig &&
          levelConfig.finaleConfig &&
          levelConfig.finaleConfig.enabled
      );
      this.difficultyRamp = 0;
      this.config = {
        isGuidedIntro: Boolean(cfg.isGuidedIntro),
        safeDistanceMeters: Number(cfg.safeDistanceMeters) || 0,
        introConesDistanceMeters: Number(cfg.introConesDistanceMeters) || 0,
        spawnSpacing: Math.max(170, Number(cfg.spawnSpacing) || 330),
        postSplitSafeDistance: Math.max(0, Number(cfg.postSplitSafeDistance) || 0),
        repairWaveInterval: Math.max(0, Number(cfg.repairWaveInterval) || 0),
        movingSpeed: Math.max(40, Number(cfg.movingSpeed) || 95),
        movingChance: Math.max(0, Math.min(0.8, Number(cfg.movingChance) || 0.2)),
        heavyHazardChance: Math.max(
          0,
          Math.min(0.9, Number(cfg.heavyHazardChance) || 0.35)
        ),
        rewardDensity: Math.max(0.2, Math.min(1, Number(cfg.rewardDensity) || 0.8)),
        difficulty: Number(cfg.difficulty) || 1,
      };
      this.reset();
    }

    /**
     * Clears active obstacles/pickups and resets deterministic wave seeding.
     */
    reset() {
      this.items.length = 0;
      this._nextSpawnS = Math.max(420, this.track.height + 80);
      this._waveIndex = 0;
      this._animClock = 0;
      this._lastBlockadeKey = '';
      this.difficultyRamp = 0;

      const levelId = (this.track.level && this.track.level.id) || 'default';
      let seed = 2166136261;
      for (let i = 0; i < levelId.length; i += 1) {
        seed ^= levelId.charCodeAt(i);
        seed = Math.imul(seed, 16777619);
      }
      this._rngState = (seed >>> 0) || 1;
    }

    _nextRand() {
      this._rngState = (this._rngState + 0x6d2b79f5) >>> 0;
      let t = Math.imul(this._rngState ^ (this._rngState >>> 15), 1 | this._rngState);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /**
     * Adds a single track-aligned or direct-coordinate obstacle/pickup.
     * @param {object} config
     * @returns {object}
     */
    addObstacle(config) {
      const kind = ITEM_SPECS[config.kind]
        ? config.kind
        : config.category === 'pickup'
          ? 'coin'
          : 'barrier';
      const spec = ITEM_SPECS[kind];
      const shape = config.shape || spec.shape;

      const item = {
        id: config.id !== undefined ? config.id : this._nextId++,
        kind,
        category: config.category || spec.category,
        shape,
        branch: config.branch || 'main',
        worldS:
          typeof config.worldS === 'number'
            ? config.worldS
            : this.track.screenYToWorldS(config.y || 0),
        baseLaneOffset: config.laneOffset || 0,
        laneOffset: config.laneOffset || 0,
        moveRange: config.moveRange || 0,
        moveSpeed: config.moveSpeed || 0,
        phase: config.phase || 0,
        x: config.x || 0,
        y: config.y || 0,
        width: config.width || spec.width || (spec.radius ? spec.radius * 2 : 40),
        height:
          config.height || spec.height || (spec.radius ? spec.radius * 2 : 40),
        radius: config.radius || spec.radius || 14,
        damage: config.damage !== undefined ? config.damage : spec.damage || 0,
        scoreBonus:
          config.scoreBonus !== undefined
            ? config.scoreBonus
            : spec.scoreBonus || 0,
        energyBonus:
          config.energyBonus !== undefined
            ? config.energyBonus
            : spec.energyBonus || 0,
        healAmount:
          config.healAmount !== undefined
            ? config.healAmount
            : spec.healAmount || 0,
        boostDuration:
          config.boostDuration !== undefined
            ? config.boostDuration
            : spec.boostDuration || 0,
        active: config.active !== undefined ? Boolean(config.active) : true,
        permanent: Boolean(config.permanent),
        pulsing: Boolean(config.pulsing),
        pulsePhase: Number(config.pulsePhase) || 0,
        pulsePeriod: Math.max(1.2, Number(config.pulsePeriod) || 2.2),
        bait: Boolean(config.bait),
        tag: config.tag || '',
        switchGroup: config.switchGroup || null,
        targetGroup: config.targetGroup || null,
        alternateGroup: config.alternateGroup || null,
        deactivateGroups: Array.isArray(config.deactivateGroups)
          ? config.deactivateGroups.slice()
          : null,
        activateGroups: Array.isArray(config.activateGroups)
          ? config.activateGroups.slice()
          : null,
        toggleGroups: Array.isArray(config.toggleGroups)
          ? config.toggleGroups.slice()
          : null,
        switchAction: config.switchAction || 'deactivate',
        color: config.color || spec.color,
        hit: false,
        collected: false,
        trackAligned: config.x === undefined && config.y === undefined,
      };

      if (item.trackAligned) {
        this._syncItemScreenPosition(item);
      }

      this.items.push(item);
      return item;
    }

    /**
     * Spawns waves ahead of the viewport, updates moving obstacles, and
     * keeps every obstacle aligned to its assigned track as the road scrolls.
     * @param {number} dt Delta time in seconds
     * @param {number} speed Current road scroll speed
     * @param {{spawnActive?: boolean, distanceMeters?: number}} [options]
     */
    update(dt, speed, options = {}) {
      this._animClock += dt;
      if (typeof options.difficultyRamp === 'number') {
        this.difficultyRamp = Math.max(0, Math.min(1, options.difficultyRamp));
      }

      if (options.spawnActive) {
        const currentMeters = Number(options.distanceMeters) || 0;
        const spawnHorizon = this.track.distance + this.track.height + 260;
        const effectiveSpacing = this.speedChallengeEnabled
          ? Math.max(180, this.config.spawnSpacing * (1 - 0.22 * this.difficultyRamp))
          : this.config.spawnSpacing;
        while (this._nextSpawnS < spawnHorizon) {
          const aheadMeters =
            currentMeters + (this._nextSpawnS - this.track.distance) * 0.14;
          this._spawnWaveAt(this._nextSpawnS, aheadMeters);
          this._nextSpawnS += effectiveSpacing;
          this._waveIndex += 1;
        }
      }

      for (let i = this.items.length - 1; i >= 0; i -= 1) {
        const item = this.items[i];

        if (item.collected) {
          this.items.splice(i, 1);
          continue;
        }

        if (item.moveRange > 0) {
          item.phase += dt * item.moveSpeed;
          item.laneOffset =
            item.baseLaneOffset + Math.sin(item.phase) * item.moveRange;
        }

        // Timed pulsing trap zones alternate fairly between armed and cool phases
        if (item.kind === 'trap_zone' && item.pulsing) {
          const cycle = ((this._animClock + item.pulsePhase) % item.pulsePeriod) / item.pulsePeriod;
          item.active = cycle < (this.dangerousRoutesEasy ? 0.42 : 0.6);
        }

        if (item.trackAligned) {
          this._syncItemScreenPosition(item);
        } else {
          item.y += speed * dt;
        }

        const topEdge =
          item.shape === 'circle' ? item.y - item.radius : item.y;
        if (topEdge > this.track.height + 90) {
          this.items.splice(i, 1);
        }
      }
    }

    /**
     * Computes exact screen (x, y) from worldS and branch geometry so items
     * always remain strictly inside and aligned with their assigned track.
     */
    _syncItemScreenPosition(item) {
      const slice =
        typeof this.track.getSliceAtWorldSInto === 'function'
          ? this.track.getSliceAtWorldSInto(item.worldS, this._sliceTmp)
          : this.track.getSliceAtWorldS(item.worldS);
      const screenY = this.track.height - (item.worldS - this.track.distance);
      const halfSpan =
        item.shape === 'circle' ? item.radius : item.width * 0.5;
      const curbPad = this.track.curbWidth + 8;

      let centerX = slice.centerX;
      let minCenter = slice.leftOuterX + curbPad + halfSpan;
      let maxCenter = slice.rightOuterX - curbPad - halfSpan;

      if (slice.halfGap > 2) {
        if (item.branch === 'left') {
          centerX = slice.leftCenterX;
          minCenter = slice.leftOuterX + curbPad + halfSpan;
          maxCenter = slice.leftInnerX - curbPad - halfSpan;
        } else if (item.branch === 'right') {
          centerX = slice.rightCenterX;
          minCenter = slice.rightInnerX + curbPad + halfSpan;
          maxCenter = slice.rightOuterX - curbPad - halfSpan;
        }
      }

      const clampedCenterX = Math.max(
        minCenter,
        Math.min(maxCenter, centerX + item.laneOffset)
      );

      if (item.shape === 'circle') {
        item.x = clampedCenterX;
        item.y = screenY;
      } else {
        item.x = clampedCenterX - item.width * 0.5;
        item.y = screenY - item.height * 0.5;
      }
    }

    /**
     * Spawns balanced patterns for either separated split branches or main road.
     */
    _spawnWaveAt(worldS, aheadMeters = 9999) {
      const slice = this.track.getSliceAtWorldS(worldS);

      // Skip the narrow split-tip transition zone so items never straddle the apex
      if (slice.halfGap > 0 && slice.halfGap < 18) {
        return;
      }

      const introPhase = this._getIntroPhase(aheadMeters);

      if (slice.halfGap >= 18) {
        // Avoid placing unavoidable obstacles immediately after split entrances when configured
        if (this.config.postSplitSafeDistance > 0) {
          const distFromSplit = slice.cycleS - slice.segment.splitStartS;
          if (distFromSplit >= 0 && distFromSplit < this.config.postSplitSafeDistance) {
            this._spawnBranchPattern(worldS, 'left', 'reward-convoy', 'coin');
            this._spawnBranchPattern(
              worldS + 16,
              'right',
              'reward-convoy',
              this._waveIndex % 2 === 0 ? 'boost' : 'coin'
            );
            return;
          }
        }
        this._spawnSplitWave(worldS, slice, introPhase);
      } else {
        this._spawnMainWave(worldS, slice, introPhase);
      }
    }

    /**
     * Determines progressive difficulty phase for guided starter levels.
     * @returns {'safe'|'cones'|'full'}
     */
    _getIntroPhase(aheadMeters) {
      if (!this.config.isGuidedIntro) {
        return 'full';
      }
      if (aheadMeters < this.config.safeDistanceMeters) {
        return 'safe';
      }
      if (aheadMeters < this.config.introConesDistanceMeters) {
        return 'cones';
      }
      return 'full';
    }

    /**
     * Activates, deactivates, or toggles hazards belonging to switch groups
     * (supports single targets as well as multi-group Level 4 switch combinations).
     * @param {string|null} targetGroup
     * @param {'deactivate'|'activate'|'toggle'|'combo'} [action='deactivate']
     * @param {string|null} [alternateGroup=null]
     * @param {{deactivateGroups?: string[], activateGroups?: string[], toggleGroups?: string[]}} [extra]
     * @returns {{deactivated: number, activated: number, affectedItems: Array<object>}}
     */
    applySwitch(targetGroup, action = 'deactivate', alternateGroup = null, extra = {}) {
      let deactivated = 0;
      let activated = 0;
      const affectedItems = [];
      const deactSet = new Set(extra.deactivateGroups || []);
      const actSet = new Set(extra.activateGroups || []);
      const togSet = new Set(extra.toggleGroups || []);

      if (targetGroup) {
        if (action === 'activate') actSet.add(targetGroup);
        else if (action === 'toggle') togSet.add(targetGroup);
        else deactSet.add(targetGroup);
      }
      if (alternateGroup) {
        if (action === 'toggle') togSet.add(alternateGroup);
        else actSet.add(alternateGroup);
      }

      for (let i = 0; i < this.items.length; i += 1) {
        const item = this.items[i];
        const isSwitchable =
          item.kind === 'laser_gate' ||
          item.kind === 'trap_zone' ||
          (item.kind === 'blockade' && !item.permanent);
        if (!isSwitchable || !item.switchGroup) {
          continue;
        }

        let nextActive = item.active;
        if (deactSet.has(item.switchGroup)) {
          nextActive = false;
        } else if (actSet.has(item.switchGroup)) {
          nextActive = true;
        } else if (togSet.has(item.switchGroup)) {
          nextActive = !item.active;
        } else {
          continue;
        }

        if (item.active !== nextActive) {
          item.active = nextActive;
          if (item.kind === 'trap_zone') {
            item.pulsing = false;
          }
          if (nextActive) {
            activated += 1;
          } else {
            deactivated += 1;
          }
          affectedItems.push(item);
        }
      }

      return { deactivated, activated, affectedItems };
    }

    /**
     * Deactivates armed laser gates, switchable traps, and unlocked blockades
     * within rangeS ahead of fromWorldS (EMP Pulse).
     * @param {number} fromWorldS
     * @param {number} [rangeS=720]
     * @returns {Array<object>} Deactivated hazards
     */
    pulseDeactivateAhead(fromWorldS, rangeS = 720) {
      const deactivatedGates = [];
      for (let i = 0; i < this.items.length; i += 1) {
        const item = this.items[i];
        const empTarget =
          item.kind === 'laser_gate' ||
          item.kind === 'trap_zone' ||
          (item.kind === 'blockade' && !item.permanent);
        if (
          empTarget &&
          item.active &&
          item.worldS >= fromWorldS - 40 &&
          item.worldS <= fromWorldS + rangeS
        ) {
          item.active = false;
          if (item.kind === 'trap_zone') {
            item.pulsing = false;
          }
          deactivatedGates.push(item);
        }
      }
      return deactivatedGates;
    }

    /**
     * Returns whether at least one armed switchable hazard is active on the track.
     */
    hasActiveEnvironmentalHazards() {
      for (let i = 0; i < this.items.length; i += 1) {
        const item = this.items[i];
        if (
          (item.kind === 'laser_gate' ||
            item.kind === 'trap_zone' ||
            (item.kind === 'blockade' && !item.permanent)) &&
          item.active
        ) {
          return true;
        }
      }
      return false;
    }

    /**
     * Spawns asymmetrical patterns & distinct rewards across Left and Right tracks.
     */
    _spawnSplitWave(worldS, slice, introPhase = 'full') {
      const highRewardLeft =
        (slice.sequenceIndex + this._waveIndex) % 2 === 0;

      if (introPhase === 'safe') {
        // Beginner-safe route choices: zero hazards, distinct rewards on Left vs Right
        this._spawnBranchPattern(
          worldS,
          'left',
          'reward-convoy',
          highRewardLeft ? 'boost' : 'coin'
        );
        this._spawnBranchPattern(
          worldS + 24,
          'right',
          'reward-convoy',
          !highRewardLeft ? 'boost' : 'coin'
        );
        return;
      }

      if (this.forestEnabled) {
        this._spawnForestSplitWave(worldS, slice);
        return;
      }

      if (this.finaleEnabled) {
        this._spawnFinaleSplitWave(worldS, slice);
        return;
      }

      if (this.dangerousRoutesEnabled) {
        this._spawnDangerousRoutesSplitWave(worldS, slice);
        return;
      }

      if (this.environmentalEnabled) {
        // Level 2 beginner-friendly environmental split:
        // Wide easy switches disarm laser gates with generous reaction spacing,
        // lighter obstacles on the alternate branch, and regular life recovery pickups.
        const laserBranch = highRewardLeft ? 'left' : 'right';
        const altBranch = highRewardLeft ? 'right' : 'left';
        const groupId = `gate-seq-${slice.sequenceIndex}-w-${this._waveIndex}`;
        const switchLane = (this._waveIndex % 2 === 0 ? -1 : 1) * 28;
        const spawnRepairOnAlt =
          this.config.repairWaveInterval > 0 &&
          this._waveIndex % this.config.repairWaveInterval === 0;

        if (this._waveIndex % 3 !== 2) {
          this.addObstacle({
            kind: 'switch',
            branch: laserBranch,
            worldS: worldS - 75,
            laneOffset: switchLane,
            radius: this.switchRadius,
            targetGroup: groupId,
            switchAction: 'deactivate',
          });
          this.addObstacle({
            kind: 'laser_gate',
            branch: laserBranch,
            worldS: worldS + 145,
            laneOffset: 0,
            active: true,
            switchGroup: groupId,
          });
        }
        this.addObstacle({
          kind: spawnRepairOnAlt ? 'repair' : 'coin',
          branch: laserBranch,
          worldS: worldS + 195,
          laneOffset: switchLane,
        });

        // Lighter physical pattern or recovery convoy on alternate branch
        const altPattern =
          this._waveIndex % 3 === 2
            ? 'reward-convoy'
            : this._waveIndex % 2 === 0
              ? 'cone-slalom'
              : 'barrier-clear';
        const altReward = spawnRepairOnAlt ? 'repair' : 'boost';
        this._spawnBranchPattern(worldS + 28, altBranch, altPattern, altReward);
        return;
      }

      if (this.speedChallengeEnabled) {
        const dangerBranch =
          typeof this.track.getDangerBranchAtWorldS === 'function'
            ? this.track.getDangerBranchAtWorldS(worldS)
            : null;
        if (dangerBranch === 'left' || dangerBranch === 'right') {
          const safeBranch = dangerBranch === 'left' ? 'right' : 'left';
          const effectiveMoveSpeed =
            this.config.movingSpeed * (1 + 0.18 * this.difficultyRamp);
          const side = this._nextRand() < 0.5 ? -1 : 1;
          const spawnRepair =
            this.config.repairWaveInterval > 0 &&
            this._waveIndex % this.config.repairWaveInterval === 0;

          if (this._waveIndex % 3 === 2) {
            // Breather reward wave reducing obstacle quantity across Level 3 splits
            this._spawnBranchPattern(worldS, safeBranch, 'reward-convoy', spawnRepair ? 'repair' : 'boost');
            this._spawnBranchPattern(worldS + 20, dangerBranch, 'reward-convoy', 'coin');
            return;
          }

          // Dangerous branch: single slower moving patrol + coin pickup
          this.addObstacle({
            kind: 'moving',
            branch: dangerBranch,
            worldS,
            laneOffset: 0,
            moveRange: 48,
            moveSpeed: (effectiveMoveSpeed / 40) * 1.0,
            phase: this._nextRand() * Math.PI * 2,
          });
          this.addObstacle({
            kind: 'coin',
            branch: dangerBranch,
            worldS: worldS + 100,
            laneOffset: -side * 36,
          });

          // Safe branch: light cone/barrier dodge + frequent life/boost pickups
          const safePattern =
            this._waveIndex % 2 === 0 ? 'cone-slalom' : 'barrier-clear';
          const safeReward = spawnRepair
            ? 'repair'
            : this._waveIndex % 2 === 0
              ? 'boost'
              : 'coin';
          this._spawnBranchPattern(worldS + 18, safeBranch, safePattern, safeReward);
          return;
        }
      }

      const leftPattern = this._pickBranchPattern(highRewardLeft, introPhase);
      const rightPattern = this._pickBranchPattern(!highRewardLeft, introPhase);

      const leftReward = highRewardLeft
        ? this._waveIndex % 3 === 0
          ? 'repair'
          : 'boost'
        : 'coin';
      const rightReward = !highRewardLeft
        ? this._waveIndex % 3 === 0
          ? 'repair'
          : 'boost'
        : 'coin';

      this._spawnBranchPattern(worldS, 'left', leftPattern, leftReward);
      this._spawnBranchPattern(worldS + 32, 'right', rightPattern, rightReward);
    }

    _spawnMainWave(worldS, slice, introPhase = 'full') {
      // Avoid spawning right on top of an upcoming split apex
      const distToApex = slice.segment.splitStartS - slice.cycleS;
      if (slice.segmentType === 'MAIN' && distToApex >= 0 && distToApex < 90) {
        return;
      }

      if (introPhase === 'safe') {
        // Safe starter coins guiding steering on the main road
        const lane = (this._waveIndex % 2 === 0 ? -1 : 1) * 75;
        this.addObstacle({ kind: 'coin', branch: 'main', worldS, laneOffset: lane });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 70,
          laneOffset: lane,
        });
        return;
      }

      const roll = this._nextRand();
      const side = roll < 0.5 ? -1 : 1;

      if (this.forestEnabled) {
        this._spawnForestMainWave(worldS, slice, side);
        return;
      }

      if (this.finaleEnabled) {
        this._spawnFinaleMainWave(worldS, slice, side);
        return;
      }

      if (this.dangerousRoutesEnabled) {
        this._spawnDangerousRoutesMainWave(worldS, slice, side, roll);
        return;
      }

      if (this.environmentalEnabled && this._waveIndex % 3 === 1) {
        // Wide strategic main-road toggle switch: flips left vs right gates ahead
        const grpA = `main-gate-a-${this._waveIndex}`;
        const grpB = `main-gate-b-${this._waveIndex}`;
        const spawnRepairMain =
          this.config.repairWaveInterval > 0 &&
          this._waveIndex % this.config.repairWaveInterval === 1;
        this.addObstacle({
          kind: 'switch',
          branch: 'main',
          worldS: worldS - 70,
          laneOffset: side * 52,
          radius: this.switchRadius,
          targetGroup: grpA,
          alternateGroup: grpB,
          switchAction: 'toggle',
        });
        this.addObstacle({
          kind: 'laser_gate',
          branch: 'main',
          worldS: worldS + 145,
          laneOffset: -95,
          active: true,
          switchGroup: grpA,
        });
        this.addObstacle({
          kind: 'laser_gate',
          branch: 'main',
          worldS: worldS + 145,
          laneOffset: 95,
          active: false,
          switchGroup: grpB,
        });
        this.addObstacle({
          kind: spawnRepairMain ? 'repair' : 'boost',
          branch: 'main',
          worldS: worldS + 205,
          laneOffset: 95,
        });
        return;
      }

      if (this.environmentalEnabled && this._waveIndex % 3 === 2) {
        // Open breather / recovery wave on Level 2 main road (maintains ~30% obstacle reduction)
        const lane = side * 65;
        this.addObstacle({
          kind: this.config.repairWaveInterval > 0 && this._waveIndex % 2 === 0 ? 'repair' : 'boost',
          branch: 'main',
          worldS,
          laneOffset: lane,
        });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 75,
          laneOffset: lane,
        });
        return;
      }

      if (introPhase === 'full' && !this.environmentalEnabled && !this.dangerousRoutesEnabled && this._waveIndex % 3 === 2) {
        // Breather reward & extra-life wave reducing Level 3 main-road obstacle quantity
        const spawnRepairMain =
          this.config.repairWaveInterval > 0 &&
          this._waveIndex % this.config.repairWaveInterval === 2;
        this.addObstacle({
          kind: spawnRepairMain ? 'repair' : 'boost',
          branch: 'main',
          worldS,
          laneOffset: side * 70,
        });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 75,
          laneOffset: side * 70,
        });
        return;
      }

      if (introPhase === 'full' && roll < this.config.movingChance + (this.speedChallengeEnabled ? 0.08 * this.difficultyRamp : 0)) {
        const dynMoveSpeed =
          this.config.movingSpeed *
          (1 + (this.speedChallengeEnabled ? 0.18 * this.difficultyRamp : 0));
        this.addObstacle({
          kind: 'moving',
          branch: 'main',
          worldS,
          laneOffset: 0,
          moveRange: 105,
          moveSpeed: (dynMoveSpeed / 40) * 1.0,
          phase: this._nextRand() * Math.PI * 2,
        });
        this.addObstacle({
          kind: this._waveIndex % 3 === 0 ? 'repair' : 'boost',
          branch: 'main',
          worldS: worldS + 95,
          laneOffset: side * 110,
        });
      } else if (roll < 0.55) {
        this.addObstacle({
          kind: 'barrier',
          branch: 'main',
          worldS,
          laneOffset: side * 95,
        });
        this.addObstacle({
          kind: 'cone',
          branch: 'main',
          worldS: worldS + 75,
          laneOffset: -side * 125,
        });
        if (this._nextRand() < this.config.rewardDensity) {
          this.addObstacle({
            kind: this._waveIndex % 4 === 0 ? 'boost' : 'coin',
            branch: 'main',
            worldS: worldS + 20,
            laneOffset: -side * 75,
          });
        }
      } else {
        this.addObstacle({
          kind: 'cone',
          branch: 'main',
          worldS,
          laneOffset: -95,
        });
        this.addObstacle({
          kind: 'cone',
          branch: 'main',
          worldS: worldS + 85,
          laneOffset: 95,
        });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 40,
          laneOffset: 0,
        });
      }
    }

    /**
     * Spawns Level 4 split patterns: blocked routes, switch combos, mirage bait,
     * and asymmetrical Risk vs Reward branches.
     */
    _spawnForestSplitWave(worldS, slice) {
      const highLeft = (slice.sequenceIndex + this._waveIndex) % 2 === 0;
      const movingBranch = highLeft ? 'left' : 'right';
      const trailBranch = highLeft ? 'right' : 'left';
      const laneSide = this._waveIndex % 2 === 0 ? -1 : 1;
      const spawnHeart =
        this.config.repairWaveInterval > 0 &&
        this._waveIndex % this.config.repairWaveInterval === 0;

      if (this._waveIndex % 3 === 2) {
        this._spawnBranchPattern(worldS, 'left', 'reward-convoy', spawnHeart ? 'repair' : 'coin');
        this._spawnBranchPattern(worldS + 24, 'right', 'reward-convoy', spawnHeart ? 'coin' : 'boost');
        return;
      }

      this.addObstacle({
        kind: 'wooden_barrier',
        branch: movingBranch,
        worldS,
        laneOffset: 0,
        baseLaneOffset: 0,
        moveRange: 30,
        moveSpeed: 0.9,
        phase: (slice.sequenceIndex + this._waveIndex) * 0.7,
      });
      this.addObstacle({
        kind: spawnHeart ? 'repair' : 'coin',
        branch: movingBranch,
        worldS: worldS + 96,
        laneOffset: -laneSide * 44,
      });

      this.addObstacle({
        kind: 'forest_stump',
        branch: trailBranch,
        worldS: worldS + 22,
        laneOffset: laneSide * 46,
      });
      this.addObstacle({
        kind: 'coin',
        branch: trailBranch,
        worldS: worldS + 22,
        laneOffset: -laneSide * 46,
      });
      this.addObstacle({
        kind: spawnHeart ? 'repair' : 'boost',
        branch: trailBranch,
        worldS: worldS + 102,
        laneOffset: -laneSide * 46,
      });
    }

    _spawnForestMainWave(worldS, _slice, side) {
      const spawnHeart =
        this.config.repairWaveInterval > 0 &&
        this._waveIndex % this.config.repairWaveInterval === 0;

      if (this._waveIndex % 3 === 2) {
        this.addObstacle({
          kind: spawnHeart ? 'repair' : 'boost',
          branch: 'main',
          worldS,
          laneOffset: side * 56,
        });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 78,
          laneOffset: side * 56,
        });
        return;
      }

      if (this._waveIndex % 2 === 0) {
        this.addObstacle({
          kind: 'wooden_barrier',
          branch: 'main',
          worldS,
          laneOffset: side * 24,
          baseLaneOffset: side * 24,
          moveRange: 48,
          moveSpeed: 0.85,
          phase: this._waveIndex * 0.8,
        });
        this.addObstacle({
          kind: spawnHeart ? 'repair' : 'coin',
          branch: 'main',
          worldS: worldS + 96,
          laneOffset: -side * 72,
        });
      } else {
        this.addObstacle({
          kind: 'forest_stump',
          branch: 'main',
          worldS,
          laneOffset: side * 72,
        });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 16,
          laneOffset: -side * 68,
        });
        this.addObstacle({
          kind: 'boost',
          branch: 'main',
          worldS: worldS + 92,
          laneOffset: -side * 68,
        });
      }
    }

    _spawnFinaleSplitWave(worldS, slice) {
      const switchLeft = (slice.sequenceIndex + this._waveIndex) % 2 === 0;
      const switchBranch = switchLeft ? 'left' : 'right';
      const altBranch = switchLeft ? 'right' : 'left';
      const side = this._waveIndex % 2 === 0 ? -1 : 1;
      const spawnHeart =
        this.config.repairWaveInterval > 0 &&
        this._waveIndex % this.config.repairWaveInterval === 0;

      if (this._waveIndex % 3 === 2) {
        this._spawnBranchPattern(worldS, 'left', 'reward-convoy', 'repair');
        this._spawnBranchPattern(worldS + 24, 'right', 'reward-convoy', 'boost');
        return;
      }

      const grp = `finale-seq-${slice.sequenceIndex}-w-${this._waveIndex}`;
      this.addObstacle({
        kind: 'switch',
        branch: switchBranch,
        worldS: worldS - 72,
        laneOffset: side * 24,
        radius: this.switchRadius,
        targetGroup: grp,
        switchAction: 'deactivate',
      });
      this.addObstacle({
        kind: 'laser_gate',
        branch: switchBranch,
        worldS: worldS + 140,
        laneOffset: 0,
        active: true,
        switchGroup: grp,
      });
      this.addObstacle({
        kind: spawnHeart ? 'repair' : 'coin',
        branch: switchBranch,
        worldS: worldS + 195,
        laneOffset: side * 24,
      });

      const altKind =
        this._waveIndex % 3 === 0 ? 'cone-slalom' : 'barrier-clear';
      if (this._waveIndex % 2 === 0) {
        this.addObstacle({
          kind: 'wooden_barrier',
          branch: altBranch,
          worldS,
          laneOffset: side * 34,
          baseLaneOffset: side * 34,
          moveRange: 22,
          moveSpeed: 0.85,
          phase: this._waveIndex * 0.6,
        });
        this.addObstacle({
          kind: spawnHeart ? 'repair' : 'boost',
          branch: altBranch,
          worldS: worldS + 78,
          laneOffset: -side * 46,
        });
      } else {
        this._spawnBranchPattern(worldS + 20, altBranch, altKind, spawnHeart ? 'repair' : 'boost');
      }
    }

    _spawnFinaleMainWave(worldS, _slice, side) {
      const spawnHeart =
        this.config.repairWaveInterval > 0 &&
        this._waveIndex % this.config.repairWaveInterval === 0;

      if (this._waveIndex % 3 === 1) {
        const grpA = `finale-main-a-${this._waveIndex}`;
        const grpB = `finale-main-b-${this._waveIndex}`;
        this.addObstacle({
          kind: 'switch',
          branch: 'main',
          worldS: worldS - 72,
          laneOffset: side * 46,
          radius: this.switchRadius,
          targetGroup: grpA,
          alternateGroup: grpB,
          switchAction: 'toggle',
        });
        this.addObstacle({
          kind: 'laser_gate',
          branch: 'main',
          worldS: worldS + 145,
          laneOffset: -95,
          active: true,
          switchGroup: grpA,
        });
        this.addObstacle({
          kind: 'laser_gate',
          branch: 'main',
          worldS: worldS + 145,
          laneOffset: 95,
          active: false,
          switchGroup: grpB,
        });
        this.addObstacle({
          kind: spawnHeart ? 'repair' : 'boost',
          branch: 'main',
          worldS: worldS + 200,
          laneOffset: 95,
        });
        return;
      }

      if (this._waveIndex % 3 === 2) {
        this.addObstacle({
          kind: 'repair',
          branch: 'main',
          worldS,
          laneOffset: -side * 60,
        });
        this.addObstacle({
          kind: 'boost',
          branch: 'main',
          worldS: worldS + 68,
          laneOffset: side * 60,
        });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 130,
          laneOffset: side * 60,
        });
        return;
      }

      if (this._waveIndex % 2 === 0) {
        this.addObstacle({
          kind: 'moving',
          branch: 'main',
          worldS,
          laneOffset: 0,
          baseLaneOffset: 0,
          moveRange: 72,
          moveSpeed: (this.config.movingSpeed || 68) / 52,
          phase: this._waveIndex * 0.9,
        });
      } else {
        this.addObstacle({
          kind: 'barrier',
          branch: 'main',
          worldS,
          laneOffset: side * 70,
        });
      }
      this.addObstacle({
        kind: spawnHeart ? 'repair' : 'coin',
        branch: 'main',
        worldS: worldS + 90,
        laneOffset: -side * 76,
      });
    }

    _spawnDangerousRoutesSplitWave(worldS, slice) {
      const dangerBranch =
        typeof this.track.getDangerBranchAtWorldS === 'function'
          ? this.track.getDangerBranchAtWorldS(worldS) || 'right'
          : 'right';
      const safeBranch = dangerBranch === 'left' ? 'right' : 'left';
      const mode = (slice.segment && slice.segment.routeMode) || 'risk-reward';
      const seq = slice.segment;
      const side = this._waveIndex % 2 === 0 ? -1 : 1;

      // Spawn a single full blockade per blocked-vs-open fork without blocking twice
      const cycleIndex = Math.floor(worldS / this.track.cycleLength);
      const blockadeKey = `${cycleIndex}:${slice.sequenceIndex}`;

      // Keep recovery rare only if explicitly requested
      const allowRepairHere =
        !this.limitedRecovery ||
        (this.config.repairWaveInterval > 0 &&
          this._waveIndex % this.config.repairWaveInterval === 0);
      const comboPickupKind = allowRepairHere
        ? this._waveIndex % 2 === 0
          ? 'repair'
          : 'boost'
        : 'coin';

      if (this.dangerousRoutesEasy && this._waveIndex % 3 === 2) {
        // Gentle reward/recovery breather wave to lower trap & obstacle frequency
        this._spawnBranchPattern(worldS, safeBranch, 'reward-convoy', 'repair');
        this._spawnBranchPattern(worldS + 20, dangerBranch, 'reward-convoy', 'boost');
        return;
      }

      if (mode === 'blocked-vs-open') {
        if (this._lastBlockadeKey !== blockadeKey) {
          this._lastBlockadeKey = blockadeKey;
          this.addObstacle({
            kind: 'blockade',
            branch: dangerBranch,
            worldS: worldS + 75,
            laneOffset: 0,
            active: true,
            permanent: true,
            tag: 'BLOCKED',
          });
        } else {
          this._spawnBranchPattern(
            worldS,
            dangerBranch,
            this.dangerousRoutesEasy ? 'cone-slalom' : 'roadblock-pass',
            'coin'
          );
        }
        this._spawnBranchPattern(
          worldS + 16,
          safeBranch,
          this.dangerousRoutesEasy ? 'cone-slalom' : this._waveIndex % 2 === 0 ? 'cone-slalom' : 'moving-sweep',
          allowRepairHere && this._waveIndex % 3 === 0 ? 'repair' : 'boost'
        );
        return;
      }

      if (mode === 'switch-combo') {
        const grpA = `dr-combo-a-${slice.sequenceIndex}-${this._waveIndex}`;
        const grpB = `dr-combo-b-${slice.sequenceIndex}-${this._waveIndex}`;
        const swOff = this.dangerousRoutesEasy ? side * 26 : side * 42;

        // Switch [A] on safeBranch disarms trap A; Switch [B] on dangerBranch disarms laser B + toggles trap A
        this.addObstacle({
          kind: 'switch',
          branch: safeBranch,
          worldS: worldS - 70,
          laneOffset: -swOff,
          radius: this.switchRadius,
          targetGroup: grpA,
          switchAction: 'deactivate',
          tag: 'A',
        });
        this.addObstacle({
          kind: 'trap_zone',
          branch: safeBranch,
          worldS: worldS + 125,
          laneOffset: -side * 38,
          active: true,
          switchGroup: grpA,
          tag: 'A',
        });
        this.addObstacle({
          kind: 'coin',
          branch: safeBranch,
          worldS: worldS + 175,
          laneOffset: side * 38,
        });

        this.addObstacle({
          kind: 'switch',
          branch: dangerBranch,
          worldS: worldS - 65,
          laneOffset: swOff,
          radius: this.switchRadius,
          deactivateGroups: [grpB],
          toggleGroups: [grpA],
          switchAction: 'combo',
          tag: 'B',
        });
        this.addObstacle({
          kind: 'laser_gate',
          branch: dangerBranch,
          worldS: worldS + 125,
          laneOffset: 0,
          active: true,
          switchGroup: grpB,
          tag: 'B',
        });
        this.addObstacle({
          kind: comboPickupKind,
          branch: dangerBranch,
          worldS: worldS + 175,
          laneOffset: side * 38,
          scoreBonus: 250,
        });
        this.addObstacle({
          kind: 'coin',
          branch: dangerBranch,
          worldS: worldS + 215,
          laneOffset: -side * 36,
          scoreBonus: 200,
        });
        return;
      }

      if (mode === 'mirage-bait') {
        // Fair decoy bait: shimmering coins at fork entrance guard one clear trap zone
        this.addObstacle({
          kind: 'coin',
          branch: dangerBranch,
          worldS: worldS - 50,
          laneOffset: side * 40,
          bait: true,
        });
        this.addObstacle({
          kind: 'trap_zone',
          branch: dangerBranch,
          worldS: worldS + 90,
          laneOffset: side * 40,
          active: true,
          tag: 'BAIT',
        });
        if (!this.dangerousRoutesEasy) {
          this.addObstacle({
            kind: 'moving',
            branch: dangerBranch,
            worldS: worldS + 165,
            laneOffset: 0,
            moveRange: 48,
            moveSpeed: (this.config.movingSpeed / 40) * 1.25,
            phase: this._nextRand() * Math.PI * 2,
          });
        }

        // Honest alternate branch: open or light cone obstacle + clear payoff
        if (!this.dangerousRoutesEasy) {
          this.addObstacle({
            kind: 'barrier',
            branch: safeBranch,
            worldS: worldS - 20,
            laneOffset: -side * 44,
          });
        }
        this.addObstacle({
          kind: allowRepairHere && this._waveIndex % 3 === 0 ? 'repair' : 'boost',
          branch: safeBranch,
          worldS: worldS + 90,
          laneOffset: side * 42,
        });
        this.addObstacle({
          kind: 'coin',
          branch: safeBranch,
          worldS: worldS + 145,
          laneOffset: side * 42,
        });
        return;
      }

      // 'risk-reward': High-Risk/High-Reward vs Low-Risk/Standard Reward
      this._spawnBranchPattern(worldS + 12, safeBranch, 'cone-slalom', 'coin');

      this.addObstacle({
        kind: 'trap_zone',
        branch: dangerBranch,
        worldS: worldS + 24,
        laneOffset: side * 40,
        active: true,
        pulsing: true,
        pulsePhase: (this._waveIndex % 3) * 0.65,
        tag: 'TRAP',
      });
      if (!this.dangerousRoutesEasy) {
        this.addObstacle({
          kind: 'moving',
          branch: dangerBranch,
          worldS: worldS + 118,
          laneOffset: 0,
          moveRange: 50,
          moveSpeed: (this.config.movingSpeed / 40) * 1.25,
          phase: this._nextRand() * Math.PI * 2,
        });
      }
      this.addObstacle({
        kind: 'coin',
        branch: dangerBranch,
        worldS: worldS + 44,
        laneOffset: -side * 46,
        scoreBonus: 250,
      });
      this.addObstacle({
        kind: allowRepairHere && this._waveIndex % 2 === 0 ? 'repair' : 'boost',
        branch: dangerBranch,
        worldS: worldS + 165,
        laneOffset: -side * 40,
        scoreBonus: 250,
      });
    }

    /**
     * Spawns main-road hazards, easy switch combos, and recovery waves for Levels 4-6.
     */
    _spawnDangerousRoutesMainWave(worldS, _slice, side, roll) {
      if (this.dangerousRoutesEasy && this._waveIndex % 3 === 2) {
        const lane = side * 60;
        this.addObstacle({
          kind: 'repair',
          branch: 'main',
          worldS,
          laneOffset: lane,
        });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 75,
          laneOffset: lane,
        });
        return;
      }

      if (this._waveIndex % 3 === 1) {
        // Multi-hazard switch combo: Flip switches [A] & [B] guarding twin lanes ahead
        const grpL = `dr-main-l-${this._waveIndex}`;
        const grpR = `dr-main-r-${this._waveIndex}`;
        const leftBlockedFirst = this._waveIndex % 4 === 1;

        this.addObstacle({
          kind: 'switch',
          branch: 'main',
          worldS: worldS - 65,
          laneOffset: side * (this.dangerousRoutesEasy ? 52 : 90),
          radius: this.switchRadius,
          toggleGroups: [grpL, grpR],
          switchAction: 'toggle',
          tag: 'A/B',
        });
        this.addObstacle({
          kind: 'trap_zone',
          branch: 'main',
          worldS: worldS + 125,
          laneOffset: -92,
          active: leftBlockedFirst,
          switchGroup: grpL,
          tag: 'A',
        });
        this.addObstacle({
          kind: 'laser_gate',
          branch: 'main',
          worldS: worldS + 125,
          laneOffset: 92,
          width: 132,
          active: !leftBlockedFirst,
          switchGroup: grpR,
          tag: 'B',
        });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 175,
          laneOffset: leftBlockedFirst ? 92 : -92,
        });
        return;
      }

      if (roll < 0.48) {
        this.addObstacle({
          kind: 'moving',
          branch: 'main',
          worldS,
          laneOffset: 0,
          moveRange: this.dangerousRoutesEasy ? 95 : 118,
          moveSpeed: (this.config.movingSpeed / 40) * (this.dangerousRoutesEasy ? 0.9 : 1.15),
          phase: this._nextRand() * Math.PI * 2,
        });
        this.addObstacle({
          kind: this._waveIndex % 3 === 0 ? 'repair' : 'boost',
          branch: 'main',
          worldS: worldS + 85,
          laneOffset: -side * 95,
        });
      } else {
        this.addObstacle({
          kind: 'barrier',
          branch: 'main',
          worldS,
          laneOffset: -90,
        });
        this.addObstacle({
          kind: 'coin',
          branch: 'main',
          worldS: worldS + 65,
          laneOffset: 90,
        });
      }
    }

    _pickBranchPattern(isHighReward, introPhase = 'full') {
      if (introPhase === 'cones') {
        return this._nextRand() < 0.55 ? 'cone-slalom' : 'barrier-clear';
      }
      const r = this._nextRand();
      if (r < this.config.movingChance) {
        return 'moving-sweep';
      }
      if (isHighReward && r < this.config.movingChance + this.config.heavyHazardChance) {
        return 'roadblock-pass';
      }
      if (r < 0.62) {
        return 'barrier-clear';
      }
      if (r < 0.86) {
        return 'cone-slalom';
      }
      return 'reward-convoy';
    }

    _spawnBranchPattern(worldS, branch, pattern, rewardKind) {
      const side = this._nextRand() < 0.5 ? -1 : 1;

      if (pattern === 'barrier-clear') {
        this.addObstacle({
          kind: 'barrier',
          branch,
          worldS,
          laneOffset: side * 46,
        });
        if (this._nextRand() < this.config.rewardDensity) {
          this.addObstacle({
            kind: rewardKind,
            branch,
            worldS: worldS + 10,
            laneOffset: -side * 48,
          });
        }
      } else if (pattern === 'roadblock-pass') {
        this.addObstacle({
          kind: 'roadblock',
          branch,
          worldS,
          laneOffset: side * 36,
        });
        this.addObstacle({
          kind: rewardKind,
          branch,
          worldS: worldS + 18,
          laneOffset: -side * 56,
        });
        this.addObstacle({
          kind: 'coin',
          branch,
          worldS: worldS + 78,
          laneOffset: -side * 56,
        });
      } else if (pattern === 'cone-slalom') {
        this.addObstacle({
          kind: 'cone',
          branch,
          worldS,
          laneOffset: side * 52,
        });
        this.addObstacle({
          kind: 'cone',
          branch,
          worldS: worldS + 92,
          laneOffset: -side * 52,
        });
        this.addObstacle({
          kind: rewardKind,
          branch,
          worldS: worldS + 46,
          laneOffset: -side * 42,
        });
      } else if (pattern === 'moving-sweep') {
        const dynMoveSpeed =
          this.config.movingSpeed *
          (1 + (this.speedChallengeEnabled ? 0.55 * this.difficultyRamp : 0));
        this.addObstacle({
          kind: 'moving',
          branch,
          worldS,
          laneOffset: 0,
          moveRange: 52,
          moveSpeed: (dynMoveSpeed / 40) * 1.15,
          phase: this._nextRand() * Math.PI * 2,
        });
        this.addObstacle({
          kind: rewardKind,
          branch,
          worldS: worldS + 95,
          laneOffset: side * 45,
        });
      } else {
        // reward-convoy
        const lane = side * 44;
        this.addObstacle({ kind: 'coin', branch, worldS, laneOffset: lane });
        this.addObstacle({
          kind: rewardKind,
          branch,
          worldS: worldS + 64,
          laneOffset: lane,
        });
        this.addObstacle({
          kind: 'coin',
          branch,
          worldS: worldS + 128,
          laneOffset: lane,
        });
      }
    }

    /**
     * Returns normalized rect/circle hitboxes for CollisionSystem using a
     * pre-allocated array pool to avoid per-frame GC allocations.
     * @returns {Array<object>}
     */
    getActiveBounds() {
      const count = this.items.length;
      for (let i = 0; i < count; i += 1) {
        const item = this.items[i];
        let entry = this._boundsCache[i];
        if (!entry) {
          entry = {};
          this._boundsCache[i] = entry;
        }
        entry.id = item.id;
        entry.ref = item;
        entry.kind = item.kind;
        entry.category = item.category;
        entry.damage = item.damage;
        entry.scoreBonus = item.scoreBonus;
        entry.energyBonus = item.energyBonus;
        entry.healAmount = item.healAmount;
        entry.boostDuration = item.boostDuration;
        entry.active = item.active;
        entry.targetGroup = item.targetGroup;
        entry.alternateGroup = item.alternateGroup;
        entry.deactivateGroups = item.deactivateGroups;
        entry.activateGroups = item.activateGroups;
        entry.toggleGroups = item.toggleGroups;
        entry.switchAction = item.switchAction;
        entry.tag = item.tag;
        entry.color = item.color;
        entry.hit = item.hit;
        entry.x = item.x;
        entry.y = item.y;
        if (item.shape === 'circle') {
          entry.type = 'circle';
          entry.radius = item.radius;
        } else {
          entry.type = 'rect';
          entry.width = item.width;
          entry.height = item.height;
        }
      }
      this._boundsCache.length = count;
      return this._boundsCache;
    }

    /**
     * Renders all active obstacles and collectible rewards.
     * @param {CanvasRenderingContext2D} ctx
     */
    render(ctx) {
      ctx.save();
      for (let i = 0; i < this.items.length; i += 1) {
        const item = this.items[i];
        if (item.collected) {
          continue;
        }
        ctx.save();
        if (item.hit) {
          ctx.globalAlpha = 0.35;
        }
        this._drawItem(ctx, item);
        ctx.restore();
      }
      ctx.restore();
    }

    _drawItem(ctx, item) {
      switch (item.kind) {
        case 'barrier':
          this._drawBarrier(ctx, item);
          break;
        case 'wooden_barrier':
          this._drawWoodenBarrier(ctx, item);
          break;
        case 'forest_stump':
          this._drawForestStump(ctx, item);
          break;
        case 'cone':
          this._drawCone(ctx, item);
          break;
        case 'roadblock':
          this._drawRoadblock(ctx, item);
          break;
        case 'moving':
          this._drawMovingObstacle(ctx, item);
          break;
        case 'coin':
          this._drawCoin(ctx, item);
          break;
        case 'boost':
          this._drawBoostPickup(ctx, item);
          break;
        case 'repair':
          this._drawRepairPickup(ctx, item);
          break;
        case 'laser_gate':
          this._drawLaserGate(ctx, item);
          break;
        case 'switch':
          this._drawSwitchPad(ctx, item);
          break;
        case 'blockade':
          this._drawBlockade(ctx, item);
          break;
        case 'trap_zone':
          this._drawTrapZone(ctx, item);
          break;
        default:
          ctx.fillStyle = item.color;
          ctx.fillRect(item.x, item.y, item.width, item.height);
      }
    }

    _drawBarrier(ctx, item) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(item.x, item.y, item.width, item.height);

      // Diagonal hazard stripes
      ctx.fillStyle = '#ff6b35';
      const stripeW = 10;
      for (let sx = item.x + 4; sx < item.x + item.width - 6; sx += 18) {
        ctx.fillRect(sx, item.y + 3, stripeW, item.height - 6);
      }

      // End beacons
      ctx.fillStyle = '#ffb703';
      ctx.fillRect(item.x + 2, item.y + 2, 4, item.height - 4);
      ctx.fillRect(item.x + item.width - 6, item.y + 2, 4, item.height - 4);
    }

    _drawWoodenBarrier(ctx, item) {
      ctx.fillStyle = '#78350f';
      this._roundRect(ctx, item.x, item.y, item.width, item.height, 4);
      ctx.fill();

      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#b45309';
      ctx.fillRect(item.x + 4, item.y + 4, item.width - 8, item.height - 8);

      ctx.fillStyle = '#fbbf24';
      for (let sx = item.x + 8; sx < item.x + item.width - 10; sx += 18) {
        ctx.fillRect(sx, item.y + 5, 8, item.height - 10);
      }

      if (item.moveRange > 0) {
        ctx.fillStyle = '#fef3c7';
        ctx.font = '800 9px Consolas, ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('◀ LOG ▶', item.x + item.width * 0.5, item.y - 4);
      }
    }

    _drawForestStump(ctx, item) {
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.radius - 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.radius * 0.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(item.x - item.radius * 0.45, item.y - item.radius * 0.35, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawCone(ctx, item) {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.radius - 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawRoadblock(ctx, item) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(item.x, item.y, item.width, item.height);

      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(item.x + 1, item.y + 1, item.width - 2, item.height - 2);

      // Pulsing strobe lights
      const blink = Math.floor(this._animClock * 8) % 2 === 0;
      ctx.fillStyle = blink ? '#ff4d6d' : '#ffb703';
      ctx.fillRect(item.x + 10, item.y + 7, 14, 12);
      ctx.fillRect(item.x + item.width - 24, item.y + 7, 14, 12);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 10px Consolas, ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BLOCK', item.x + item.width * 0.5, item.y + 17);
    }

    _drawMovingObstacle(ctx, item) {
      const cx = item.x + item.width * 0.5;
      const cy = item.y + item.height * 0.5;

      ctx.shadowColor = 'rgba(244, 63, 94, 0.5)';
      ctx.shadowBlur = 10;

      ctx.fillStyle = '#f43f5e';
      this._roundRect(ctx, item.x, item.y, item.width, item.height, 8);
      ctx.fill();

      ctx.shadowBlur = 0;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(item.x + 7, item.y + 16, item.width - 14, 22);

      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(item.x + 5, item.y + item.height - 6, 8, 4);
      ctx.fillRect(item.x + item.width - 13, item.y + item.height - 6, 8, 4);

      ctx.fillStyle = '#ffe4e6';
      ctx.fillRect(cx - 2, item.y + 4, 4, 8);
    }

    _drawCoin(ctx, item) {
      const spin = 0.35 + 0.65 * Math.abs(Math.cos(this._animClock * 5 + item.id));
      ctx.translate(item.x, item.y);
      ctx.scale(spin, 1);

      const isBait = Boolean(item.bait);
      const glitchRed = isBait && Math.floor(this._animClock * 10 + item.id) % 2 === 0;
      ctx.shadowColor = glitchRed
        ? 'rgba(255, 42, 95, 0.75)'
        : 'rgba(251, 191, 36, 0.65)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = glitchRed ? '#fb7185' : '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = isBait ? '#fecdd3' : '#fef3c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, item.radius - 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    _drawBoostPickup(ctx, item) {
      const pulse = 1 + 0.1 * Math.sin(this._animClock * 8 + item.id);
      ctx.translate(item.x, item.y);
      ctx.scale(pulse, pulse);

      ctx.shadowColor = 'rgba(0, 229, 255, 0.75)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = 'rgba(0, 229, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Lightning / forward bolt
      ctx.fillStyle = '#ffb703';
      ctx.beginPath();
      ctx.moveTo(2, -9);
      ctx.lineTo(-6, 1);
      ctx.lineTo(0, 1);
      ctx.lineTo(-2, 9);
      ctx.lineTo(6, -1);
      ctx.lineTo(0, -1);
      ctx.closePath();
      ctx.fill();
    }

    _drawRepairPickup(ctx, item) {
      const pulse = 1 + 0.08 * Math.sin(this._animClock * 7 + item.id);
      ctx.translate(item.x, item.y);
      ctx.scale(pulse, pulse);

      ctx.shadowColor = 'rgba(34, 197, 94, 0.75)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = 'rgba(34, 197, 94, 0.24)';
      ctx.beginPath();
      ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Life heart + recovery cross emblem
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.moveTo(0, 7);
      ctx.bezierCurveTo(-9, 1, -9, -7, -4, -7);
      ctx.bezierCurveTo(-1.5, -7, 0, -4.5, 0, -3.2);
      ctx.bezierCurveTo(0, -4.5, 1.5, -7, 4, -7);
      ctx.bezierCurveTo(9, -7, 9, 1, 0, 7);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-1.5, -4, 3, 7);
      ctx.fillRect(-3.5, -2, 7, 3);
    }

    _drawLaserGate(ctx, item) {
      const cy = item.y + item.height * 0.5;
      const isArmed = item.active !== false;

      // Emitter pylons on left & right ends
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(item.x, item.y, 12, item.height);
      ctx.fillRect(item.x + item.width - 12, item.y, 12, item.height);

      if (isArmed) {
        const flicker = 0.75 + 0.25 * Math.sin(this._animClock * 30 + item.id);
        ctx.shadowColor = 'rgba(255, 42, 95, 0.85)';
        ctx.shadowBlur = 14;
        ctx.fillStyle = `rgba(255, 42, 95, ${flicker})`;
        ctx.fillRect(item.x + 10, cy - 4, item.width - 20, 8);

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff1f2';
        ctx.fillRect(item.x + 10, cy - 1.5, item.width - 20, 3);

        ctx.fillStyle = '#ffb703';
        ctx.font = '800 9px Consolas, ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(item.tag ? `LASER [${item.tag}]` : 'LASER', item.x + item.width * 0.5, item.y - 3);
      } else {
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(item.x + 12, cy);
        ctx.lineTo(item.x + item.width - 12, cy);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#22c55e';
        ctx.font = '800 9px Consolas, ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(item.tag ? `SAFE [${item.tag}]` : 'SAFE', item.x + item.width * 0.5, item.y - 3);
      }

      // Emitter tips
      ctx.fillStyle = isArmed ? '#ff2a5f' : '#22c55e';
      ctx.fillRect(item.x + 3, item.y + 4, 6, item.height - 8);
      ctx.fillRect(item.x + item.width - 9, item.y + 4, 6, item.height - 8);
    }

    _drawSwitchPad(ctx, item) {
      const pulse = 1 + 0.1 * Math.sin(this._animClock * 9 + item.id);
      ctx.translate(item.x, item.y);
      ctx.scale(pulse, pulse);

      ctx.shadowColor = 'rgba(56, 189, 248, 0.8)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = 'rgba(14, 165, 233, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.font = '800 9px Consolas, ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const swText = item.tag
        ? item.tag
        : item.switchAction === 'toggle'
          ? 'FLIP'
          : 'SW';
      ctx.fillText(swText, 0, 0.5);
    }

    _drawBlockade(ctx, item) {
      const isArmed = item.active !== false;
      ctx.fillStyle = '#090d16';
      ctx.fillRect(item.x, item.y, item.width, item.height);

      if (!isArmed) {
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.6)';
        ctx.lineWidth = 2;
        ctx.strokeRect(item.x + 1, item.y + 1, item.width - 2, item.height - 2);
        ctx.fillStyle = '#22c55e';
        ctx.font = '800 10px Consolas, ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ROUTE OPEN', item.x + item.width * 0.5, item.y + 16);
        return;
      }

      // Red/white blockade stripes
      for (let sx = item.x + 4; sx < item.x + item.width - 10; sx += 20) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(sx, item.y + 3, 10, item.height - 6);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(sx + 10, item.y + 3, 6, item.height - 6);
      }

      ctx.strokeStyle = '#ff2a5f';
      ctx.lineWidth = 3;
      ctx.strokeRect(item.x + 1, item.y + 1, item.width - 2, item.height - 2);

      // High-contrast warning pill so blocked roads stand out early
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(item.x + item.width * 0.5 - 46, item.y - 18, 92, 15);
      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(item.x + item.width * 0.5 - 46, item.y - 18, 92, 15);

      ctx.fillStyle = '#fef2f2';
      ctx.font = '900 10px Consolas, ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⛔ BLOCKED', item.x + item.width * 0.5, item.y - 7);
    }

    _drawTrapZone(ctx, item) {
      const isArmed = item.active !== false;
      const pulse = 0.5 + 0.5 * Math.sin(this._animClock * 16 + item.id);

      ctx.fillStyle = isArmed
        ? `rgba(244, 63, 94, ${0.32 + pulse * 0.22})`
        : 'rgba(15, 23, 42, 0.55)';
      this._roundRect(ctx, item.x, item.y, item.width, item.height, 8);
      ctx.fill();

      ctx.strokeStyle = isArmed ? '#fb7185' : 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = isArmed ? 3 : 1.5;
      if (!isArmed) {
        ctx.setLineDash([5, 5]);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Interior electric hazard diagonal cross
      ctx.strokeStyle = isArmed
        ? `rgba(255, 183, 3, ${0.55 + pulse * 0.45})`
        : 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(item.x + 8, item.y + 8);
      ctx.lineTo(item.x + item.width - 8, item.y + item.height - 8);
      ctx.moveTo(item.x + item.width - 8, item.y + 8);
      ctx.lineTo(item.x + 8, item.y + item.height - 8);
      ctx.stroke();

      // High-contrast label pill
      const tagPart = item.tag ? ` [${item.tag}]` : '';
      const label = isArmed ? `⚡ TRAP${tagPart}` : `SAFE${tagPart}`;
      ctx.fillStyle = isArmed ? 'rgba(69, 10, 24, 0.88)' : 'rgba(9, 14, 26, 0.82)';
      ctx.fillRect(item.x + 4, item.y + item.height * 0.5 - 8, item.width - 8, 16);

      ctx.fillStyle = isArmed ? '#ffe4e6' : '#4ade80';
      ctx.font = '900 9px Consolas, ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, item.x + item.width * 0.5, item.y + item.height * 0.5 + 3);
    }

    _roundRect(ctx, x, y, width, height, radius) {
      const r = Math.min(radius, width * 0.5, height * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + width - r, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
      ctx.lineTo(x + width, y + height - radius);
      ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
      ctx.lineTo(x + r, y + height);
      ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  SplitTrack.ObstacleManager = ObstacleManager;
})(window);
