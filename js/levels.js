(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * LevelRegistry defines deterministic circuit configurations.
   * Level 1 serves as a guided Track Introduction teaching steering,
   * left/right route selection, merging, and basic obstacle avoidance.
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
        lowEnergyPercent: 25,
        lowTimeSeconds: 10,
        lowHealthThreshold: 1,
        decisionBonus: 250,
        collisionPenalty: 80,
        distanceScorePerMeter: 2,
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
      id: 'amber-expressway',
      name: 'SECTOR 02 // SOLAR OVERPASS',
      briefing:
        'High-speed overpass with tight splits, moving patrols, and rapid merges.',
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
        isGuidedIntro: false,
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
