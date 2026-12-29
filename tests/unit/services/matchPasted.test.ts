import { matchPasted, type Person } from "@/lib/services/matchPasted";

const person = (studentId: string, name: string, email = `${studentId}@college.example`): Person => ({ studentId, name, email });
const PEOPLE = [
  person("asha", "Asha Rao"), person("bela", "Bela Iyer"), person("chad", "José Álvarez"),
  person("dev1", "Dev Shah"), person("dev2", "Dev Shah"), person("mono", "Esha"),
];
const match = (text: string) => {
  const { matched, notMatched } = matchPasted(text, PEOPLE);
  return { ids: matched.map(({ studentId }) => studentId), left: notMatched.map(({ text: written, problem }) => [written, problem]) };
};

describe("matchPasted", () => {
  it.each([
    ["one name per line, numbered", "1. Asha Rao\n2) BELA  IYER\n\n- jose alvarez", ["asha", "bela", "chad"]],
    ["a list in one line", "Asha Rao, Bela Iyer and Esha", ["asha", "bela", "mono"]],
    ["the family name first", "Rao, Asha", ["asha"]],
    ["emails, whatever their case", "ASHA@college.example; bela@college.example", ["asha", "bela"]],
    ["emails with spaces between", "asha@college.example bela@college.example", ["asha", "bela"]],
    ["names with emails, as a mail program writes them", "Asha Rao <asha@college.example>, Bela Iyer <bela@college.example>", ["asha", "bela"]],
    ["a pasted table", "1\tAsha Rao\tCSE\t8.2\n2\tBela Iyer\tIT\t7.9", ["asha", "bela"]],
    ["a private address beside a known name", "Asha Rao, asha.home@mail.example", ["asha"]],
    ["the same person twice", "Asha Rao\nasha@college.example", ["asha"]],
  ])("reads %s", (_, text, ids) => expect(match(text)).toEqual({ ids, left: [] }));

  it("records nothing for a name that two students have, and shows both", () => {
    expect(match("Dev Shah\nAsha Rao")).toEqual({ ids: ["asha"], left: [["Dev Shah", "SEVERAL"]] });
    expect(matchPasted("Dev Shah", PEOPLE).notMatched[0].students).toHaveLength(2);
    expect(match("Dev Shah dev2@college.example").ids).toEqual(["dev2"]);
  });

  it("does not guess: a similar name is only shown", () => {
    const { matched, notMatched } = matchPasted("Asha\nZoya Khan\nBela Iyr", PEOPLE);
    expect(matched).toEqual([]);
    expect(notMatched.map(({ text, students }) => [text, students.map(({ studentId }) => studentId)])).toEqual([
      ["Asha", ["asha"]], ["Zoya Khan", []], ["Bela Iyr", []],
    ]);
  });

  it("stops when the email and the name belong to different students", () => {
    expect(match("Bela Iyer <asha@college.example>").left).toEqual([["Bela Iyer <asha@college.example>", "SEVERAL"]]);
  });

  it("finds nobody in text without names", () => expect(match("12\n---\n")).toEqual({ ids: [], left: [] }));
});
