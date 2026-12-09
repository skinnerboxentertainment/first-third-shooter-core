/**
 * Frame-time statistics over a sliding window, for the `?debug` readout: average frames
 * per second and the slowest frame, so stutter shows even when the average looks fine.
 */
export class FrameStats {
  private readonly window: number;
  private readonly times: number[] = [];
  private total = 0;

  /** `window` is how many frames to average over. Default 60. */
  constructor(window = 60) {
    this.window = Math.max(1, window);
  }

  /** Records one frame's duration in seconds. */
  add(seconds: number): void {
    if (!(seconds > 0)) return;
    this.times.push(seconds);
    this.total += seconds;
    if (this.times.length > this.window) this.total -= this.times.shift() ?? 0;
  }

  get fps(): number {
    return this.total > 0 ? this.times.length / this.total : 0;
  }

  /** Slowest frame in the window, in milliseconds. */
  get worstMs(): number {
    return this.times.length ? Math.max(...this.times) * 1000 : 0;
  }

  /** Average frame time in milliseconds. */
  get averageMs(): number {
    return this.times.length ? (this.total / this.times.length) * 1000 : 0;
  }
}

/** One line per figure for the `?debug` readout. */
export function perfText(stats: FrameStats, info: { calls: number; triangles: number }, pixelRatio: number): string {
  return [
    `${stats.fps.toFixed(0)} fps  ${stats.averageMs.toFixed(1)} ms avg  ${stats.worstMs.toFixed(1)} ms worst`,
    `${info.calls} draws  ${(info.triangles / 1000).toFixed(1)}k tris  ${pixelRatio.toFixed(2)}x px`,
  ].join('\n');
}
