import { globSync, readFileSync } from "node:fs";

/**
 * Space is 4 px or a multiple of 8 px, and text has one of five sizes (app/globals.css).
 * Tailwind counts space in steps of 4 px, so step 1 is 4 px and the even steps are the multiples of 8.
 */
const onGrid = (px: number): boolean => px <= 1 || px === 4 || px % 8 === 0;

const read = (pattern: string) => globSync([`app/${pattern}`, `components/${pattern}`]).map((file) => ({ file, text: readFileSync(file, "utf8") }));

function findAll(files: { file: string; text: string }[], pattern: RegExp, isWrong: (match: RegExpMatchArray) => boolean): string[] {
  return files.flatMap(({ file, text }) => [...text.matchAll(pattern)].filter(isWrong).map(([found]) => `${file}: ${found}`));
}

const components = read("**/*.tsx");
const styles = read("**/*.module.css");

describe("spacing and type", () => {
  it("finds the screens", () => expect(components.length).toBeGreaterThan(100));

  it("keeps every margin, padding and gap on the 8-point grid", () => {
    const steps = /(?<![\w-])-?(?:space-[xy]|gap(?:-[xy])?|[mp][tblrxy]?)-(\d+(?:\.\d+)?)(?![\w.%/-])/g;
    expect(findAll(components, steps, ([, step]) => !onGrid(Number(step) * 4))).toEqual([]);
    const typedOut = /(?<![\w-])-?(?:space-[xy]|gap(?:-[xy])?|[mp][tblrxy]?)-\[(\d+(?:\.\d+)?)px\]/g;
    expect(findAll(components, typedOut, ([, px]) => !onGrid(Number(px)))).toEqual([]);
  });

  it("keeps the older styles on the grid too", () => {
    const rules = /\b(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z]+)*:([^;]*);/g;
    const isWrong = ([, value]: RegExpMatchArray) => [...value.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)px/g)].some(([, px]) => !onGrid(Number(px)));
    expect(findAll(styles, rules, isWrong)).toEqual([]);
  });

  it("uses only the sizes of the type scale", () => {
    expect(findAll(components, /text-\[\d[^\]]*\]/g, () => true)).toEqual([]);
    expect(findAll(styles, /font-size:([^;]*);/g, ([, value]) => !/^ (inherit|var\(--text[a-z-]*\))$/.test(value))).toEqual([]);
  });
});
