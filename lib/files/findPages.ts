import { logger } from "@/lib/logger";

/** Only letters and digits. Lines wrap, words are split and quote marks change between the PDF and Prism's text. */
const squeeze = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}+#]/gu, "");
/** Less than this could be anywhere. */
const MIN_LETTERS = 6;
/** The start of a long line, for when a removed personal detail changed the rest of it. */
const START_LETTERS = 40;

/** The page that holds this text, from 1. Null when it can't be found, which the screen must say. */
export function pageOf(quote: string, pages: string[]): number | null {
  if (pages.length === 1) return 1;
  const wanted = squeeze(quote);
  if (wanted.length < MIN_LETTERS) return null;
  const texts = pages.map(squeeze);
  const whole = texts.findIndex((text) => text.includes(wanted));
  if (whole >= 0) return whole + 1;
  if (wanted.length <= START_LETTERS) return null;
  const start = texts.findIndex((text) => text.includes(wanted.slice(0, START_LETTERS)));
  return start >= 0 ? start + 1 : null;
}

/** The text of each page. Empty when the file can't be read here, although the AI service could. */
export async function readPages(pdf: Uint8Array): Promise<string[]> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    // It takes over the memory it is given, so it gets a copy.
    const document = await getDocumentProxy(new Uint8Array(pdf));
    try {
      return (await extractText(document)).text;
    } finally {
      await document.loadingTask.destroy();
    }
  } catch (error) {
    logger.warn({ err: error }, "The pages of a resume could not be read");
    return [];
  }
}
