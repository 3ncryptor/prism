/**
 * Adds the indexes this version needs, before it is deployed: `npm run indexes`.
 *
 * It uses MONGODB_URI. For another database, load that file first:
 * `node --env-file=.env.production.local --import tsx scripts/add-indexes.ts`.
 * Safe to run again. It changes no data.
 */
import "@/lib/config/loadEnv";
import { closeMongoConnection, getDb } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";

async function main() {
  const db = await getDb();
  await ensureIndexes(db);
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  console.log(`${db.databaseName} is ready: indexes are in place for ${collections.length} collections.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeMongoConnection);
