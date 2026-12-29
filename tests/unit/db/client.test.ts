import { closeMongoConnection, getDb } from "@/lib/db/client";

// The driver connects only when it is asked for data, so no server is needed.
jest.mock("mongodb", () => ({
  MongoClient: class {
    constructor(private readonly uri: string) {}
    connect = async () => this;
    close = async () => undefined;
    db = (name?: string) => ({ databaseName: name ?? new URL(this.uri).pathname.slice(1) });
  },
}));

const before = { ...process.env };
beforeEach(() => {
  process.env.MONGODB_URI = "mongodb://localhost:27017/fromAddress";
  delete process.env.MONGODB_DB;
});
afterEach(async () => {
  await closeMongoConnection();
  process.env = { ...before };
});

test("uses the database named in the address when no other is set", async () => {
  expect((await getDb()).databaseName).toBe("fromAddress");
});

test("uses MONGODB_DB instead of the address, so production can't fall back to demo data", async () => {
  process.env.MONGODB_DB = "prodDB";

  expect((await getDb()).databaseName).toBe("prodDB");
});
