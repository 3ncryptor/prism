import { newSkillSchema } from "@/lib/schemas/skill";
import { findByWrittenForm, mergeSkills, type Skill } from "@/lib/skills";

const skill = (name: string, aliases: string[] = [], implies: string[] = []): Skill => ({ name, label: name.toUpperCase(), aliases, implies });
const SHIPPED = [skill("kubernetes", ["k8s"]), skill("python", ["py"]), skill("dashboards")];

describe("mergeSkills", () => {
  it("adds skills and other ways to write shipped ones", () => {
    const merged = mergeSkills({ skills: [skill("zig", ["ziglang"], ["python"])], aliases: [{ skill: "kubernetes", alias: "kube" }] }, SHIPPED);
    expect(merged.find(({ name }) => name === "kubernetes")?.aliases).toEqual(["k8s", "kube"]);
    expect(merged.at(-1)).toEqual(skill("zig", ["ziglang"], ["python"]));
  });

  it("lets the shipped list win when a release takes a name that an officer had added", () => {
    const merged = mergeSkills(
      { skills: [skill("py"), skill("zed", ["K8S", "zed editor"], ["gone"])], aliases: [{ skill: "dashboards", alias: "Py" }] },
      SHIPPED,
    );
    expect(merged.map(({ name }) => name)).toEqual(["kubernetes", "python", "dashboards", "zed"]);
    expect(merged.at(-1)).toMatchObject({ aliases: ["zed editor"], implies: [] });
    expect(merged[2].aliases).toEqual([]);
  });

  it("finds a skill however it is written", () => {
    expect(findByWrittenForm(SHIPPED, " K8S ")?.name).toBe("kubernetes");
    expect(findByWrittenForm(SHIPPED, "dashboard")?.name).toBe("dashboards");
    expect(findByWrittenForm(SHIPPED, "rust")).toBeUndefined();
  });
});

describe("newSkillSchema", () => {
  const check = (label: string) => newSkillSchema.safeParse({ label, aliases: [], implies: [] }).success;

  it.each([".NET MAUI", "C++20", "CI/CD", "Vue 3", "R&D"])("accepts %s", (label) => expect(check(label)).toBe(true));
  it.each(["", "x", "42", "a|b", "(x+)+", "<b>hi</b>", "पाइथन", "a".repeat(41), "-- go"])("refuses %s", (label) =>
    expect(check(label)).toBe(false),
  );
});
