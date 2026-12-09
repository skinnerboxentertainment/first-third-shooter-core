import type { Hud } from './hud.js';

const CSS = `.xp-crosshair { --gap: 6px; position: absolute; left: 50%; top: 50%; width: 0; height: 0; pointer-events: none; }
.xp-crosshair[hidden] { display: none; }
.xp-cross-arm { position: absolute; background: #fff; box-shadow: 0 0 2px rgba(0, 0, 0, 0.9); }
.xp-cross-up, .xp-cross-down { width: 2px; height: 8px; left: -1px; }
.xp-cross-left, .xp-cross-right { width: 8px; height: 2px; top: -1px; }
.xp-cross-up { bottom: var(--gap); } .xp-cross-down { top: var(--gap); }
.xp-cross-left { right: var(--gap); } .xp-cross-right { left: var(--gap); }
.xp-hitmarker { position: absolute; left: -11px; top: -11px; width: 22px; height: 22px; opacity: 0;
  background: linear-gradient(45deg, transparent 44%, currentColor 44%, currentColor 56%, transparent 56%),
    linear-gradient(-45deg, transparent 44%, currentColor 44%, currentColor 56%, transparent 56%);
  -webkit-mask: radial-gradient(circle, transparent 5px, #000 5.5px); mask: radial-gradient(circle, transparent 5px, #000 5.5px);
  color: #fff; filter: drop-shadow(0 0 1px #000); }
.xp-hitmarker[data-kind='hit'] { opacity: 1; }
.xp-hitmarker[data-kind='kill'] { opacity: 1; color: #ff4d4d; transform: scale(1.35); }`;

/** Seconds a hit marker shows; a kill marker shows a little longer. */
const HIT_SECONDS = 0.12;
const KILL_SECONDS = 0.3;

/**
 * Timing for the crosshair's hit marker: `hit` shows it, `update` counts it down. A kill
 * outranks a hit that is still showing.
 */
export class HitMarker {
  private left = 0;
  private kindValue: 'hit' | 'kill' = 'hit';

  hit(kind: 'hit' | 'kill' = 'hit'): void {
    if (kind === 'hit' && this.kindValue === 'kill' && this.left > 0) return;
    this.kindValue = kind;
    this.left = kind === 'kill' ? KILL_SECONDS : HIT_SECONDS;
  }

  update(dt: number): void {
    this.left = Math.max(0, this.left - dt);
  }

  /** What to draw now: nothing, a hit or a kill. */
  get showing(): 'none' | 'hit' | 'kill' {
    return this.left > 0 ? this.kindValue : 'none';
  }
}

export interface Crosshair {
  /** Flashes the hit marker; a kill shows a different one. */
  hit(kind?: 'hit' | 'kill'): void;
  /** Gap from the centre to each arm, in CSS pixels, to show the weapon's spread. */
  setGap(pixels: number): void;
  setVisible(visible: boolean): void;
  /** Counts the hit marker down; call every frame. */
  update(dt: number): void;
}

/**
 * A crosshair in the middle of the screen, drawn in `hud`, with a gap that shows the
 * weapon's spread and a hit marker that flashes on hits.
 */
export function crosshair(hud: Hud): Crosshair {
  if (!document.getElementById('xp-crosshair-styles')) {
    const style = document.createElement('style');
    style.id = 'xp-crosshair-styles';
    style.textContent = CSS;
    document.head.append(style);
  }
  const root = document.createElement('div');
  root.className = 'xp-crosshair';
  for (const arm of ['up', 'down', 'left', 'right']) {
    const span = document.createElement('span');
    span.className = `xp-cross-arm xp-cross-${arm}`;
    root.append(span);
  }
  const marker = document.createElement('div');
  marker.className = 'xp-hitmarker';
  root.append(marker);
  hud.root.append(root);
  const timing = new HitMarker();
  let shown: 'none' | 'hit' | 'kill' = 'none';
  return {
    hit(kind = 'hit') {
      timing.hit(kind);
    },
    setGap(pixels) {
      root.style.setProperty('--gap', `${Math.max(2, Math.round(pixels))}px`);
    },
    setVisible(visible) {
      root.hidden = !visible;
    },
    update(dt) {
      timing.update(dt);
      if (timing.showing === shown) return;
      shown = timing.showing;
      marker.dataset.kind = shown;
    },
  };
}
