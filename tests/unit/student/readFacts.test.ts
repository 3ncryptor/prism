import { readFacts } from "@/app/student/profile/_components/readFacts";
import type { Profile } from "@/lib/services/profileService";

const EMPTY: Profile = { name: "Asha", cgpa: null, branch: null, batch: null, phone: null, availableForPlacement: true };

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

it("reads the form, with an empty box as unknown", () => {
  expect(readFacts(form({ cgpa: "8,4", branch: "CSE", batch: "", phone: " ", available: "on" }), EMPTY)).toEqual({
    cgpa: 8.4,
    branch: "CSE",
    batch: null,
    phone: null,
    availableForPlacement: true,
  });
});

it("keeps text that is not a number, so it is refused and not saved as unknown", () => {
  expect(readFacts(form({ cgpa: "8.4/10", batch: "two" }), EMPTY)).toMatchObject({ cgpa: "8.4/10", batch: "two", availableForPlacement: false });
});

it("takes the written branch when it isn't in the list", () => {
  expect(readFacts(form({ branch: "OTHER", otherBranch: "Textile" }), EMPTY).branch).toBe("Textile");
  expect(readFacts(form({ branch: "OTHER", otherBranch: "" }), EMPTY).branch).toBeNull();
});

it("sends facts of the placement cell back unchanged", () => {
  const profile: Profile = { ...EMPTY, cgpa: { value: 9, source: "OFFICER" }, branch: { value: "IT", source: "OFFICER" } };
  expect(readFacts(form({}), profile)).toMatchObject({ cgpa: 9, branch: "IT" });
});
