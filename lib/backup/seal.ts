import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { appendFile, open, stat, writeFile } from "node:fs/promises";
import type { Readable } from "node:stream";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";

/**
 * A sealed file: one line of JSON, then the encrypted bytes, then 16 bytes that prove nothing was
 * changed. The first line can be read without the key, so it holds only counts and times.
 */
const ALGORITHM = "aes-256-gcm";
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const MIN_KEY_LENGTH = 32;
const MAX_FIRST_LINE = 64 * 1024;

const headerSchema = z.object({
  version: z.literal(1),
  salt: z.string(),
  iv: z.string(),
  about: z.record(z.string(), z.unknown()),
});

export class SealError extends Error {}

const deriveKey = (secret: string, salt: string): Buffer => {
  if (secret.length < MIN_KEY_LENGTH) throw new SealError(`BACKUP_KEY needs at least ${MIN_KEY_LENGTH} characters`);
  return scryptSync(secret, Buffer.from(salt, "hex"), KEY_BYTES);
};

export async function seal(input: Readable, file: string, secret: string, about: Record<string, unknown>): Promise<void> {
  const header = { version: 1, salt: randomBytes(16).toString("hex"), iv: randomBytes(12).toString("hex"), about };
  const firstLine = Buffer.from(`${JSON.stringify(header)}\n`);
  const cipher = createCipheriv(ALGORITHM, deriveKey(secret, header.salt), Buffer.from(header.iv, "hex"));
  cipher.setAAD(firstLine);
  await writeFile(file, firstLine, { mode: 0o600, flag: "wx" });
  await pipeline(input, cipher, createWriteStream(file, { flags: "a" }));
  await appendFile(file, cipher.getAuthTag());
}

export async function readAbout(file: string): Promise<Record<string, unknown>> {
  return (await readHeader(file)).header.about;
}

/** Reads the whole file once to check it, so that no changed or cut-off backup is ever restored. */
export async function unseal(file: string, secret: string): Promise<Readable> {
  const { header, firstLine } = await readHeader(file);
  const end = (await stat(file)).size - TAG_BYTES;
  const key = deriveKey(secret, header.salt);
  const tag = await readBytes(file, end, TAG_BYTES);
  const decrypt = () => {
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(header.iv, "hex"));
    decipher.setAAD(firstLine);
    decipher.setAuthTag(tag);
    // `end` is included in what is read, so stop one byte before the tag.
    return createReadStream(file, { start: firstLine.length, end: end - 1 }).pipe(decipher);
  };
  try {
    await pipeline(decrypt(), new Writable({ write: (_chunk, _encoding, done) => done() }));
  } catch (error) {
    throw new SealError("Wrong BACKUP_KEY, or the file was changed or cut off", { cause: error });
  }
  return decrypt();
}

async function readHeader(file: string) {
  const start = await readBytes(file, 0, MAX_FIRST_LINE);
  const lineEnd = start.indexOf("\n");
  if (lineEnd < 0) throw new SealError("This is not a Prism backup");
  const firstLine = start.subarray(0, lineEnd + 1);
  try {
    return { header: headerSchema.parse(JSON.parse(firstLine.toString())), firstLine };
  } catch (error) {
    throw new SealError("This is not a Prism backup", { cause: error });
  }
}

async function readBytes(file: string, position: number, length: number): Promise<Buffer> {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(length), 0, length, position);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
