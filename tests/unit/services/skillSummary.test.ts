import { summariseSkills } from "@/lib/services/skillSummary";
import type { ProofItem } from "@/lib/schemas/resume";

function makeItem(title: string, skills: ProofItem["skills"]): ProofItem {
  return { resumeVersionId: "v", itemKey: title, type: "PROJECT", title, text: "", skills, months: null, hasOutcome: false };
}

const used = (name: string, quote: string) => ({ name, use: "USED" as const, quote });
const listed = (name: string, quote: string) => ({ name, use: "LISTED" as const, quote });

describe("summariseSkills", () => {
  it("puts each skill in the best group it earned", () => {
    const skills = "Languages: Python, React, K8s, C++, Go";
    const summary = summariseSkills([
      makeItem("Canteen app", [used("react", "Built in React.")]),
      makeItem("Notes", [used("react", "react, FastAPI")]),
      makeItem("Internship", [{ name: "kubernetes", use: "LEARNING", quote: "Learning Kubernetes" }]),
      makeItem("Skills", ["python", "react", "kubernetes", "c++", "go"].map((name) => listed(name, skills))),
    ]);

    expect(summary.shown).toEqual([{ name: "react", label: "React", provenBy: ["Canteen app", "Notes"] }]);
    expect(summary.learning.map(({ label }) => label)).toEqual(["Kubernetes"]);
    expect(summary.listed.map(({ label }) => label)).toEqual(["C++", "Go", "Python"]);
  });

  it("leaves out skills that Prism only added because another implies them", () => {
    const summary = summariseSkills([makeItem("App", [used("react", "Built in React"), used("javascript", "Built in React")])]);
    expect(summary.shown.map(({ name }) => name)).toEqual(["react"]);
  });

  it("is empty for a resume without skills", () => {
    expect(summariseSkills([])).toEqual({ shown: [], listed: [], learning: [] });
  });
});
