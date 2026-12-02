(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  const BOOT_STEPS = [
    { progress: 25, label: 'Mounting split-track geometry...' },
    { progress: 55, label: 'Configuring vehicle & collision layers...' },
    { progress: 85, label: 'Initializing audio & HUD subsystems...' },
    { progress: 100, label: 'Ready to launch' },
  ];

  function bootstrap() {
    if (global.__splitTrackBooted) {
      return;
    }
    const GameState = SplitTrack.GameState;
    const canvas = document.getElementById('game-canvas');
    const canvasViewport = document.getElementById('canvas-viewport');

    if (!canvas || !GameState) {
      return;
    }
    global.__splitTrackBooted = true;

    const overlays = {
      [GameState.LOADING]: document.getElementById('loading-screen'),
      [GameState.MAIN_MENU]: document.getElementById('main-menu-screen'),
      [GameState.LEVEL_SELECT]: document.getElementById('level-select-screen'),
      [GameState.SETTINGS]: document.getElementById('settings-screen'),
      [GameState.READY]: document.getElementById('ready-screen'),
      [GameState.PAUSED]: document.getElementById('pause-screen'),
      [GameState.LEVEL_COMPLETE]: document.getElementById('level-complete-screen'),
      [GameState.GAME_OVER]: document.getElementById('game-over-screen'),
    };

    const ui = {
      cabinet: document.getElementById('game-container'),
      loadingBar: document.getElementById('loading-bar'),
      loadingStatus: document.getElementById('loading-status'),
      loadingPercent: document.getElementById('loading-percent'),
      menuProgress: document.getElementById('menu-progress'),
      levelProgressSummary: document.getElementById('level-progress-summary'),
      levelList: document.getElementById('level-list'),
      setAudioBtn: document.getElementById('set-audio-btn'),
      setEngineBtn: document.getElementById('set-engine-btn'),
      setVolumeRange: document.getElementById('set-volume-range'),
      setVolumeVal: document.getElementById('set-volume-val'),
      setShakeBtn: document.getElementById('set-shake-btn'),
      setControlsBtn: document.getElementById('set-controls-btn'),
      setResetProgressBtn: document.getElementById('set-reset-progress-btn'),
      resetConfirmPanel: document.getElementById('reset-confirm-panel'),
      confirmResetBtn: document.getElementById('confirm-reset-btn'),
      cancelResetBtn: document.getElementById('cancel-reset-btn'),
      readyLevelName: document.getElementById('ready-level-name'),
      readyBriefing: document.getElementById('ready-briefing'),
      lcCard: document.getElementById('lc-card'),
      lcBadge: document.getElementById('lc-badge'),
      lcHeading: document.getElementById('lc-heading'),
      lcLevel: document.getElementById('lc-level'),
      lcGrade: document.getElementById('lc-grade'),
      lcPerformance: document.getElementById('lc-performance'),
      lcScore: document.getElementById('lc-score'),
      lcTime: document.getElementById('lc-time'),
      lcDistance: document.getElementById('lc-distance'),
      lcCoins: document.getElementById('lc-coins'),
      nextLevelBtn: document.getElementById('next-level-btn'),
      goReason: document.getElementById('go-reason'),
      goScore: document.getElementById('go-score'),
      goTime: document.getElementById('go-time'),
      pauseBtn: document.getElementById('pause-btn'),
      muteBtn: document.getElementById('mute-toggle'),
      simControls: document.getElementById('sim-controls'),
      touchControls: document.getElementById('touch-controls'),
      touchLeft: document.getElementById('touch-left'),
      touchRight: document.getElementById('touch-right'),
      touchBoost: document.getElementById('touch-boost'),
      routeHudBar: document.getElementById('route-hud-bar'),
      routeLeftBtn: document.getElementById('route-left-btn'),
      routeRightBtn: document.getElementById('route-right-btn'),
      overrideBtn: document.getElementById('override-btn'),
    };

    const hud = new SplitTrack.HUD({
      score: document.getElementById('hud-score'),
      timer: document.getElementById('hud-timer'),
      timerCell: document.getElementById('hud-timer-cell'),
      level: document.getElementById('hud-level'),
      distance: document.getElementById('hud-distance'),
      coins: document.getElementById('hud-coins'),
      multiplier: document.getElementById('hud-multiplier'),
      multiplierCell: document.getElementById('hud-multiplier-cell'),
      route: document.getElementById('hud-route'),
      energyBar: document.getElementById('hud-energy-bar'),
      energyValue: document.getElementById('hud-energy-value'),
      energyCell: document.getElementById('hud-energy-cell'),
      shields: document.getElementById('hud-shields'),
      healthCell: document.getElementById('hud-health-cell'),
      statusPill: document.getElementById('status-pill'),
      routeLeftBtn: ui.routeLeftBtn,
      routeRightBtn: ui.routeRightBtn,
      routeLockChip: document.getElementById('route-lock-chip'),
      overrideBtn: ui.overrideBtn,
      tutorialBanner: document.getElementById('tutorial-banner'),
      tutorialText: document.getElementById('tutorial-text'),
    });

    const activeCanvasPointers = new Map();
    const audio = new SplitTrack.AudioManager();
    let settingsReturnState = GameState.MAIN_MENU;
    let resetConfirmArmed = false;

    const unlockAudioOnGesture = () => {
      audio.unlock();
      if (audio.unlocked) {
        global.removeEventListener('pointerdown', unlockAudioOnGesture);
        global.removeEventListener('keydown', unlockAudioOnGesture);
      }
    };
    global.addEventListener('pointerdown', unlockAudioOnGesture);
    global.addEventListener('keydown', unlockAudioOnGesture);

    const CONTROL_LABELS = {
      auto: 'AUTO',
      touch: 'ALWAYS ON',
      keyboard: 'HIDDEN',
    };

    const syncSettingsUI = (settingsSnapshot) => {
      const cfg = settingsSnapshot || game.settings;
      if (!cfg) {
        return;
      }
      if (ui.setAudioBtn) {
        ui.setAudioBtn.textContent = cfg.muted ? 'OFF' : 'ON';
        ui.setAudioBtn.setAttribute('aria-pressed', String(!cfg.muted));
      }
      if (ui.setEngineBtn) {
        const engOn = cfg.engineEnabled !== false;
        ui.setEngineBtn.textContent = engOn ? 'ON' : 'OFF';
        ui.setEngineBtn.setAttribute('aria-pressed', String(engOn));
      }
      const volPct = Math.round((cfg.volume ?? 0.6) * 100);
      if (ui.setVolumeRange) {
        ui.setVolumeRange.value = String(volPct);
      }
      if (ui.setVolumeVal) {
        ui.setVolumeVal.textContent = `${volPct}%`;
      }
      if (ui.setShakeBtn) {
        ui.setShakeBtn.textContent = cfg.screenShake !== false ? 'ON' : 'OFF';
        ui.setShakeBtn.setAttribute('aria-pressed', String(cfg.screenShake !== false));
      }
      if (ui.setControlsBtn) {
        ui.setControlsBtn.textContent = CONTROL_LABELS[cfg.controlMode] || 'AUTO';
      }
      if (ui.cabinet) {
        ui.cabinet.classList.toggle('controls-touch', cfg.controlMode === 'touch');
        ui.cabinet.classList.toggle('controls-keyboard', cfg.controlMode === 'keyboard');
      }
      if (ui.resetConfirmPanel) {
        ui.resetConfirmPanel.classList.toggle('is-hidden', !resetConfirmArmed);
      }
      if (ui.setResetProgressBtn) {
        ui.setResetProgressBtn.classList.toggle('is-hidden', resetConfirmArmed);
      }
    };

    const renderLevelList = (selectedIndex) => {
      if (!ui.levelList) {
        return;
      }
      const levels = SplitTrack.LevelRegistry.getAll();
      ui.levelList.innerHTML = '';

      if (ui.levelProgressSummary) {
        const snap = game.getSnapshot();
        ui.levelProgressSummary.textContent = `Sectors unlocked: ${snap.highestUnlocked + 1} / ${levels.length} · Cleared: ${snap.completedCount} · Coins: ${snap.totalCoins}`;
      }

      levels.forEach((level, idx) => {
        const prog = game.getLevelProgress(idx);
        const card = document.createElement('button');
        card.type = 'button';
        card.disabled = !prog.unlocked;

        const classes = ['level-card'];
        if (idx === selectedIndex && prog.unlocked) classes.push('is-selected');
        if (prog.completed) classes.push('is-completed');
        if (!prog.unlocked) classes.push('is-locked');
        card.className = classes.join(' ');
        card.dataset.levelIndex = String(idx);
        card.dataset.unlocked = String(prog.unlocked);
        card.dataset.completed = String(prog.completed);

        const topRow = document.createElement('div');
        topRow.className = 'level-card-top';

        const title = document.createElement('span');
        title.className = 'level-card-title';
        title.textContent = level.name;

        const meta = document.createElement('span');
        meta.className = 'level-card-meta';
        meta.textContent = `${Math.round(level.baseSpeed * 0.45)} KM/H`;

        topRow.appendChild(title);
        topRow.appendChild(meta);

        const bottomRow = document.createElement('div');
        bottomRow.className = 'level-card-bottom';

        const statusBadge = document.createElement('span');
        statusBadge.className = prog.completed
          ? 'level-card-status level-card-status--completed'
          : prog.unlocked
            ? 'level-card-status level-card-status--unlocked'
            : 'level-card-status level-card-status--locked';
        statusBadge.textContent = prog.completed
          ? `✓ COMPLETED · RANK ${prog.bestGrade}`
          : prog.unlocked
            ? 'UNLOCKED'
            : '🔒 LOCKED';

        const recordText = document.createElement('span');
        recordText.className = 'level-card-record';
        recordText.textContent = prog.completed
          ? `BEST ${String(prog.bestScore).padStart(6, '0')}`
          : prog.unlocked
            ? `${level.rules.targetDistance} M`
            : `CLEAR LVL ${idx}`;

        bottomRow.appendChild(statusBadge);
        bottomRow.appendChild(recordText);

        card.appendChild(topRow);
        card.appendChild(bottomRow);

        card.addEventListener('click', () => {
          if (game.selectLevel(idx, { enforceUnlock: true })) {
            game.transitionTo(GameState.READY);
          }
        });

        ui.levelList.appendChild(card);
      });
    };

    const syncUIForState = (state, snapshot) => {
      // Show only the overlay mapped to the active state
      Object.keys(overlays).forEach((key) => {
        const el = overlays[key];
        if (el) {
          el.classList.toggle('is-hidden', key !== state);
        }
      });

      // Pause button is only active during PLAYING or PAUSED
      if (ui.pauseBtn) {
        const canPause =
          state === GameState.PLAYING || state === GameState.PAUSED;
        ui.pauseBtn.classList.toggle('is-hidden', !canPause);
        ui.pauseBtn.textContent = state === GameState.PAUSED ? 'RESUME' : 'PAUSE';
        ui.pauseBtn.setAttribute('aria-pressed', String(state === GameState.PAUSED));
      }

      if (ui.simControls) {
        ui.simControls.classList.toggle('is-hidden', state !== GameState.PLAYING);
      }

      if (ui.touchControls) {
        ui.touchControls.classList.toggle('is-hidden', state !== GameState.PLAYING);
      }

      if (ui.routeHudBar) {
        ui.routeHudBar.classList.toggle('is-hidden', state !== GameState.PLAYING);
      }

      if (state !== GameState.PLAYING) {
        activeCanvasPointers.clear();
        [ui.touchLeft, ui.touchRight, ui.touchBoost].forEach((btn) => {
          if (btn) {
            btn.classList.remove('is-active');
          }
        });
      }

      if (state === GameState.MAIN_MENU) {
        if (ui.menuProgress) {
          ui.menuProgress.textContent = `SECTORS UNLOCKED: ${(snapshot.highestUnlocked ?? 0) + 1} / ${snapshot.totalLevels ?? 6} · COINS: ${snapshot.totalCoins ?? 0}`;
        }
      } else if (state === GameState.LEVEL_SELECT) {
        renderLevelList(game.levelIndex);
      } else if (state === GameState.SETTINGS) {
        resetConfirmArmed = false;
        syncSettingsUI(snapshot.settings);
      } else if (state === GameState.READY) {
        if (ui.readyLevelName) {
          ui.readyLevelName.textContent = snapshot.levelName;
        }
        if (ui.readyBriefing) {
          ui.readyBriefing.textContent = snapshot.levelBriefing || '';
          ui.readyBriefing.classList.toggle('is-hidden', !snapshot.levelBriefing);
        }
      } else if (state === GameState.LEVEL_COMPLETE) {
        const isChamp = Boolean(snapshot.isChampionship);
        if (ui.lcCard) {
          ui.lcCard.classList.toggle('overlay-card--championship', isChamp);
        }
        if (ui.lcBadge) {
          ui.lcBadge.textContent = isChamp
            ? 'GRAND CHAMPIONSHIP CLEARED'
            : 'SECTOR CLEARED';
        }
        if (ui.lcHeading) {
          ui.lcHeading.textContent = isChamp
            ? 'CHAMPION CROWNED!'
            : 'LEVEL COMPLETE';
        }
        if (ui.nextLevelBtn) {
          ui.nextLevelBtn.textContent = isChamp
            ? 'NEW TOUR (LVL 1)'
            : 'NEXT LEVEL';
        }
        if (ui.lcLevel) {
          ui.lcLevel.textContent = snapshot.levelName;
        }
        if (ui.lcGrade) {
          ui.lcGrade.textContent = snapshot.performanceGrade || 'A';
        }
        if (ui.lcPerformance) {
          ui.lcPerformance.textContent = snapshot.performanceSummary || 'SECTOR CLEARED';
        }
        if (ui.lcScore) {
          ui.lcScore.textContent = String(Math.floor(snapshot.score)).padStart(6, '0');
        }
        if (ui.lcTime) {
          ui.lcTime.textContent = hud.formatTime(snapshot.elapsedTime);
        }
        if (ui.lcDistance) {
          ui.lcDistance.textContent = `${Math.floor(snapshot.distanceMeters)} M`;
        }
        if (ui.lcCoins) {
          ui.lcCoins.textContent = `${String(snapshot.coins || 0).padStart(3, '0')} · ${snapshot.shields}/${snapshot.maxShields}`;
        }
      } else if (state === GameState.GAME_OVER) {
        if (ui.goReason) {
          ui.goReason.textContent = snapshot.failureReason || 'Run terminated.';
        }
        if (ui.goScore) {
          ui.goScore.textContent = String(Math.floor(snapshot.score)).padStart(6, '0');
        }
        if (ui.goTime) {
          ui.goTime.textContent = hud.formatTime(snapshot.elapsedTime);
        }
      }
    };

    const game = new SplitTrack.Game(canvas, audio, {
      onHudUpdate: (snapshot) => hud.update(snapshot),
      onStateChange: (nextState, _prevState, snapshot) => {
        syncUIForState(nextState, snapshot);
      },
    });

    // Single guarded animation loop
    game.startLoop();
    syncMuteButton();
    syncSettingsUI(game.settings);
    syncUIForState(game.getState(), game.getSnapshot());

    function syncMuteButton() {
      if (!ui.muteBtn) {
        return;
      }
      ui.muteBtn.textContent = audio.muted ? 'AUDIO: OFF' : 'AUDIO: ON';
      ui.muteBtn.setAttribute('aria-pressed', String(audio.muted));
    }

    const bindClick = (id, handler) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('click', handler);
      }
    };

    // Main Menu actions
    bindClick('play-btn', () => {
      if (!game.isLevelUnlocked(game.levelIndex)) {
        game.selectLevel(game.getHighestUnlockedLevel(), { enforceUnlock: true });
      }
      game.transitionTo(GameState.READY);
    });
    bindClick('levels-btn', () => game.transitionTo(GameState.LEVEL_SELECT));
    bindClick('settings-btn', () => {
      settingsReturnState = GameState.MAIN_MENU;
      game.transitionTo(GameState.SETTINGS);
    });

    // Level Select actions
    bindClick('level-back-btn', () => game.transitionTo(GameState.MAIN_MENU));

    // Settings actions
    bindClick('settings-back-btn', () => {
      const target =
        settingsReturnState === GameState.PAUSED
          ? GameState.PAUSED
          : GameState.MAIN_MENU;
      game.transitionTo(target);
    });
    bindClick('set-audio-btn', () => {
      const updated = game.updateSettings({ muted: !game.settings.muted });
      if (!updated.muted) {
        audio.playCue('toggle');
      }
      syncMuteButton();
      syncSettingsUI(updated);
    });
    bindClick('set-engine-btn', () => {
      const updated = game.updateSettings({
        engineEnabled: !(game.settings.engineEnabled !== false),
      });
      if (!updated.muted) {
        audio.playCue('toggle');
      }
      syncSettingsUI(updated);
    });
    if (ui.setVolumeRange) {
      ui.setVolumeRange.addEventListener('input', (e) => {
        const val = Math.max(0, Math.min(1, Number(e.target.value) / 100));
        const updated = game.updateSettings({ volume: val });
        syncSettingsUI(updated);
      });
    }
    bindClick('set-shake-btn', () => {
      const updated = game.updateSettings({
        screenShake: !game.settings.screenShake,
      });
      audio.playCue('toggle');
      syncSettingsUI(updated);
    });
    bindClick('set-controls-btn', () => {
      const order = ['auto', 'touch', 'keyboard'];
      const curIdx = order.indexOf(game.settings.controlMode);
      const nextMode = order[(curIdx + 1) % order.length];
      const updated = game.updateSettings({ controlMode: nextMode });
      audio.playCue('toggle');
      syncSettingsUI(updated);
    });
    bindClick('set-reset-progress-btn', () => {
      resetConfirmArmed = true;
      syncSettingsUI(game.settings);
    });
    bindClick('confirm-reset-btn', () => {
      if (!resetConfirmArmed) {
        return;
      }
      resetConfirmArmed = false;
      game.resetProgress();
      audio.playCue('toggle');
      syncSettingsUI(game.settings);
    });
    bindClick('cancel-reset-btn', () => {
      resetConfirmArmed = false;
      audio.playCue('toggle');
      syncSettingsUI(game.settings);
    });

    // Ready actions (verify sector unlock even if DOM was modified externally)
    bindClick('launch-btn', () => {
      if (!game.isLevelUnlocked(game.levelIndex)) {
        game.selectLevel(game.getHighestUnlockedLevel());
        game.transitionTo(GameState.LEVEL_SELECT);
        return;
      }
      game.transitionTo(GameState.PLAYING);
    });
    bindClick('ready-levels-btn', () => game.transitionTo(GameState.LEVEL_SELECT));

    // Pause / Resume actions
    bindClick('pause-btn', () => game.togglePause());
    bindClick('resume-btn', () => game.transitionTo(GameState.PLAYING));
    bindClick('pause-restart-btn', () => game.transitionTo(GameState.READY));
    bindClick('pause-settings-btn', () => {
      settingsReturnState = GameState.PAUSED;
      game.transitionTo(GameState.SETTINGS);
    });
    bindClick('pause-menu-btn', () => game.transitionTo(GameState.MAIN_MENU));

    // Level Complete actions
    bindClick('next-level-btn', () => game.advanceToNextLevel());
    bindClick('lc-replay-btn', () => game.transitionTo(GameState.READY));
    bindClick('lc-menu-btn', () => game.transitionTo(GameState.MAIN_MENU));

    // Game Over actions
    bindClick('retry-btn', () => game.transitionTo(GameState.READY));
    bindClick('go-levels-btn', () => game.transitionTo(GameState.LEVEL_SELECT));
    bindClick('go-menu-btn', () => game.transitionTo(GameState.MAIN_MENU));

    // Quick test completion / game over triggers during PLAYING
    bindClick('demo-complete-btn', () => game.transitionTo(GameState.LEVEL_COMPLETE));
    bindClick('demo-gameover-btn', () => game.transitionTo(GameState.GAME_OVER));

    // Audio toggle
    if (ui.muteBtn) {
      ui.muteBtn.addEventListener('click', () => {
        const updated = game.updateSettings({ muted: !audio.muted });
        if (!updated.muted) {
          audio.playCue('toggle');
        }
        syncMuteButton();
        syncSettingsUI(updated);
      });
    }

    if (typeof global.ResizeObserver === 'function' && canvasViewport) {
      const observer = new global.ResizeObserver(() => {
        game.resize();
      });
      observer.observe(canvasViewport);
    }

    global.addEventListener('resize', () => {
      game.resize();
    });

    const syncPlayerKeyboardInput = (code, isDown) => {
      if (code === 'ArrowLeft' || code === 'KeyA') {
        game.player.setInput('left', isDown);
        return true;
      }
      if (code === 'ArrowRight' || code === 'KeyD') {
        game.player.setInput('right', isDown);
        return true;
      }
      if (code === 'ArrowUp' || code === 'KeyW') {
        game.player.setInput('boost', isDown);
        return true;
      }
      return false;
    };

    const bindTouchHold = (button, action) => {
      if (!button) {
        return;
      }
      const setActive = (active, event) => {
        if (event) {
          event.preventDefault();
          event.stopPropagation();
        }
        if (game.getState() !== GameState.PLAYING && active) {
          return;
        }
        game.player.setInput(action, active);
        button.classList.toggle('is-active', active);
      };

      button.addEventListener('pointerdown', (e) => setActive(true, e));
      button.addEventListener('pointerup', (e) => setActive(false, e));
      button.addEventListener('pointercancel', (e) => setActive(false, e));
      button.addEventListener('pointerleave', (e) => setActive(false, e));
    };

    bindTouchHold(ui.touchLeft, 'left');
    bindTouchHold(ui.touchRight, 'right');
    bindTouchHold(ui.touchBoost, 'boost');

    if (ui.routeLeftBtn) {
      ui.routeLeftBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        game.selectRoute('left');
      });
    }
    if (ui.routeRightBtn) {
      ui.routeRightBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        game.selectRoute('right');
      });
    }
    if (ui.overrideBtn) {
      ui.overrideBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        game.triggerSwitchOverride();
      });
    }

    // Direct canvas half-screen touch/pointer steering during PLAYING
    const syncCanvasPointerSteer = () => {
      let left = false;
      let right = false;
      activeCanvasPointers.forEach((side) => {
        if (side === 'left') {
          left = true;
        } else if (side === 'right') {
          right = true;
        }
      });
      game.player.setInput('left', left);
      game.player.setInput('right', right);
    };

    const getCanvasSide = (clientX) => {
      const rect = canvas.getBoundingClientRect();
      return clientX < rect.left + rect.width * 0.5 ? 'left' : 'right';
    };

    canvas.addEventListener('pointerdown', (event) => {
      if (game.getState() !== GameState.PLAYING) {
        return;
      }
      activeCanvasPointers.set(event.pointerId, getCanvasSide(event.clientX));
      syncCanvasPointerSteer();
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!activeCanvasPointers.has(event.pointerId)) {
        return;
      }
      if (game.getState() !== GameState.PLAYING) {
        activeCanvasPointers.clear();
        game.player.clearInputs();
        return;
      }
      activeCanvasPointers.set(event.pointerId, getCanvasSide(event.clientX));
      syncCanvasPointerSteer();
    });

    const releaseCanvasPointer = (event) => {
      if (activeCanvasPointers.delete(event.pointerId)) {
        syncCanvasPointerSteer();
      }
    };

    canvas.addEventListener('pointerup', releaseCanvasPointer);
    canvas.addEventListener('pointercancel', releaseCanvasPointer);

    global.addEventListener('blur', () => {
      activeCanvasPointers.clear();
      game.player.clearInputs();
    });

    global.addEventListener('keydown', (event) => {
      const currentState = game.getState();

      if (currentState === GameState.PLAYING) {
        if (syncPlayerKeyboardInput(event.code, true)) {
          event.preventDefault();
          return;
        }
        if (event.code === 'KeyQ' || event.code === 'Digit1') {
          event.preventDefault();
          game.selectRoute('left');
          return;
        }
        if (event.code === 'KeyE' || event.code === 'Digit2') {
          event.preventDefault();
          game.selectRoute('right');
          return;
        }
        if (event.code === 'KeyF') {
          event.preventDefault();
          game.triggerSwitchOverride();
          return;
        }
        if (event.code === 'Space') {
          event.preventDefault();
          game.player.setInput('boost', true);
          return;
        }
      }

      if (event.code === 'Space') {
        if (currentState === GameState.MAIN_MENU) {
          event.preventDefault();
          game.transitionTo(GameState.READY);
        } else if (currentState === GameState.READY) {
          event.preventDefault();
          game.transitionTo(GameState.PLAYING);
        }
      } else if (event.code === 'KeyP' || event.code === 'Escape') {
        if (
          currentState === GameState.PLAYING ||
          currentState === GameState.PAUSED
        ) {
          event.preventDefault();
          game.togglePause();
        } else if (
          event.code === 'Escape' &&
          currentState === GameState.SETTINGS
        ) {
          event.preventDefault();
          game.transitionTo(
            settingsReturnState === GameState.PAUSED
              ? GameState.PAUSED
              : GameState.MAIN_MENU
          );
        } else if (
          event.code === 'Escape' &&
          currentState === GameState.LEVEL_SELECT
        ) {
          event.preventDefault();
          game.transitionTo(GameState.MAIN_MENU);
        }
      } else if (event.code === 'KeyM') {
        const updated = game.updateSettings({ muted: !audio.muted });
        if (!updated.muted) {
          audio.playCue('toggle');
        }
        syncMuteButton();
        syncSettingsUI(updated);
      }
    });

    global.addEventListener('keyup', (event) => {
      syncPlayerKeyboardInput(event.code, false);
      if (event.code === 'Space') {
        game.player.setInput('boost', false);
      }
    });

    // Boot loading sequence -> transitions safely into MAIN_MENU
    let stepIndex = 0;
    const advanceBoot = () => {
      const step = BOOT_STEPS[stepIndex];
      if (!step) {
        game.transitionTo(GameState.MAIN_MENU);
        return;
      }

      if (ui.loadingBar) {
        ui.loadingBar.style.width = `${step.progress}%`;
      }
      if (ui.loadingStatus) {
        ui.loadingStatus.textContent = step.label;
      }
      if (ui.loadingPercent) {
        ui.loadingPercent.textContent = `${step.progress}%`;
      }

      stepIndex += 1;
      global.setTimeout(advanceBoot, stepIndex === BOOT_STEPS.length ? 220 : 180);
    };

    advanceBoot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
