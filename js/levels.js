(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * LevelRegistry defines independent, deterministic circuit configurations.
   * Level 1: Guided Track Introduction.
   * Level 2: Environmental Challenges with switches, hazard gates, and strict resource caps.
   * Level 3: Speed Challenge with high base speed, shorter decision windows,
   *          danger warnings, intra-level progression, and score multipliers.
   */
  const LEVELS = [
    {
      id: 'track-intro',
      name: 'SECTOR 01 // TRACK INTRO',
      briefing:
        'Steer with ← → / A D (or Touch). Choose ◀ LEFT (Q) or RIGHT (E) ▶ before each split!',
      baseSpeed: 260,
      splitLanesPerSide: 2,
      asphaltColor: '#131b2e',
      shoulderColor: '#1f293d',
      dividerColor: '#334155',
      accentColor: '#00e5ff',
      warningColor: '#ff4d6d',
      rules: {
        timeLimit: 65,
        targetDistance: 1500,
        maxEnergy: 100,
        boostDrainRate: 26,
        energyRegenRate: 12,
        overrideCost: 0,
        lowEnergyPercent: 25,
        lowTimeSeconds: 10,
        lowHealthThreshold: 1,
        decisionBonus: 250,
        collisionPenalty: 80,
        distanceScorePerMeter: 2,
      },
      environmentalConfig: {
        enabled: false,
      },
      obstacleConfig: {
        isGuidedIntro: true,
        safeDistanceMeters: 360,
        introConesDistanceMeters: 820,
        spawnSpacing: 360,
        movingSpeed: 75,
        movingChance: 0.12,
        heavyHazardChance: 0.15,
        rewardDensity: 0.9,
        difficulty: 1,
      },
      trackConfig: {
        branchWidth: 210,
        sequences: [
          {
            id: 'intro-fork-1',
            label: 'INTRO FORK',
            mainLength: 560,
            splitLength: 540,
            branchLength: 560,
            mergeLength: 540,
            halfGap: 80,
          },
          {
            id: 'intro-fork-2',
            label: 'DUAL LANES',
            mainLength: 480,
            splitLength: 500,
            branchLength: 680,
            mergeLength: 500,
            halfGap: 96,
          },
          {
            id: 'intro-fork-3',
            label: 'MERGE PRACTICE',
            mainLength: 440,
            splitLength: 480,
            branchLength: 620,
            mergeLength: 520,
            halfGap: 90,
          },
        ],
      },
    },
    {
      id: 'environmental-challenges',
      name: 'SECTOR 02 // REACTOR OVERPASS',
      briefing:
        'Strict 80 Energy cap! Hit track switches to disarm Laser Gates, or spend 25 Energy with EMP PULSE [F].',
      baseSpeed: 340,
      splitLanesPerSide: 2,
      asphaltColor: '#191825',
      shoulderColor: '#282538',
      dividerColor: '#433d5c',
      accentColor: '#ffb703',
      warningColor: '#fb5607',
      rules: {
        timeLimit: 65,
        targetDistance: 2200,
        maxEnergy: 80,
        boostDrainRate: 32,
        energyRegenRate: 3.5,
        overrideCost: 25,
        lowEnergyPercent: 25,
        lowTimeSeconds: 12,
        lowHealthThreshold: 1,
        decisionBonus: 350,
        collisionPenalty: 150,
        distanceScorePerMeter: 3,
      },
      environmentalConfig: {
        enabled: true,
        switchBonus: 150,
        pulseRangeS: 720,
      },
      speedChallengeConfig: {
        enabled: false,
      },
      obstacleConfig: {
        isGuidedIntro: false,
        spawnSpacing: 255,
        movingSpeed: 135,
        movingChance: 0.38,
        heavyHazardChance: 0.55,
        rewardDensity: 0.85,
        difficulty: 2,
      },
      trackConfig: {
        branchWidth: 192,
        sequences: [
          {
            id: 'reactor-fork-1',
            label: 'REACTOR FORK',
            mainLength: 340,
            splitLength: 380,
            branchLength: 740,
            mergeLength: 420,
            halfGap: 102,
          },
          {
            id: 'reactor-twin-grid',
            label: 'LASER CHASM',
            mainLength: 400,
            splitLength: 480,
            branchLength: 900,
            mergeLength: 360,
            halfGap: 120,
          },
          {
            id: 'reactor-apex-merge',
            label: 'PLASMA MERGE',
            mainLength: 300,
            splitLength: 440,
            branchLength: 560,
            mergeLength: 520,
            halfGap: 94,
          },
        ],
      },
    },
    {
      id: 'speed-challenge',
      name: 'SECTOR 03 // HYPER VELOCITY',
      briefing:
        'Extreme speed! React fast to DANGER warnings before short splits to build score multipliers (up to 4.0x). Wrong branches reset your multiplier!',
      baseSpeed: 430,
      splitLanesPerSide: 2,
      asphaltColor: '#141126',
      shoulderColor: '#251e42',
      dividerColor: '#4c3f73',
      accentColor: '#00f5d4',
      warningColor: '#ff2a5f',
      rules: {
        timeLimit: 55,
        targetDistance: 2800,
        maxEnergy: 100,
        boostDrainRate: 28,
        energyRegenRate: 9,
        overrideCost: 0,
        lowEnergyPercent: 25,
        lowTimeSeconds: 10,
        lowHealthThreshold: 1,
        decisionBonus: 300,
        collisionPenalty: 180,
        wrongDecisionPenalty: 220,
        distanceScorePerMeter: 3,
      },
      environmentalConfig: {
        enabled: false,
      },
      speedChallengeConfig: {
        enabled: true,
        maxSpeedRamp: 1.26,
        steerResponsiveness: 1.32,
        initialMultiplier: 1.0,
        multiplierStep: 0.5,
        maxMultiplier: 4.0,
        dangerBranchesEnabled: true,
      },
      obstacleConfig: {
        isGuidedIntro: false,
        spawnSpacing: 235,
        movingSpeed: 165,
        movingChance: 0.48,
        heavyHazardChance: 0.65,
        rewardDensity: 0.9,
        difficulty: 3,
      },
      trackConfig: {
        branchWidth: 188,
        decisionWindow: 175,
        sequences: [
          {
            id: 'hyper-chicane-1',
            label: 'HYPER SPLIT 1',
            mainLength: 245,
            splitLength: 270,
            branchLength: 520,
            mergeLength: 270,
            halfGap: 98,
            decisionWindow: 175,
            dangerBranch: 'right',
          },
          {
            id: 'hyper-chicane-2',
            label: 'OVERDRIVE FORK',
            mainLength: 225,
            splitLength: 250,
            branchLength: 560,
            mergeLength: 250,
            halfGap: 112,
            decisionWindow: 165,
            dangerBranch: 'left',
          },
          {
            id: 'hyper-chicane-3',
            label: 'APEX SLINGSHOT',
            mainLength: 215,
            splitLength: 260,
            branchLength: 480,
            mergeLength: 260,
            halfGap: 104,
            decisionWindow: 160,
            dangerBranch: 'right',
          },
        ],
      },
    },
  ];

  const LevelRegistry = {
    getAll() {
      return LEVELS.slice();
    },

    getByIndex(index) {
      if (!Number.isInteger(index) || index < 0 || index >= LEVELS.length) {
        return LEVELS[0];
      }
      return LEVELS[index];
    },
  };

  SplitTrack.LevelRegistry = LevelRegistry;
})(window);
