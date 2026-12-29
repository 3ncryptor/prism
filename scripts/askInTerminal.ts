import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

export interface Terminal {
  ask(question: string): Promise<string>;
  /** Shows nothing while typing, and nothing stays in the shell's history. */
  askHidden(question: string): Promise<string>;
  close(): void;
}

export function openTerminal(): Terminal {
  let isHidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!isHidden) process.stdout.write(chunk);
      done();
    },
  });
  const terminal = createInterface({ input: process.stdin, output, terminal: true });
  return {
    ask: (question) => terminal.question(question),
    async askHidden(question) {
      process.stdout.write(question);
      isHidden = true;
      try {
        return await terminal.question("");
      } finally {
        isHidden = false;
        process.stdout.write("\n");
      }
    },
    close: () => terminal.close(),
  };
}
