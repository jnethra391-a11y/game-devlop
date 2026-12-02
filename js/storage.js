(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const SAVE_KEY = 'splittrack_save_v1';
  const BACKUP_KEY = 'splittrack_save_backup_v1';
  const LEGACY_PROGRESS_KEY = 'splittrack_progress_v1';
  const LEGACY_SETTINGS_KEY = 'splittrack_settings_v1';
  const SAVE_VERSION = 1;
  const SIGNATURE_SALT = 'splittrack-arcade-integrity-v1';
  const GRADE_ORDER = Object.freeze({ S: 4, A: 3, B: 2, C: 1 });
  const VALID_CONTROL_MODES = Object.freeze(['auto', 'touch', 'keyboard']);

  /**
   * StorageManager manages persistent player progression, level unlocks,
   * best scores, total coins, and audio/player settings via browser localStorage,
   * with corruption recovery, backup redundancy, and anti-tamper unlock guards.
   */
  class StorageManager {
    /**
     * @param {{levelCount?: number, storage?: Storage, saveKey?: string, backupKey?: string}} [options]
     */
    constructor(options = {}) {
      const registryCount =
        SplitTrack.LevelRegistry &&
        typeof SplitTrack.LevelRegistry.getAll === 'function'
          ? SplitTrack.LevelRegistry.getAll().length
          : 6;

      this.levelCount = Math.max(
        1,
        Math.round(Number(options.levelCount) || registryCount || 6)
      );
      this.saveKey = options.saveKey || SAVE_KEY;
      this.backupKey = options.backupKey || BACKUP_KEY;
      this._storage = options.storage !== undefined ? options.storage : this._resolveStorage();
      this.lastLoadStatus = 'fresh';
      this.data = this._createDefaults();

      this.load();
    }

    _resolveStorage() {
      try {
        return global.localStorage || null;
      } catch (_e) {
        return null;
      }
    }

    _createDefaults() {
      return {
        version: SAVE_VERSION,
        progression: {
          highestUnlocked: 0,
          completed: {},
          totalCoins: 0,
        },
        settings: {
          screenShake: true,
          controlMode: 'auto',
        },
        sound: {
          muted: false,
          engineEnabled: true,
          volume: 0.6,
        },
        signature: '',
      };
    }

    /**
     * Deterministic integrity hash over critical progression fields so direct
     * UI or casual JSON tampering fails validation safely.
     */
    _computeSignature(progression) {
      const completedKeys = Object.keys(progression.completed || {})
        .map((k) => Number(k))
        .filter((n) => Number.isInteger(n) && n >= 0 && n < this.levelCount)
        .sort((a, b) => a - b);

      const parts = [
        SIGNATURE_SALT,
        `u:${progression.highestUnlocked}`,
        `c:${progression.totalCoins}`,
        ...completedKeys.map((idx) => {
          const rec = progression.completed[idx];
          return `${idx}:${rec.bestScore}:${rec.bestGrade}:${rec.completed ? 1 : 0}`;
        }),
      ];
      const payload = parts.join('|');
      let hash = 2166136261;
      for (let i = 0; i < payload.length; i += 1) {
        hash ^= payload.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return (hash >>> 0).toString(16).padStart(8, '0');
    }

    _normalizeVolume(rawVal, fallback = 0.6) {
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
        return fallback;
      }
      return Math.max(0, Math.min(1, Math.round(rawVal * 100) / 100));
    }

    _sanitizeNonNegInt(val, fallback = 0) {
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0) {
        return fallback;
      }
      return Math.floor(n);
    }

    /**
     * Validates and sanitizes raw parsed save data, deriving unlock progression
     * strictly from verified completed prerequisites.
     */
    _parseAndValidate(rawJson, requireSignature = true) {
      if (typeof rawJson !== 'string' || !rawJson.trim()) {
        return null;
      }
      let parsed;
      try {
        parsed = JSON.parse(rawJson);
      } catch (_e) {
        return null;
      }

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return null;
      }

      const rawProg = parsed.progression && typeof parsed.progression === 'object' ? parsed.progression : {};
      const rawComp = rawProg.completed && typeof rawProg.completed === 'object' ? rawProg.completed : {};
      const sanitizedCompleted = {};

      for (let i = 0; i < this.levelCount; i += 1) {
        const entry = rawComp[i] || rawComp[String(i)];
        if (!entry || typeof entry !== 'object') {
          continue;
        }
        const gradeRaw = entry.bestGrade || entry.grade;
        const bestGrade = Object.prototype.hasOwnProperty.call(GRADE_ORDER, gradeRaw)
          ? gradeRaw
          : 'C';
        const bestScore = this._sanitizeNonNegInt(entry.bestScore, 0);
        const bestTime =
          typeof entry.bestTime === 'number' && Number.isFinite(entry.bestTime) && entry.bestTime > 0
            ? Math.round(entry.bestTime * 10) / 10
            : null;
        const completed = entry.completed !== false;

        if (completed) {
          sanitizedCompleted[i] = {
            completed: true,
            bestScore,
            bestGrade,
            bestTime,
          };
        }
      }

      // Compute sequential highestUnlocked solely from completed prerequisites (0..N)
      let sequentialUnlocked = 0;
      while (
        sequentialUnlocked < this.levelCount - 1 &&
        sanitizedCompleted[sequentialUnlocked] &&
        sanitizedCompleted[sequentialUnlocked].completed
      ) {
        sequentialUnlocked += 1;
      }

      const totalCoins = this._sanitizeNonNegInt(rawProg.totalCoins, 0);
      const claimedHighest = this._sanitizeNonNegInt(rawProg.highestUnlocked, 0);

      const candidateProg = {
        highestUnlocked: Math.min(sequentialUnlocked, claimedHighest),
        completed: sanitizedCompleted,
        totalCoins,
      };

      if (requireSignature) {
        const expected = this._computeSignature(candidateProg);
        // Reject if stored signature mismatches or claimed unlock exceeds sequential completion
        if (parsed.signature !== expected || claimedHighest > sequentialUnlocked) {
          return null;
        }
      }

      candidateProg.highestUnlocked = sequentialUnlocked;

      const rawSettings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
      const rawSound = parsed.sound && typeof parsed.sound === 'object' ? parsed.sound : {};

      return {
        version: SAVE_VERSION,
        progression: candidateProg,
        settings: {
          screenShake: rawSettings.screenShake !== false,
          controlMode: VALID_CONTROL_MODES.includes(rawSettings.controlMode)
            ? rawSettings.controlMode
            : 'auto',
        },
        sound: {
          muted: Boolean(rawSound.muted),
          engineEnabled: rawSound.engineEnabled !== false,
          volume: this._normalizeVolume(rawSound.volume, 0.6),
        },
        signature: this._computeSignature(candidateProg),
      };
    }

    _readRaw(key) {
      if (!this._storage) {
        return null;
      }
      try {
        return this._storage.getItem(key);
      } catch (_e) {
        return null;
      }
    }

    _writeRaw(key, value) {
      if (!this._storage) {
        return false;
      }
      try {
        this._storage.setItem(key, value);
        return true;
      } catch (_e) {
        return false;
      }
    }

    _migrateLegacyIfNeeded() {
      const legacyProgRaw = this._readRaw(LEGACY_PROGRESS_KEY);
      const legacySetRaw = this._readRaw(LEGACY_SETTINGS_KEY);
      if (!legacyProgRaw && !legacySetRaw) {
        return null;
      }

      const migrated = this._createDefaults();
      try {
        if (legacyProgRaw) {
          const lp = JSON.parse(legacyProgRaw);
          if (lp && lp.completed && typeof lp.completed === 'object') {
            for (let i = 0; i < this.levelCount; i += 1) {
              const rec = lp.completed[i];
              if (rec && typeof rec === 'object') {
                migrated.progression.completed[i] = {
                  completed: true,
                  bestScore: this._sanitizeNonNegInt(rec.bestScore, 0),
                  bestGrade: Object.prototype.hasOwnProperty.call(GRADE_ORDER, rec.grade)
                    ? rec.grade
                    : 'C',
                  bestTime: null,
                };
              }
            }
          }
          let seqMax = 0;
          while (
            seqMax < this.levelCount - 1 &&
            migrated.progression.completed[seqMax]
          ) {
            seqMax += 1;
          }
          migrated.progression.highestUnlocked = seqMax;
        }
        if (legacySetRaw) {
          const ls = JSON.parse(legacySetRaw);
          if (ls && typeof ls === 'object') {
            migrated.settings.screenShake = ls.screenShake !== false;
            if (VALID_CONTROL_MODES.includes(ls.controlMode)) {
              migrated.settings.controlMode = ls.controlMode;
            }
            migrated.sound.muted = Boolean(ls.muted);
            migrated.sound.engineEnabled = ls.engineEnabled !== false;
            migrated.sound.volume = this._normalizeVolume(ls.volume, 0.6);
          }
        }
        migrated.signature = this._computeSignature(migrated.progression);
        return migrated;
      } catch (_e) {
        return null;
      }
    }

    /**
     * Loads and verifies saved data, recovering automatically from backup if
     * the primary save is corrupted or tampered with.
     */
    load() {
      const primaryRaw = this._readRaw(this.saveKey);
      const primaryValid = this._parseAndValidate(primaryRaw, true);
      if (primaryValid) {
        this.data = primaryValid;
        this.lastLoadStatus = 'loaded';
        return this.getSnapshot();
      }

      const backupRaw = this._readRaw(this.backupKey);
      const backupValid = this._parseAndValidate(backupRaw, true);
      if (backupValid) {
        this.data = backupValid;
        this.lastLoadStatus = 'recovered_from_backup';
        this.save({ skipMonotonicMerge: true });
        return this.getSnapshot();
      }

      if (!primaryRaw && !backupRaw) {
        const migrated = this._migrateLegacyIfNeeded();
        if (migrated) {
          this.data = migrated;
          this.lastLoadStatus = 'migrated';
          this.save({ skipMonotonicMerge: true });
          return this.getSnapshot();
        }
        this.data = this._createDefaults();
        this.lastLoadStatus = 'fresh';
        return this.getSnapshot();
      }

      // Corrupt/tampered primary + no valid backup: stay safe on defaults in memory
      // without silently overwriting potentially recoverable storage keys
      this.data = this._createDefaults();
      this.lastLoadStatus = 'fallback_corrupt';
      return this.getSnapshot();
    }

    /**
     * Persists verified data to both primary and backup keys while guarding
     * against accidental progress regression unless skipMonotonicMerge is set.
     */
    save(options = {}) {
      if (!options.skipMonotonicMerge) {
        const onDisk =
          this._parseAndValidate(this._readRaw(this.saveKey), true) ||
          this._parseAndValidate(this._readRaw(this.backupKey), true);
        if (onDisk) {
          this.data.progression.totalCoins = Math.max(
            this.data.progression.totalCoins,
            onDisk.progression.totalCoins
          );
          for (let i = 0; i < this.levelCount; i += 1) {
            const diskRec = onDisk.progression.completed[i];
            const memRec = this.data.progression.completed[i];
            if (diskRec && !memRec) {
              this.data.progression.completed[i] = { ...diskRec };
            } else if (diskRec && memRec) {
              memRec.bestScore = Math.max(memRec.bestScore, diskRec.bestScore);
              if (
                (GRADE_ORDER[diskRec.bestGrade] || 0) >
                (GRADE_ORDER[memRec.bestGrade] || 0)
              ) {
                memRec.bestGrade = diskRec.bestGrade;
              }
            }
          }
        }
      }

      // Always recompute sequential unlock strictly from completed prerequisites
      let seqMax = 0;
      while (
        seqMax < this.levelCount - 1 &&
        this.data.progression.completed[seqMax] &&
        this.data.progression.completed[seqMax].completed
      ) {
        seqMax += 1;
      }
      this.data.progression.highestUnlocked = seqMax;
      this.data.signature = this._computeSignature(this.data.progression);

      const serialized = JSON.stringify(this.data);
      const okPrimary = this._writeRaw(this.saveKey, serialized);
      this._writeRaw(this.backupKey, serialized);
      return okPrimary;
    }

    /**
     * Returns whether level index is genuinely unlocked based on completed prerequisites.
     */
    isLevelUnlocked(index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.levelCount) {
        return false;
      }
      if (index === 0) {
        return true;
      }
      for (let i = 0; i < index; i += 1) {
        if (!this.isLevelCompleted(i)) {
          return false;
        }
      }
      return index <= this.data.progression.highestUnlocked;
    }

    isLevelCompleted(index) {
      const rec = this.data.progression.completed[index];
      return Boolean(rec && rec.completed);
    }

    getLevelRecord(index) {
      const rec = this.data.progression.completed[index] || null;
      return {
        index,
        unlocked: this.isLevelUnlocked(index),
        completed: Boolean(rec && rec.completed),
        bestScore: rec ? rec.bestScore : 0,
        bestGrade: rec ? rec.bestGrade : null,
        bestTime: rec ? rec.bestTime : null,
      };
    }

    /**
     * Automatically saves completion status, best score/rank, next level unlock,
     * and cumulative coins after a level completion.
     */
    recordLevelCompletion({ levelIndex, score = 0, grade = 'C', elapsedTime = 0, coinsEarned = 0 }) {
      if (!Number.isInteger(levelIndex) || levelIndex < 0 || levelIndex >= this.levelCount) {
        return false;
      }

      const safeScore = this._sanitizeNonNegInt(score, 0);
      const safeCoins = this._sanitizeNonNegInt(coinsEarned, 0);
      const safeGrade = Object.prototype.hasOwnProperty.call(GRADE_ORDER, grade)
        ? grade
        : 'C';
      const safeTime =
        typeof elapsedTime === 'number' && Number.isFinite(elapsedTime) && elapsedTime > 0
          ? Math.round(elapsedTime * 10) / 10
          : null;

      const existing = this.data.progression.completed[levelIndex];
      const bestGrade =
        existing && (GRADE_ORDER[existing.bestGrade] || 0) > (GRADE_ORDER[safeGrade] || 0)
          ? existing.bestGrade
          : safeGrade;
      const bestScore = existing ? Math.max(existing.bestScore, safeScore) : safeScore;
      const bestTime =
        existing && existing.bestTime !== null && safeTime !== null
          ? Math.min(existing.bestTime, safeTime)
          : safeTime || (existing ? existing.bestTime : null);

      this.data.progression.completed[levelIndex] = {
        completed: true,
        bestScore,
        bestGrade,
        bestTime,
      };
      this.data.progression.totalCoins += safeCoins;

      return this.save();
    }

    /**
     * Banks coins earned during a run without marking the level complete.
     */
    recordCoinsEarned(coinsEarned) {
      const safeCoins = this._sanitizeNonNegInt(coinsEarned, 0);
      if (safeCoins <= 0) {
        return false;
      }
      this.data.progression.totalCoins += safeCoins;
      return this.save();
    }

    getSettings() {
      return {
        screenShake: this.data.settings.screenShake,
        controlMode: this.data.settings.controlMode,
        muted: this.data.sound.muted,
        engineEnabled: this.data.sound.engineEnabled,
        volume: this.data.sound.volume,
      };
    }

    updateSettings(patch = {}) {
      if (typeof patch.screenShake === 'boolean') {
        this.data.settings.screenShake = patch.screenShake;
      }
      if (VALID_CONTROL_MODES.includes(patch.controlMode)) {
        this.data.settings.controlMode = patch.controlMode;
      }
      if (typeof patch.muted === 'boolean') {
        this.data.sound.muted = patch.muted;
      }
      if (typeof patch.engineEnabled === 'boolean') {
        this.data.sound.engineEnabled = patch.engineEnabled;
      }
      if (typeof patch.volume === 'number' && Number.isFinite(patch.volume)) {
        this.data.sound.volume = this._normalizeVolume(patch.volume, this.data.sound.volume);
      }

      this.save({ skipMonotonicMerge: false });
      return this.getSettings();
    }

    /**
     * Explicitly resets career progression (highestUnlocked, completed levels,
     * best scores, and totalCoins) while preserving player & sound settings.
     */
    resetProgress() {
      this.data.progression = {
        highestUnlocked: 0,
        completed: {},
        totalCoins: 0,
      };
      return this.save({ skipMonotonicMerge: true });
    }

    getSnapshot() {
      return {
        highestUnlocked: this.data.progression.highestUnlocked,
        totalCoins: this.data.progression.totalCoins,
        completedCount: Object.keys(this.data.progression.completed).length,
        totalLevels: this.levelCount,
        settings: this.getSettings(),
        loadStatus: this.lastLoadStatus,
      };
    }
  }

  SplitTrack.StorageManager = StorageManager;
})(window);
