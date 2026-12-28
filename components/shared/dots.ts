/** Fields of dots, one per student, drawn as one path so that a thousand of them stay light. */

const PER_ROW = 40;
const STEP = 10;
/** The empty space after each ten dots, which makes them easy to count. */
const GAP = 8;
/** More dots than this are too many to count or to draw, so a bar takes over. */
export const MAX_DOTS = 1000;

export const DOT_FIELD_WIDTH = PER_ROW * STEP + 3 * GAP;
export const dotFieldHeight = (total: number) => Math.ceil(total / PER_ROW) * STEP;

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** The dots from place `from` up to, but without, place `to`. */
export function drawDots(from: number, to: number, radius: number): string {
  return Array.from({ length: to - from }, (_, n) => {
    const column = (from + n) % PER_ROW;
    const row = Math.floor((from + n) / PER_ROW);
    return circle(column * STEP + Math.floor(column / 10) * GAP + STEP / 2, row * STEP + STEP / 2, radius);
  }).join("");
}
