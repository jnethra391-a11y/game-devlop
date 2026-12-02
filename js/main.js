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
    const canvas = document.getElementById('game-canvas');
    const canvasViewport = document.getElementById('canvas-viewport');
    const loadingScreen = document.getElementById('loading-screen');
    const loadingBar = document.getElementById('loading-bar');
    const loadingStatus = document.getElementById('loading-status');
    const loadingPercent = document.getElementById('loading-percent');
    const titleScreen = document.getElementById('title-screen');
    const startBtn = document.getElementById('start-btn');
    const muteBtn = document.getElementById('mute-toggle');

    if (!canvas) {
      return;
    }

    const hud = new SplitTrack.HUD({
      score: document.getElementById('hud-score'),
      timer: document.getElementById('hud-timer'),
      level: document.getElementById('hud-level'),
      energyBar: document.getElementById('hud-energy-bar'),
      energyValue: document.getElementById('hud-energy-value'),
      shields: document.getElementById('hud-shields'),
      statusPill: document.getElementById('status-pill'),
    });

    const audio = new SplitTrack.AudioManager();
    const game = new SplitTrack.Game(canvas, audio, {
      onHudUpdate: (state) => hud.update(state),
    });
    game.startLoop();

    const syncMuteButton = () => {
      if (!muteBtn) {
        return;
      }
      muteBtn.textContent = audio.muted ? 'AUDIO: OFF' : 'AUDIO: ON';
      muteBtn.setAttribute('aria-pressed', String(audio.muted));
    };

    const startRacingView = () => {
      if (game.mode !== 'TITLE') {
        return;
      }
      if (titleScreen) {
        titleScreen.classList.add('is-hidden');
      }
      game.enterReadyState();
    };

    if (startBtn) {
      startBtn.addEventListener('click', startRacingView);
    }

    if (muteBtn) {
      muteBtn.addEventListener('click', () => {
        audio.toggleMute();
        if (!audio.muted) {
          audio.playCue('toggle');
        }
        syncMuteButton();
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

    global.addEventListener('keydown', (event) => {
      if (event.code === 'Space' && game.mode === 'TITLE') {
        event.preventDefault();
        startRacingView();
      } else if (event.code === 'KeyM') {
        audio.toggleMute();
        if (!audio.muted) {
          audio.playCue('toggle');
        }
        syncMuteButton();
      }
    });

    // Run smooth startup loading sequence
    let stepIndex = 0;
    const advanceBoot = () => {
      const step = BOOT_STEPS[stepIndex];
      if (!step) {
        if (loadingScreen) {
          loadingScreen.classList.add('is-hidden');
        }
        if (titleScreen) {
          titleScreen.classList.remove('is-hidden');
        }
        game.enterTitle();
        return;
      }

      if (loadingBar) {
        loadingBar.style.width = `${step.progress}%`;
      }
      if (loadingStatus) {
        loadingStatus.textContent = step.label;
      }
      if (loadingPercent) {
        loadingPercent.textContent = `${step.progress}%`;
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
