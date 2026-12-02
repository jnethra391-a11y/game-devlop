(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * Foundational level/circuit configurations for Split Track Racing.
   * Each entry defines visual palette, baseline scroll speed, and track layout parameters.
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
