import { companyInputSchema, companyNameKey } from "@/lib/schemas/company";

describe("companyNameKey", () => {
  it.each(["Acme Labs", " acme  labs", "ACMELABS", "Ａｃｍｅ Labs", "Ac\u200bme Labs"])("reads %j as the same company", (name) => {
    expect(companyNameKey(name)).toBe("acmelabs");
  });

  it("keeps different names apart", () => {
    expect(companyNameKey("Acme-Labs")).not.toBe(companyNameKey("Acme Labs"));
  });
});

it("refuses a name with nothing to see in it", () => {
  expect(companyInputSchema.safeParse({ name: "\u200b" }).success).toBe(false);
  expect(companyInputSchema.parse({ name: " Acme " })).toEqual({ name: "Acme" });
});
