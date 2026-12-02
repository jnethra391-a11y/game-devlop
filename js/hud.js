(function (global) {
  'use strict';

  const SplitTrack = (global.SplitTrack = global.SplitTrack || {});

  /**
   * HUD renders arcade telemetry overlays directly on the canvas
   * (sector badge, score, speed, and engine foundation status).
   */
  class HUD {
    constructor() {
      this.score = 0;
      this.speedKmh = 0;
      this.levelName = 'SECTOR 01 // NEON BAY';
    }

    /**
     * Syncs HUD values from the current game state.
     * @param {{score: number, speed: number, levelName: string}} state
     */
    update(state) {
      this.score = Math.floor(state.score || 0);
      this.speedKmh = Math.round((state.speed || 0) * 0.45);
      if (state.levelName) {
        this.levelName = state.levelName;
      }
    }

    /**
     * Draws clean arcade HUD panels without overlapping the top-right audio control.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{mode: string, width: number, height: number}} view
     */
    render(ctx, view) {
      ctx.save();

      // Top-left sector & score telemetry card
      ctx.fillStyle = 'rgba(9, 14, 26, 0.78)';
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.32)';
      ctx.lineWidth = 1;
      this._roundRect(ctx, 16, 16, 250, 62, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#00e5ff';
      ctx.font = '700 11px Consolas, ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(this.levelName, 28, 36);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 20px "Segoe UI", system-ui, sans-serif';
      const formattedScore = String(this.score).padStart(6, '0');
      ctx.fillText(`SCORE  ${formattedScore}`, 28, 62);

      // Bottom-left speed gauge
      const gaugeY = view.height - 64;
      ctx.fillStyle = 'rgba(9, 14, 26, 0.78)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      this._roundRect(ctx, 16, gaugeY, 152, 48, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 10px Consolas, ui-monospace, monospace';
      ctx.fillText('SPEED', 28, gaugeY + 18);

      ctx.fillStyle = '#ffb703';
      ctx.font = '800 18px Consolas, ui-monospace, monospace';
      ctx.fillText(`${String(this.speedKmh).padStart(3, '0')} KM/H`, 28, gaugeY + 38);

      // Ready-state banner when user clicks Start
      if (view.mode === 'READY') {
        const pillW = 300;
        const pillX = (view.width - pillW) * 0.5;
        ctx.fillStyle = 'rgba(9, 14, 26, 0.82)';
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.45)';
        this._roundRect(ctx, pillX, 16, pillW, 34, 999);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 12px Consolas, ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('FOUNDATION ACTIVE // READY FOR GAMEPLAY', view.width * 0.5, 37);
      }

      ctx.restore();
    }

    _roundRect(ctx, x, y, width, height, radius) {
      const r = Math.min(radius, width * 0.5, height * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + width - r, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + r);
      ctx.lineTo(x + width, y + height - r);
      ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
      ctx.lineTo(x + r, y + height);
      ctx.quadraticCurveTo(x, y + height, x, y + height - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  SplitTrack.HUD = HUD;
})(window);
