import { toCsvCell } from "@/lib/export/csvCell";

describe("toCsvCell", () => {
  it.each([
    ["=1+1", "'=1+1"],
    ["+1", "'+1"],
    ["-1", "'-1"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\uFF1D1+1", "'\uFF1D1+1"],
  ])("turns %j into text", (input, expected) => {
    expect(toCsvCell(input)).toBe(expected);
  });

  it.each(["\t=1+1", "\r=1+1", "\n=1+1"])("turns %j into text and quotes it", (input) => {
    expect(toCsvCell(input)).toBe(`"'${input}"`);
  });

  it("quotes a formula that also contains quotes and commas", () => {
    expect(toCsvCell('=HYPERLINK("http://x.test","Open")')).toBe('"\'=HYPERLINK(""http://x.test"",""Open"")"');
  });

  it("quotes commas, semicolons, quotes and line breaks", () => {
    expect(toCsvCell("a,b")).toBe('"a,b"');
    expect(toCsvCell("a;b")).toBe('"a;b"');
    expect(toCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(toCsvCell("two\nlines")).toBe('"two\nlines"');
  });

  it("leaves plain values alone, including a risky character in the middle", () => {
    expect(toCsvCell("Asha Rao")).toBe("Asha Rao");
    expect(toCsvCell("a=b")).toBe("a=b");
    expect(toCsvCell(8.4)).toBe("8.4");
  });

  it("writes an empty cell for null and undefined", () => {
    expect(toCsvCell(null)).toBe("");
    expect(toCsvCell(undefined)).toBe("");
  });
});
