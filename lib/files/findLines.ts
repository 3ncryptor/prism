/** Only letters and digits. Lines wrap, words are split and quote marks change between the PDF and Prism's text. */
export const squeeze = (text: string): string => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}+#]/gu, "");
/** Less than this could be anywhere. */
export const MIN_LETTERS = 6;
/** The start of a long line, for when a removed personal detail changed the rest of it. */
export const START_LETTERS = 40;

/** A part of one run of text on a page. `from` and `to` are shares of its letters, 0 to 1. */
export interface TextPart {
  index: number;
  from: number;
  to: number;
}

/** The runs of text on a page that hold this quote. Empty when it can't be found, so that nothing wrong gets marked. */
export function findLines(quote: string, runs: string[]): TextPart[] {
  const wanted = squeeze(quote);
  if (wanted.length < MIN_LETTERS) return [];
  const letters = runs.map(squeeze);
  const text = letters.join("");
  const whole = text.indexOf(wanted);
  const isWhole = whole >= 0;
  const start = isWhole || wanted.length <= START_LETTERS ? whole : text.indexOf(wanted.slice(0, START_LETTERS));
  if (start < 0) return [];
  const end = start + (isWhole ? wanted.length : START_LETTERS);

  const { parts } = letters.reduce<{ parts: TextPart[]; at: number }>(
    ({ parts, at }, { length }, index) => {
      const from = Math.max(start - at, 0);
      const to = Math.min(end - at, length);
      return { parts: from < to ? [...parts, { index, from: from / length, to: to / length }] : parts, at: at + length };
    },
    { parts: [], at: 0 },
  );
  return parts;
}
