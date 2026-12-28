import type { Db } from "mongodb";
import { closeMongoConnection, getDb } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";
import { startMongoContainer } from "./mongoContainer";

/** Points the app's own connection at a throwaway container, whatever MONGODB_URI was before. */
export async function startTestDatabase(): Promise<{ db: Db; uri: string; stop: () => Promise<void> }> {
  const container = await startMongoContainer();
  const uri = `${container.uri}/prism-test?directConnection=true`;
  process.env.MONGODB_URI = uri;
  await closeMongoConnection();

  const db = await getDb();
  await ensureIndexes(db);
  return {
    db,
    uri,
    stop: async () => {
      await closeMongoConnection();
      await container.stop();
    },
  };
}
