import type { Collection } from "mongodb";
import { ensureIndexes } from "@/lib/db/indexes";
import { RateLimitRepository, type RateLimitDocument } from "@/lib/db/repositories/rateLimitRepository";
import { checkTokenBucket } from "@/lib/services/rateLimit/tokenBucket";
import { checkSlidingWindowLog, reserveSlidingWindowSlot } from "@/lib/services/rateLimit/slidingWindowLog";
import { RateLimitExceededError } from "@/lib/services/rateLimitService";
import { startMongoContainer } from "../mongoContainer";

describe("rate limiting (real MongoDB via Docker)", () => {
  let stop: () => Promise<void>;
  let collection: Collection<RateLimitDocument>;
  let limits: RateLimitRepository;

  beforeAll(async () => {
    const mongo = await startMongoContainer();
    stop = mongo.stop;
    const db = mongo.client.db("prism-test");
    await ensureIndexes(db);
    collection = db.collection<RateLimitDocument>("rateLimits");
    limits = new RateLimitRepository(async () => collection);
  }, 120_000);

  afterAll(async () => {
    await stop();
  }, 30_000);

  describe("checkTokenBucket", () => {
    it("allows a burst up to capacity and rejects the next call", async () => {
      const rule = { key: "ratelimit:test:token-bucket:burst", capacity: 3, refillRatePerSecond: 1 / 60 };

      await checkTokenBucket(rule, limits);
      await checkTokenBucket(rule, limits);
      await checkTokenBucket(rule, limits);

      await expect(checkTokenBucket(rule, limits)).rejects.toThrow(RateLimitExceededError);
    });

    it("sets a TTL on the bucket key so an idle bucket doesn't linger forever", async () => {
      const rule = { key: "ratelimit:test:token-bucket:ttl", capacity: 5, refillRatePerSecond: 1 / 60 };
      await checkTokenBucket(rule, limits);

      const stored = await collection.findOne({ _id: rule.key });
      expect(stored!.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });

    it("tracks separate keys independently", async () => {
      const ruleA = { key: "ratelimit:test:token-bucket:independent-a", capacity: 1, refillRatePerSecond: 1 / 60 };
      const ruleB = { key: "ratelimit:test:token-bucket:independent-b", capacity: 1, refillRatePerSecond: 1 / 60 };

      await checkTokenBucket(ruleA, limits);
      await expect(checkTokenBucket(ruleA, limits)).rejects.toThrow(RateLimitExceededError);

      await expect(checkTokenBucket(ruleB, limits)).resolves.toBeUndefined();
    });

    it("reports a positive retryAfterSeconds on the thrown error", async () => {
      const rule = { key: "ratelimit:test:token-bucket:retry-after", capacity: 1, refillRatePerSecond: 1 / 30 };
      await checkTokenBucket(rule, limits);

      try {
        await checkTokenBucket(rule, limits);
        throw new Error("expected checkTokenBucket to throw");
      } catch (error) {
        expect(error).toBeInstanceOf(RateLimitExceededError);
        expect((error as RateLimitExceededError).retryAfterSeconds).toBeGreaterThan(0);
      }
    });
  });

  describe("checkSlidingWindowLog", () => {
    it("allows calls up to the limit and rejects the next one", async () => {
      const rule = { key: "ratelimit:test:sliding-window:allow-then-reject", limit: 3, windowSeconds: 60 };

      await checkSlidingWindowLog(rule, limits);
      await checkSlidingWindowLog(rule, limits);
      await checkSlidingWindowLog(rule, limits);

      await expect(checkSlidingWindowLog(rule, limits)).rejects.toThrow(RateLimitExceededError);
    });

    it("does not grow the log past `limit` when repeatedly rejected", async () => {
      const rule = { key: "ratelimit:test:sliding-window:bounded", limit: 2, windowSeconds: 60 };
      await checkSlidingWindowLog(rule, limits);
      await checkSlidingWindowLog(rule, limits);

      for (let i = 0; i < 5; i++) {
        await expect(checkSlidingWindowLog(rule, limits)).rejects.toThrow(RateLimitExceededError);
      }

      const stored = await collection.findOne({ _id: rule.key });
      expect(stored!.hits).toHaveLength(2);
    });

    it("tracks separate keys independently", async () => {
      const ruleA = { key: "ratelimit:test:sliding-window:independent-a", limit: 1, windowSeconds: 60 };
      const ruleB = { key: "ratelimit:test:sliding-window:independent-b", limit: 1, windowSeconds: 60 };

      await checkSlidingWindowLog(ruleA, limits);
      await expect(checkSlidingWindowLog(ruleA, limits)).rejects.toThrow(RateLimitExceededError);

      await expect(checkSlidingWindowLog(ruleB, limits)).resolves.toBeUndefined();
    });

    it("reports a positive retryAfterSeconds on the thrown error", async () => {
      const rule = { key: "ratelimit:test:sliding-window:retry-after", limit: 1, windowSeconds: 30 };
      await checkSlidingWindowLog(rule, limits);

      try {
        await checkSlidingWindowLog(rule, limits);
        throw new Error("expected checkSlidingWindowLog to throw");
      } catch (error) {
        expect(error).toBeInstanceOf(RateLimitExceededError);
        expect((error as RateLimitExceededError).retryAfterSeconds).toBeGreaterThan(0);
      }
    });

    it("admits calls again once the window has passed", async () => {
      const rule = { key: "ratelimit:test:sliding-window:expiry", limit: 1, windowSeconds: 1 };
      await checkSlidingWindowLog(rule, limits);
      await expect(checkSlidingWindowLog(rule, limits)).rejects.toThrow(RateLimitExceededError);

      await new Promise((resolve) => setTimeout(resolve, 1_100));

      await expect(checkSlidingWindowLog(rule, limits)).resolves.toBeUndefined();
    });

    it("gives back only the released slot", async () => {
      const rule = { key: "ratelimit:test:sliding-window:release", limit: 2, windowSeconds: 60 };
      await checkSlidingWindowLog(rule, limits);
      const release = await reserveSlidingWindowSlot(rule, limits);
      await release();

      await checkSlidingWindowLog(rule, limits);
      await expect(checkSlidingWindowLog(rule, limits)).rejects.toThrow(RateLimitExceededError);
    });
  });

  describe("50 calls at once on a new key", () => {
    const admitted = (results: PromiseSettledResult<void>[]) => results.filter((r) => r.status === "fulfilled").length;

    it("sliding window admits exactly the limit", async () => {
      const rule = { key: "ratelimit:test:parallel:sliding", limit: 5, windowSeconds: 60 };
      const results = await Promise.allSettled(Array.from({ length: 50 }, () => checkSlidingWindowLog(rule, limits)));

      expect(admitted(results)).toBe(5);
      for (const result of results) {
        if (result.status === "rejected") expect(result.reason).toBeInstanceOf(RateLimitExceededError);
      }
    });

    it("token bucket admits exactly its capacity", async () => {
      const rule = { key: "ratelimit:test:parallel:bucket", capacity: 5, refillRatePerSecond: 1 / 3600 };
      const results = await Promise.allSettled(Array.from({ length: 50 }, () => checkTokenBucket(rule, limits)));

      expect(admitted(results)).toBe(5);
      for (const result of results) {
        if (result.status === "rejected") expect(result.reason).toBeInstanceOf(RateLimitExceededError);
      }
    });
  });

  it("has an expiry index, so MongoDB removes old counters", async () => {
    const indexes = await collection.indexes();
    expect(indexes).toContainEqual(expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }));
  });
});
