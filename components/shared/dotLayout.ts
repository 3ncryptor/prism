/** Places one dot per student in columns, group beside group. The numbers are units of the drawing, not pixels. */

export const FIELD = { width: 1000, height: 84 } as const;
/** More dots than this are too many to draw, so a bar takes over. */
export const MAX_DOTS = 1000;

const GAP = 20;
/** Room for the name of a group above its dots. */
const MIN_GROUP = 104;
const STEP = { largest: 13, smallest: 4, by: 0.5 } as const;
const RADIUS = 0.37;

export interface PlacedDot {
  group: number;
  x: number;
  y: number;
}

export interface DotLayout {
  radius: number;
  /** Only as high as the largest group needs. */
  height: number;
  /** The left edge of each group. */
  lefts: number[];
  dots: PlacedDot[];
}

const rowsAt = (step: number) => Math.floor(FIELD.height / step);
const widthAt = (step: number, size: number) => Math.max(Math.ceil(size / rowsAt(step)) * step, MIN_GROUP);

/** The largest dots with which every group fits. */
function findStep(sizes: number[]): number {
  for (let step: number = STEP.largest; step > STEP.smallest; step -= STEP.by) {
    const width = sizes.reduce((sum, size) => sum + widthAt(step, size) + GAP, -GAP);
    if (width <= FIELD.width) return step;
  }
  return STEP.smallest;
}

export function layoutDots(sizes: number[]): DotLayout {
  const step = findStep(sizes);
  const rows = rowsAt(step);
  const lefts = sizes.map((_, group) => sizes.slice(0, group).reduce((sum, size) => sum + widthAt(step, size) + GAP, 0));
  const dots = sizes.flatMap((size, group) =>
    Array.from({ length: size }, (_, n) => ({
      group,
      x: lefts[group] + Math.floor(n / rows) * step + step / 2,
      y: (n % rows) * step + step / 2,
    })),
  );
  const height = Math.min(rows, Math.max(...sizes, 1)) * step;
  return { radius: step * RADIUS, height, lefts, dots };
}
