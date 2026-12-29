/**
 * Encrypted copies of the whole database. Spec: buildPlan.md section 28.1.
 *
 *   npm run backup                        saves one to ~/PrismBackups, then deletes the old ones
 *   npm run backup -- restore <file>      fills the empty database in RESTORE_URI and checks it
 *
 * Needs mongodump and mongorestore, and BACKUP_KEY. Keep the key somewhere else than the backups:
 * without it they can't be opened.
 */
import "@/lib/config/loadEnv";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { MongoClient, type Db } from "mongodb";
import { z } from "zod";
import { backupName, backupsToDelete } from "@/lib/backup/keep";
import { readAbout, seal, unseal } from "@/lib/backup/seal";

const FOLDER = process.env.BACKUP_FOLDER ?? path.join(homedir(), "PrismBackups");
// The archive goes through standard output, so the address goes in a settings file: as an option
// it would show in the list of running programs.
const SETTINGS_INPUT = "/dev/fd/3";

const summarySchema = z.object({
  database: z.string(),
  counts: z.record(z.string(), z.number()),
  lastRun: z.object({ id: z.string(), results: z.string() }).nullable(),
});
type Summary = z.infer<typeof summarySchema>;

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing`);
  return value;
}

async function withDatabase<T>(uri: string, work: (db: Db) => Promise<T>): Promise<T> {
  const client = new MongoClient(uri);
  try {
    return await work(client.db());
  } finally {
    await client.close();
  }
}

/** Enough to prove that a restored copy is the same: every count, and one run's results. */
async function summarise(db: Db): Promise<Summary> {
  const collections = await db.listCollections({ type: "collection" }, { nameOnly: true }).toArray();
  const names = collections.map(({ name }) => name).filter((name) => !name.startsWith("system.")).sort();
  const counts = await Promise.all(names.map(async (name) => [name, await db.collection(name).countDocuments()] as const));
  const run = await db.collection<{ _id: string }>("runs").findOne({ status: "DONE" }, { sort: { finishedAt: -1 } });
  return {
    database: db.databaseName,
    counts: Object.fromEntries(counts),
    lastRun: run && { id: run._id, results: await hashResults(db, run._id) },
  };
}

async function hashResults(db: Db, runId: string): Promise<string> {
  const hash = createHash("sha256");
  const results = db.collection("runResults").find({ runId }, { sort: { studentId: 1 }, raw: true });
  for await (const result of results) hash.update(result as unknown as Uint8Array);
  return hash.digest("hex");
}

function start(program: string, uri: string, options: string[]): ChildProcess {
  const child = spawn(program, [`--config=${SETTINGS_INPUT}`, "--quiet", "--archive", "--gzip", ...options], {
    stdio: ["pipe", "pipe", "inherit", "pipe"],
  });
  (child.stdio[3] as NodeJS.WritableStream).end(`uri: ${JSON.stringify(uri)}\n`);
  return child;
}

/** mongorestore would restore only a database with the name in the address, and ours is renamed. */
function withoutDatabase(uri: string): string {
  return uri.replace(/^(mongodb(?:\+srv)?:\/\/[^/]+\/)[^?]*/, "$1");
}

const ended = (child: ChildProcess, program: string) =>
  new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${program} stopped with code ${code}`))));
  });

async function backup(): Promise<void> {
  const [uri, key] = [setting("MONGODB_URI"), setting("BACKUP_KEY")];
  await mkdir(FOLDER, { recursive: true, mode: 0o700 });
  const file = path.join(FOLDER, backupName(new Date()));
  const about = await withDatabase(uri, summarise);
  const dump = start("mongodump", uri, []);
  try {
    await Promise.all([ended(dump, "mongodump"), seal(dump.stdout!, file, key, about)]);
  } catch (error) {
    dump.kill();
    await rm(file, { force: true }); // half a backup is worse than none
    throw error;
  }
  console.log(`Saved ${file}`);
  for (const old of backupsToDelete(await readdir(FOLDER))) await rm(path.join(FOLDER, old));
}

async function restore(file: string): Promise<void> {
  const [uri, key] = [setting("RESTORE_URI"), setting("BACKUP_KEY")];
  const saved = summarySchema.parse(await readAbout(file));
  const target = await withDatabase(uri, async (db) => {
    if ((await db.listCollections().toArray()).length) throw new Error(`The database "${db.databaseName}" is not empty`);
    return db.databaseName;
  });
  const archive = await unseal(file, key);
  const load = start("mongorestore", withoutDatabase(uri), [`--nsFrom=${saved.database}.*`, `--nsTo=${target}.*`]);
  await Promise.all([ended(load, "mongorestore"), pipeline(archive, load.stdin!)]);

  const restored = await withDatabase(uri, summarise);
  const different = Object.keys(saved.counts).filter((name) => saved.counts[name] !== restored.counts[name]);
  if (different.length) throw new Error(`Other counts than when it was saved: ${different.join(", ")}`);
  if (saved.lastRun?.results !== restored.lastRun?.results) throw new Error("The last run's results are different");
  const records = Object.values(restored.counts).reduce((sum, count) => sum + count, 0);
  console.log(`Restored ${records} records in ${Object.keys(restored.counts).length} collections. The last run is the same.`);
}

async function main(): Promise<void> {
  const [command, file] = process.argv.slice(2);
  if (command === "restore" && file) return restore(file);
  if (command) throw new Error("Use: npm run backup, or npm run backup -- restore <file>");
  return backup();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
