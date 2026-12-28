import { readFileSync } from "node:fs";
import { BRANCHES, branchLabel } from "@/lib/config/branches";

it("offers the branches that the eligibility rules know", () => {
  const python = readFileSync("ai/prism/documents/branches.py", "utf8");
  const known = [...python.matchAll(/^ {4}"([A-Z]+)": \(/gm)].map(([, name]) => name);

  expect(known.length).toBeGreaterThan(0);
  expect(Object.keys(BRANCHES).sort()).toEqual(known.sort());
});

it("shows a branch it doesn't know as it was written", () => {
  expect(branchLabel("CSE")).toBe("Computer Science (CSE)");
  expect(branchLabel("Textile")).toBe("Textile");
});
