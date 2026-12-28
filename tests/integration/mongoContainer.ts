import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { MongoClient } from "mongodb";

const exec = promisify(execFile);
export const REPLICA_SET = "rs0";
const START_TIMEOUT_MS = 30_000;

/**
 * Shared real-MongoDB-via-Docker test fixture (buildPlan.md §93 exception,
 * finalized 2026-09-11). Drives `docker` directly, which avoids a
 * `testcontainers` dependency for three small fixtures. Uses 8.0 because
 * Atlas Free runs 8.0. Start once per test file with
 * `beforeAll`, reuse across tests in that file, stop in `afterAll`.
 */
export async function startMongoContainer(): Promise<{
  client: MongoClient;
  uri: string;
  stop: () => Promise<void>;
}> {
  const { stdout } = await exec("docker", [
    "run",
    "--rm",
    "-d",
    "-p",
    "0:27017",
    "mongo:8.0",
    "--replSet",
    REPLICA_SET,
  ]);
  const containerId = stdout.trim();

  const { stdout: portOutput } = await exec("docker", [
    "port",
    containerId,
    "27017/tcp",
  ]);
  const port = portOutput.trim().split(":").pop();
  const uri = `mongodb://127.0.0.1:${port}`;

  const client = new MongoClient(uri, { directConnection: true });
  try {
    await startReplicaSet(client);
  } catch (error) {
    await exec("docker", ["stop", containerId]); // or a failed start leaves it running
    throw error;
  }

  return {
    client,
    uri,
    stop: async () => {
      await client.close();
      await exec("docker", ["stop", containerId]);
    },
  };
}

/** Transactions need a replica set, so each test database is one with a single member. Waits until it takes writes. */
export async function startReplicaSet(client: MongoClient): Promise<void> {
  const config = { _id: REPLICA_SET, members: [{ _id: 0, host: "localhost:27017" }] };
  const deadline = Date.now() + START_TIMEOUT_MS;
  let lastError: unknown = "it never became the primary";
  while (Date.now() < deadline) {
    try {
      await client.connect();
      const { isWritablePrimary } = await client.db("admin").command({ hello: 1 });
      if (isWritablePrimary) return;
      // Refused while it already is a replica set and only waits to become the primary.
      await client.db("admin").command({ replSetInitiate: config });
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`MongoDB container did not become ready in time: ${String(lastError)}`);
}
