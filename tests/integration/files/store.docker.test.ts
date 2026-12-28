import type { Db } from "mongodb";
import { deleteFile, FileRejectedError, MAX_FILE_BYTES, readFile, saveFile } from "@/lib/files/store";
import { startTestDatabase } from "../testDatabase";

/** Larger than one 255 KB GridFS chunk, so the parts must be joined in order. */
function makePdf(size = 600_000): Buffer {
  const data = Buffer.from(Uint8Array.from({ length: size }, (_value, index) => index % 251));
  data.write("%PDF-1.7\n", 0, "latin1");
  return data;
}

describe("file store (real MongoDB via Docker)", () => {
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, stop } = await startTestDatabase()), 120_000);
  afterAll(async () => stop(), 30_000);

  const count = async () => [
    await db.collection("files.files").countDocuments(),
    await db.collection("files.chunks").countDocuments(),
  ];

  it("saves, reads and deletes a file, leaving nothing behind", async () => {
    const data = makePdf();
    const saved = await saveFile({ data, ownerId: "student-1", kind: "RESUME" });

    expect(saved).toMatchObject({ ownerId: "student-1", kind: "RESUME", size: data.length });
    expect(saved.name).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(saved.sha256).toMatch(/^[0-9a-f]{64}$/);

    const found = await readFile(saved.id, { ownerId: "student-1" });
    expect(found?.data.equals(data)).toBe(true);
    expect(found?.file).toEqual(saved);

    expect(await deleteFile(saved.id, { ownerId: "student-1" })).toBe(true);
    expect(await readFile(saved.id, { anyOwner: true })).toBeNull();
    expect(await count()).toEqual([0, 0]);
  });

  it("hides a file from everyone but its owner and officers", async () => {
    const saved = await saveFile({ data: makePdf(), ownerId: "student-1", kind: "RESUME" });

    expect(await readFile(saved.id, { ownerId: "student-2" })).toBeNull();
    expect(await deleteFile(saved.id, { ownerId: "student-2" })).toBe(false);
    expect(await readFile(saved.id, { anyOwner: true })).not.toBeNull();
    await deleteFile(saved.id, { anyOwner: true });
  });

  it.each([
    ["empty", Buffer.alloc(0), /not a PDF/],
    ["another type", Buffer.from("PK\u0003\u0004 a zip file"), /not a PDF/],
    ["a PDF signature that isn't at the start", Buffer.from("<script></script>%PDF-1.7"), /not a PDF/],
    ["over 4 MB", makePdf(MAX_FILE_BYTES + 1), /4 MB/],
  ])("refuses a file that is %s and saves nothing", async (_name, data, message) => {
    const attempt = saveFile({ data, ownerId: "student-1", kind: "RESUME" });

    await expect(attempt).rejects.toThrow(message);
    await expect(attempt).rejects.toBeInstanceOf(FileRejectedError);
    expect(await count()).toEqual([0, 0]);
  });

  it("leaves no parts behind when saving fails halfway", async () => {
    // The file record is written last, after the parts. This makes only that write fail.
    await db.command({ collMod: "files.files", validator: { never: { $exists: true } }, validationLevel: "strict" });
    try {
      await expect(saveFile({ data: makePdf(), ownerId: "student-1", kind: "RESUME" })).rejects.toThrow(/validation/);
      expect(await count()).toEqual([0, 0]);
    } finally {
      await db.command({ collMod: "files.files", validator: {} });
    }
  });

  it("accepts exactly 4 MB", async () => {
    const saved = await saveFile({ data: makePdf(MAX_FILE_BYTES), ownerId: "officer-1", kind: "JD" });
    expect(saved.size).toBe(MAX_FILE_BYTES);
    await deleteFile(saved.id, { anyOwner: true });
  });

  it("returns nothing for an unknown or badly formed ID", async () => {
    expect(await readFile("507f1f77bcf86cd799439011", { anyOwner: true })).toBeNull();
    expect(await readFile("../../etc/passwd", { anyOwner: true })).toBeNull();
    expect(await deleteFile("nope", { anyOwner: true })).toBe(false);
  });
});
