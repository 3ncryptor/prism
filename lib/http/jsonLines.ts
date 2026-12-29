/** Sends each value as one line of JSON, as soon as it is there. `onCancel` runs when the reader goes away. */
export function jsonLines<T>(values: AsyncGenerator<T>, onCancel: () => void): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await values.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
    },
    async cancel() {
      onCancel();
      await values.return(undefined);
    },
  });
  return new Response(body, { headers: { "Content-Type": "application/jsonl; charset=utf-8", "Cache-Control": "no-store" } });
}
