/** The even sums a chart is measured by, from the lowest to the highest: "0, 10, 20, 30". Counted from zero, unless all of it lies well above. */
export function scaleOf(amounts: number[]): number[] {
  let [low, high] = [Math.min(...amounts), Math.max(...amounts)];
  if (low > 0 && low < high * 0.5) low = 0;
  if (high < 0 && high > low * 0.5) high = 0;
  // Nothing changed: the line lies between zero and the sum above it.
  if (low === high) [low, high] = [Math.min(low, 0), Math.max(high, 0)];
  if (low === high) return [0, 1];
  const rough = (high - low) / 3;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, Math.round(ten * [1, 2, 2.5, 5, 10].find((size) => size * ten >= rough * 0.999)!));
  const first = Math.floor(low / step);
  return Array.from({ length: Math.ceil(high / step) - first + 1 }, (_, i) => (first + i) * step);
}

/** A soft line through points at equal distances. It never swings past them, so it shows no sum that was not there (Fritsch and Carlson). */
export function smooth(points: [x: number, y: number][]): string {
  const at = (x: number, y: number) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i]![1]) / (x - points[i]![0]));
  const tangents = points.map((_, i) => {
    const [before, after] = [slopes[i - 1], slopes[i]];
    if (before === undefined || after === undefined) return before ?? after ?? 0;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return points.map(([x, y], i) => {
    if (!i) return `M${at(x, y)}`;
    const [fromX, fromY] = points[i - 1]!;
    const third = (x - fromX) / 3;
    return `C${at(fromX + third, fromY + tangents[i - 1]! * third)} ${at(x - third, y - tangents[i]! * third)} ${at(x, y)}`;
  }).join('');
}
