import { answerParts } from "@/app/admin/jobs/[id]/_components/ask/answerParts";

it("finds students and proof, and leaves other words alone", () => {
  expect(answerParts("S1 built it [p1][p12]. AWS S3x is not one.")).toEqual([
    { kind: "STUDENT", label: "S1" },
    { kind: "TEXT", text: " built it" },
    { kind: "PROOF", label: "p1" },
    { kind: "PROOF", label: "p12" },
    { kind: "TEXT", text: ". AWS S3x is not one." },
  ]);
  expect(answerParts("")).toEqual([]);
});
