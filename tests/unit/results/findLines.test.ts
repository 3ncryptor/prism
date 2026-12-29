import { findLines } from "@/lib/files/findLines";

const RUNS = ["Projects", " ", "Canteen Orders: built the order", "page in React for 400 students of a fest."];

test("marks only the part of each run that the quote covers", () => {
  const parts = findLines("Built the order page in React", RUNS);
  expect(parts.map(({ index }) => index)).toEqual([2, 3]);
  expect(parts[0].from).toBeCloseTo(13 / 26);
  expect(parts[0].to).toBe(1);
  expect(parts[1].from).toBe(0);
  expect(parts[1].to).toBeLessThan(0.5);
});

test("marks the start of a long line when its end was changed", () => {
  const long = "Built the order page in React for 400 students of [college name removed here]";
  expect(findLines(long, RUNS).map(({ index }) => index)).toEqual([2, 3]);
});

test("marks nothing rather than guess", () => {
  expect(findLines("Trained a model", RUNS)).toEqual([]);
  expect(findLines("Go", RUNS)).toEqual([]);
  expect(findLines("Built the order page", [])).toEqual([]);
});
