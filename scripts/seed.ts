/** Creates the local test accounts and prints their new passwords: `npm run seed`. */
import "@/lib/config/loadEnv";
import { isProduction } from "@/lib/config/env";
import { closeMongoConnection, getDb } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { seedUsers } from "@/lib/db/seed/seedUsers";

async function main() {
  if (isProduction()) {
    throw new Error("Seeding makes test accounts, so it does not run in production. Use `npm run create-officer`.");
  }

  await ensureIndexes(await getDb());
  const accounts = await seedUsers(userRepository);

  // Printed, not logged: logs are kept, and these passwords are shown only once.
  console.table(accounts.map(({ user, password }) => ({ role: user.role, email: user.email, password })));
  console.log("Run the seed again to get new passwords.");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeMongoConnection);
