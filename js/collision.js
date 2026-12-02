(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * CollisionSystem handles pure geometry-based sprite collision detection
   * (rectangle and circle primitives), road-boundary detection, and duplicate
   * collision suppression, completely separate from rendering logic.
   */
  class CollisionSystem {
    constructor() {
      this._hitObstacleIds = new Set();
      this._activeIdsScratch = new Set();
      this._boundaryCooldown = 0;
    }

    /**
     * Resets duplicate-event tracking state (called on race start/restart).
     */
    reset() {
      this._hitObstacleIds.clear();
      this._boundaryCooldown = 0;
    }

    /**
     * Advances internal collision cooldown timers.
     * @param {number} dt Delta time in seconds
     */
    update(dt) {
      if (this._boundaryCooldown > 0) {
        this._boundaryCooldown = Math.max(0, this._boundaryCooldown - dt);
      }
    }

    /**
     * Checks whether two axis-aligned rectangles intersect.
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
     * Checks whether two circles intersect (x, y denote circle center).
     * @param {{x: number, y: number, radius: number}} a
     * @param {{x: number, y: number, radius: number}} b
     * @returns {boolean}
     */
    circlesOverlap(a, b) {
      if (!a || !b) {
        return false;
      }
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const radiusSum = (a.radius || 0) + (b.radius || 0);
      return dx * dx + dy * dy <= radiusSum * radiusSum;
    }

    /**
     * Checks whether an axis-aligned rectangle and a circle intersect.
     * @param {{x: number, y: number, width: number, height: number}} rect
     * @param {{x: number, y: number, radius: number}} circle
     * @returns {boolean}
     */
    rectCircleOverlap(rect, circle) {
      if (!rect || !circle) {
        return false;
      }
      const closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.width));
      const closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.height));
      const dx = circle.x - closestX;
      const dy = circle.y - closestY;
      const r = circle.radius || 0;
      return dx * dx + dy * dy <= r * r;
    }

    /**
     * Polymorphic sprite shape overlap helper supporting 'rect' and 'circle'.
     * @param {object} a
     * @param {object} b
     * @returns {boolean}
     */
    shapesOverlap(a, b) {
      if (!a || !b) {
        return false;
      }
      const typeA = a.type || (typeof a.radius === 'number' ? 'circle' : 'rect');
      const typeB = b.type || (typeof b.radius === 'number' ? 'circle' : 'rect');

      if (typeA === 'circle' && typeB === 'circle') {
        return this.circlesOverlap(a, b);
      }
      if (typeA === 'rect' && typeB === 'circle') {
        return this.rectCircleOverlap(a, b);
      }
      if (typeA === 'circle' && typeB === 'rect') {
        return this.rectCircleOverlap(b, a);
      }
      return this.rectsOverlap(a, b);
    }

    /**
     * Checks player hitbox against active obstacles, suppressing duplicate hits
     * on the same obstacle instance.
     * @param {SplitTrack.Player} player
     * @param {SplitTrack.ObstacleManager} obstacleManager
     * @returns {{hit: boolean, obstacle: object|null, x: number, y: number, damage: number}}
     */
    checkPlayerObstacles(player, obstacleManager) {
      if (!player || !obstacleManager) {
        return { hit: false, obstacle: null, x: 0, y: 0, damage: 0 };
      }

      const playerShape =
        typeof player.getHitbox === 'function'
          ? player.getHitbox()
          : player.getBounds();
      const obstacles = obstacleManager.getActiveBounds();

      // Prune registry entries only when tracked hits exist, reusing scratch Set
      if (this._hitObstacleIds.size > 0) {
        this._activeIdsScratch.clear();
        for (let i = 0; i < obstacles.length; i += 1) {
          if (obstacles[i].id !== undefined) {
            this._activeIdsScratch.add(obstacles[i].id);
          }
        }
        this._hitObstacleIds.forEach((id) => {
          if (!this._activeIdsScratch.has(id)) {
            this._hitObstacleIds.delete(id);
          }
        });
      }

      for (let i = 0; i < obstacles.length; i += 1) {
        const obs = obstacles[i];
        if (obs.category === 'pickup' || obs.active === false) {
          continue;
        }
        const obsId = obs.id !== undefined ? obs.id : obs.ref || i;

        if (obs.hit || this._hitObstacleIds.has(obsId)) {
          continue;
        }

        if (this.shapesOverlap(playerShape, obs)) {
          this._hitObstacleIds.add(obsId);
          if (obs.ref) {
            obs.ref.hit = true;
          }

          const impactX =
            obs.type === 'circle' ? obs.x : obs.x + obs.width * 0.5;
          const impactY =
            obs.type === 'circle' ? obs.y : obs.y + obs.height * 0.5;

          return {
            hit: true,
            obstacle: obs,
            x: impactX,
            y: impactY,
            damage: obs.damage || 1,
          };
        }
      }

      return { hit: false, obstacle: null, x: 0, y: 0, damage: 0 };
    }

    /**
     * Checks player hitbox against collectible pickup rewards, preventing duplicate collection.
     * @param {SplitTrack.Player} player
     * @param {SplitTrack.ObstacleManager} obstacleManager
     * @returns {Array<object>}
     */
    checkPlayerPickups(player, obstacleManager) {
      if (!player || !obstacleManager) {
        return [];
      }

      const playerShape =
        typeof player.getHitbox === 'function'
          ? player.getHitbox()
          : player.getBounds();
      const items = obstacleManager.getActiveBounds();
      const collected = [];

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.category !== 'pickup') {
          continue;
        }
        const itemId = item.id !== undefined ? item.id : item.ref || i;
        if (
          item.hit ||
          (item.ref && item.ref.collected) ||
          this._hitObstacleIds.has(itemId)
        ) {
          continue;
        }

        if (this.shapesOverlap(playerShape, item)) {
          this._hitObstacleIds.add(itemId);
          if (item.ref) {
            item.ref.hit = true;
            item.ref.collected = true;
          }
          const cx = item.type === 'circle' ? item.x : item.x + item.width * 0.5;
          const cy = item.type === 'circle' ? item.y : item.y + item.height * 0.5;
          collected.push({
            id: itemId,
            kind: item.kind,
            x: cx,
            y: cy,
            scoreBonus: item.scoreBonus || 0,
            energyBonus: item.energyBonus || 0,
            healAmount: item.healAmount || 0,
            boostDuration: item.boostDuration || 0,
            targetGroup: item.targetGroup || null,
            alternateGroup: item.alternateGroup || null,
            deactivateGroups: item.deactivateGroups || null,
            activateGroups: item.activateGroups || null,
            toggleGroups: item.toggleGroups || null,
            switchAction: item.switchAction || 'deactivate',
            tag: item.tag || '',
            color: item.color || '#ffb703',
            ref: item.ref,
          });
        }
      }

      return collected;
    }

    /**
     * Detects player collisions against road curb boundaries (either from
     * direct geometric boundary overlap or active steering impact against curbs).
     * Prevents repeated triggers via a boundary cooldown.
     * @param {SplitTrack.Player} player
     * @param {SplitTrack.Track} track
     * @returns {{hit: boolean, side: 'left'|'right'|null, x: number, y: number, damage: number}}
     */
    checkRoadBoundary(player, track) {
      const noHit = { hit: false, side: null, x: 0, y: 0, damage: 0 };
      if (!player || !track) {
        return noHit;
      }

      const pendingImpact =
        typeof player.consumeBoundaryImpact === 'function'
          ? player.consumeBoundaryImpact()
          : null;

      if (this._boundaryCooldown > 0) {
        return noHit;
      }

      const carCenterY = player.y + player.height * 0.5;
      const bounds = track.getRoadBounds(
        carCenterY,
        player.activeBranch === 'main' ? null : player.activeBranch
      );

      let side = null;
      if (player.x < bounds.minX - 0.5) {
        side = 'left';
      } else if (player.x + player.width > bounds.maxX + 0.5) {
        side = 'right';
      } else if (pendingImpact && pendingImpact.hit) {
        side = pendingImpact.side;
      }

      if (!side) {
        return noHit;
      }

      this._boundaryCooldown = 0.45;
      return {
        hit: true,
        side,
        x: side === 'left' ? bounds.minX : bounds.maxX,
        y: carCenterY,
        damage: 1,
      };
    }

    /**
     * Runs obstacle and road boundary checks for the current frame.
     * @param {SplitTrack.Player} player
     * @param {SplitTrack.ObstacleManager} obstacleManager
     * @param {SplitTrack.Track} track
     * @returns {Array<object>}
     */
    detectCollisions(player, obstacleManager, track) {
      const events = [];

      const obstacleHit = this.checkPlayerObstacles(player, obstacleManager);
      if (obstacleHit.hit) {
        events.push({
          type: 'obstacle',
          x: obstacleHit.x,
          y: obstacleHit.y,
          damage: obstacleHit.damage,
          obstacle: obstacleHit.obstacle,
        });
      }

      const boundaryHit = this.checkRoadBoundary(player, track);
      if (boundaryHit.hit) {
        events.push({
          type: 'boundary',
          side: boundaryHit.side,
          x: boundaryHit.x,
          y: boundaryHit.y,
          damage: boundaryHit.damage,
        });
      }

      return events;
    }
  }

  SplitTrack.CollisionSystem = CollisionSystem;
})(window);
