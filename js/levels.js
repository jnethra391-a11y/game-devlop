(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * LevelRegistry defines deterministic circuit configurations.
   * Each level includes a trackConfig with multiple split-and-merge sequences
   * featuring distinct approach, split curve, branch run, and merge distances.
   */
  const LEVELS = [
    {
      id: 'neon-circuit',
      name: 'SECTOR 01 // NEON BAY',
      baseSpeed: 280,
      splitLanesPerSide: 2,
      asphaltColor: '#131b2e',
      shoulderColor: '#1f293d',
      dividerColor: '#334155',
      accentColor: '#00e5ff',
      warningColor: '#ff4d6d',
      rules: {
        timeLimit: 60,
        targetDistance: 2000,
        maxEnergy: 100,
        lowEnergyPercent: 25,
        lowTimeSeconds: 10,
        lowHealthThreshold: 1,
        decisionBonus: 250,
        collisionPenalty: 100,
        distanceScorePerMeter: 2,
      },
      obstacleConfig: {
        spawnSpacing: 330,
        movingSpeed: 95,
        movingChance: 0.2,
        heavyHazardChance: 0.35,
        rewardDensity: 0.8,
        difficulty: 1,
      },
      trackConfig: {
        branchWidth: 200,
        sequences: [
          {
            id: 'neon-fork-alpha',
            label: 'FORK ALPHA',
            mainLength: 460,
            splitLength: 480,
            branchLength: 620,
            mergeLength: 480,
            halfGap: 88,
          },
          {
            id: 'neon-wide-chasm',
            label: 'WIDE CHASM',
            mainLength: 360,
            splitLength: 420,
            branchLength: 840,
            mergeLength: 380,
            halfGap: 114,
          },
          {
            id: 'neon-sweeper',
            label: 'LONG SWEEPER',
            mainLength: 520,
            splitLength: 560,
            branchLength: 460,
            mergeLength: 560,
            halfGap: 96,
          },
        ],
      },
    },
    {
      id: 'amber-expressway',
      name: 'SECTOR 02 // SOLAR OVERPASS',
      baseSpeed: 340,
      splitLanesPerSide: 2,
      asphaltColor: '#191825',
      shoulderColor: '#282538',
      dividerColor: '#433d5c',
      accentColor: '#ffb703',
      warningColor: '#fb5607',
      rules: {
        timeLimit: 75,
        targetDistance: 2800,
        maxEnergy: 120,
        lowEnergyPercent: 25,
        lowTimeSeconds: 12,
        lowHealthThreshold: 1,
        decisionBonus: 350,
        collisionPenalty: 150,
        distanceScorePerMeter: 3,
      },
      obstacleConfig: {
        spawnSpacing: 265,
        movingSpeed: 135,
        movingChance: 0.36,
        heavyHazardChance: 0.55,
        rewardDensity: 0.85,
        difficulty: 2,
      },
      trackConfig: {
        branchWidth: 192,
        sequences: [
          {
            id: 'solar-rapid-split',
            label: 'RAPID FORK',
            mainLength: 340,
            splitLength: 380,
            branchLength: 720,
            mergeLength: 420,
            halfGap: 102,
          },
          {
            id: 'solar-twin-bridge',
            label: 'TWIN BRIDGE',
            mainLength: 420,
            splitLength: 500,
            branchLength: 920,
            mergeLength: 360,
            halfGap: 120,
          },
          {
            id: 'solar-chicane-merge',
            label: 'APEX MERGE',
            mainLength: 300,
            splitLength: 440,
            branchLength: 520,
            mergeLength: 540,
            halfGap: 92,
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
