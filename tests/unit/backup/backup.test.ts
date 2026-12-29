import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { backupName, backupsToDelete } from "@/lib/backup/keep";
import { readAbout, seal, unseal } from "@/lib/backup/seal";

const KEY = "k".repeat(32);

describe("sealed backups", () => {
  let folder: string;
  let file: string;

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "prism-backup-"));
    file = path.join(folder, "one.backup");
    await seal(Readable.from([Buffer.from("students and resumes")]), file, KEY, { users: 2 });
  });
  afterEach(() => rm(folder, { recursive: true }));

  it("gives back what was sealed, and shows the counts without the key", async () => {
    expect(await text(await unseal(file, KEY))).toBe("students and resumes");
    expect(await readAbout(file)).toEqual({ users: 2 });
  });

  it("holds no readable content", async () => {
    expect((await readFile(file)).includes("students and")).toBe(false);
  });

  it("refuses the wrong key and a short key", async () => {
    await expect(unseal(file, "x".repeat(32))).rejects.toThrow("Wrong BACKUP_KEY");
    await expect(unseal(file, "short")).rejects.toThrow("at least 32");
  });

  it("refuses a file that was changed or cut off", async () => {
    const bytes = await readFile(file);
    const changed = Buffer.from(bytes);
    changed[bytes.length - 20] ^= 1;
    await writeFile(file, changed);
    await expect(unseal(file, KEY)).rejects.toThrow("changed or cut off");
    await writeFile(file, bytes.subarray(0, -3));
    await expect(unseal(file, KEY)).rejects.toThrow("changed or cut off");
  });

  it("never writes over a file", async () => {
    await expect(seal(Readable.from(["new"]), file, KEY, {})).rejects.toThrow("EEXIST");
  });
});

describe("backupsToDelete", () => {
  const day = (number: number, hour = 1) => backupName(new Date(Date.UTC(2027, 0, number, hour)));

  it("keeps the newest of each of 7 days and 4 weeks", () => {
    const names = Array.from({ length: 60 }, (_, index) => day(index + 1));

    const deleted = backupsToDelete(names);

    const kept = names.filter((name) => !deleted.includes(name));
    expect(kept.slice(-7)).toEqual(names.slice(-7));
    expect(kept.length).toBeGreaterThanOrEqual(9);
    expect(kept.length).toBeLessThanOrEqual(11);
  });

  it("keeps only the last one of a day", () => {
    expect(backupsToDelete([day(3, 1), day(3, 9)])).toEqual([day(3, 1)]);
  });

  it("never lists other files", () => {
    expect(backupsToDelete(["notes.txt", "prism-old.backup", day(1)])).toEqual([]);
  });
});
