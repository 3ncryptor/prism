"use client";

import { useEffect, useRef, useState } from "react";
import type { PdfPage } from "@/components/shared/useResumePdf";
import { findLines } from "@/lib/files/findLines";

/** Sharp on dense screens. The limit keeps a file with a giant page from filling the memory. */
const DRAWN_WIDTH = 1400;
const MAX_PIXELS = 6_000_000;
/** Shares of the letter height that the mark reaches below and above the line of writing. */
const BELOW = 0.28;
const ABOVE = 0.95;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where the quote stands on the page, as percentages, so that the marks fit at any size. */
async function findBoxes(page: PdfPage, quote: string): Promise<Box[]> {
  const { items } = await page.getTextContent();
  const runs = items.flatMap((item) => ("str" in item ? [item] : []));
  const view = page.getViewport({ scale: 1 });
  // From the PDF, which counts up from the bottom, to the screen. This also handles pages that are turned.
  const [a, b, c, d, e, f] = view.transform;
  const toScreen = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f];
  return findLines(quote, runs.map(({ str }) => str)).map(({ index, from, to }) => {
    const { transform, width, height } = runs[index];
    const [x, y] = [transform[4], transform[5]];
    const [x1, y1] = toScreen(x + width * from, y - height * BELOW);
    const [x2, y2] = toScreen(x + width * to, y + height * ABOVE);
    return {
      left: (100 * Math.min(x1, x2)) / view.width,
      top: (100 * Math.min(y1, y2)) / view.height,
      width: (100 * Math.abs(x2 - x1)) / view.width,
      height: (100 * Math.abs(y2 - y1)) / view.height,
    };
  });
}

interface ResumePageProps {
  page: PdfPage;
  label: string;
  /** The line to mark, when it is on this page. */
  quote: string | null;
  asked: number;
}

/** One page of the PDF itself, with the quoted line marked on it. */
export function ResumePage({ page, label, quote, asked }: ResumePageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const firstMark = useRef<HTMLElement>(null);
  const [marked, setMarked] = useState<{ quote: string; boxes: Box[] } | null>(null);
  const boxes = marked && marked.quote === quote ? marked.boxes : [];

  useEffect(() => {
    const size = page.getViewport({ scale: 1 });
    const scale = Math.min(DRAWN_WIDTH / size.width, Math.sqrt(MAX_PIXELS / (size.width * size.height)));
    const viewport = page.getViewport({ scale });
    const target = canvas.current!;
    target.width = Math.floor(viewport.width);
    target.height = Math.floor(viewport.height);
    const drawing = page.render({ canvas: target, viewport });
    // Another resume opened before this page was drawn.
    drawing.promise.catch(() => undefined);
    return () => drawing.cancel();
  }, [page]);

  useEffect(() => {
    if (!quote) return;
    let isCurrent = true;
    findBoxes(page, quote).then(
      (found) => isCurrent && setMarked({ quote, boxes: found }),
      // Without the marks the page can still be read.
      () => undefined,
    );
    return () => void (isCurrent = false);
  }, [page, quote]);

  useEffect(() => {
    if (boxes.length > 0) firstMark.current?.scrollIntoView({ block: "nearest" });
  }, [boxes.length, quote, asked]);

  return (
    <div className="relative overflow-hidden rounded-md bg-white shadow-float">
      <canvas ref={canvas} role="img" aria-label={label} className="block w-full" />
      {boxes.map(({ left, top, width, height }, index) => (
        <mark
          key={index}
          ref={index === 0 ? firstMark : undefined}
          aria-hidden="true"
          data-line
          className="absolute scroll-my-28 animate-fade rounded-[3px] bg-[#ffd84d] mix-blend-multiply"
          style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
        />
      ))}
    </div>
  );
}
