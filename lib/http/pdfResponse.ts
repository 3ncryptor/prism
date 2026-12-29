/** Shown by the browser's own viewer, and kept by nobody on the way. */
export function pdfResponse({ name, data }: { name: string; data: Buffer }): Response {
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
