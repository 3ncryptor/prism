import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { MongoClient } from "mongodb";
import { ensureIndexes } from "../../lib/db/indexes";
import { REPLICA_SET, startReplicaSet } from "../integration/mongoContainer";

const exec = promisify(execFile);
const START_TIMEOUT_MS = 30_000;

/** Starts the database container that playwright.config.ts chose a port for, and returns how to stop it. */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const { stdout } = await exec("docker", [
    "run",
    "--rm",
    "-d",
    "-p",
    `127.0.0.1:${process.env.E2E_MONGO_PORT}:27017`,
    "mongo:8.0",
    "--replSet",
    REPLICA_SET,
  ]);
  const containerId = stdout.trim();
  const stop = async () => void (await exec("docker", ["stop", containerId]));

  const client = new MongoClient(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: START_TIMEOUT_MS });
  try {
    await startReplicaSet(client);
    await ensureIndexes(client.db());
  } catch (error) {
    await stop();
    throw error;
  } finally {
    await client.close();
  }
  return stop;
}
