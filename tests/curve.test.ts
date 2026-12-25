import { describe, expect, it } from 'vitest';
import { scaleOf, smooth } from '../src/lib/curve';

describe('the line of the balance', () => {
  it('is measured by even sums that hold all of it', () => {
    expect(scaleOf([16, 26])).toEqual([15, 20, 25, 30]);
    expect(scaleOf([10, 26])).toEqual([0, 10, 20, 30]);
    expect(scaleOf([100, 104])).toEqual([100, 102, 104]);
    expect(scaleOf([-5, 12])).toEqual([-10, 0, 10, 20]);
    expect(scaleOf([0, 0])).toEqual([0, 1]);
    for (const amounts of [[7, 7], [-7, -7], [1, 2], [1_648_000_000, 2_578_200_026], [-3e12, -2.9e12], [0, 1]]) {
      const scale = scaleOf(amounts);
      expect(scale[0]).toBeLessThanOrEqual(Math.min(...amounts));
      expect(scale.at(-1)).toBeGreaterThanOrEqual(Math.max(...amounts));
      expect(scale.length).toBeLessThanOrEqual(6);
      expect(new Set(scale).size).toBe(scale.length);
    }
  });
  it('never swings past the sums it goes through', () => {
    const heights = [50, 50, 10, 12, 80, 80, 30];
    const numbers = smooth(heights.map((y, x) => [x * 10, y])).match(/-?[\d.]+/g)!.map(Number);
    const ys = numbers.filter((_, i) => i % 2);
    // After the first point, each part has two handles and an end; the handles stay between the two ends.
    for (let i = 1; i < heights.length; i++) {
      const [low, high] = [Math.min(heights[i - 1]!, heights[i]!), Math.max(heights[i - 1]!, heights[i]!)];
      for (const y of ys.slice(1 + (i - 1) * 3, 1 + i * 3)) { expect(y).toBeGreaterThanOrEqual(low - 0.01); expect(y).toBeLessThanOrEqual(high + 0.01); }
    }
  });
});
