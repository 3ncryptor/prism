import { FIELD, layoutDots, SMALL_FIELD } from "@/components/shared/dotLayout";

test("a season of 500 students fits, with one dot each", () => {
  const { dots, radius } = layoutDots([14, 22, 26, 0, 9, 429]);
  expect(dots).toHaveLength(500);
  expect(Math.max(...dots.map(({ x }) => x)) + radius).toBeLessThanOrEqual(FIELD.width);
  expect(Math.max(...dots.map(({ y }) => y)) + radius).toBeLessThanOrEqual(FIELD.height);
});

test("groups never overlap, and an empty one keeps room for its name", () => {
  const { dots, lefts, radius } = layoutDots([200, 0, 300]);
  const right = Math.max(...dots.filter(({ group }) => group === 0).map(({ x }) => x + radius));
  expect(right).toBeLessThan(lefts[1]);
  expect(lefts[2] - lefts[1]).toBeGreaterThan(100);
});

test("500 students fit into the small field too", () => {
  const { dots, radius } = layoutDots([462, 38], SMALL_FIELD);
  expect(Math.max(...dots.map(({ x }) => x)) + radius).toBeLessThanOrEqual(SMALL_FIELD.width);
  expect(Math.max(...dots.map(({ y }) => y)) + radius).toBeLessThanOrEqual(SMALL_FIELD.height);
});

test("a few students leave no empty band below them", () => {
  expect(layoutDots([3, 1]).height).toBeLessThan(FIELD.height / 2);
});

test("a thousand dots, the most that are drawn, still fit", () => {
  const { dots, radius } = layoutDots([200, 200, 200, 200, 100, 100]);
  expect(Math.max(...dots.map(({ x }) => x)) + radius).toBeLessThanOrEqual(FIELD.width);
});
