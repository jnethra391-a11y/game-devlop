(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * CollisionSystem provides lightweight AABB overlap detection and
   * entity-vs-obstacle check hooks for the game loop.
   */
  class CollisionSystem {
    /**
     * Checks whether two axis-aligned bounding boxes intersect.
     * @param {{x: number, y: number, width: number, height: number}} a
     * @param {{x: number, y: number, width: number, height: number}} b
     * @returns {boolean}
     */
    rectsOverlap(a, b) {
      if (!a || !b) {
        return false;
      }
      return (
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y
      );
    }

    /**
     * Checks player bounds against active obstacles.
     * @param {SplitTrack.Player} player
     * @param {SplitTrack.ObstacleManager} obstacleManager
     * @returns {{hit: boolean, obstacle: object|null}}
     */
    checkPlayerObstacles(player, obstacleManager) {
      if (!player || !obstacleManager) {
        return { hit: false, obstacle: null };
      }

      const playerBounds = player.getBounds();
      const obstacles = obstacleManager.getActiveBounds();

      for (let i = 0; i < obstacles.length; i += 1) {
        if (this.rectsOverlap(playerBounds, obstacles[i])) {
          return { hit: true, obstacle: obstacles[i] };
        }
      }

      return { hit: false, obstacle: null };
    }
  }

  SplitTrack.CollisionSystem = CollisionSystem;
})(window);
