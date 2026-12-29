/** The lines of an answer, each as soon as it is whole. Leaving the loop early ends the download. */
export async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const lines = (rest + decoder.decode(part.value, { stream: true })).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) if (line.trim()) yield line;
    }
  } finally {
    // Does nothing after the last line. Before it, this ends the call.
    await reader.cancel().catch(() => undefined);
  }
  if (rest.trim()) yield rest;
}
