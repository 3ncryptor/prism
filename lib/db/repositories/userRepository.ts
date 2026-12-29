import { Collection, MongoServerError, ObjectId } from "mongodb";
import { getDb } from "@/lib/db/client";
import { ApiError } from "@/lib/http/errors";
import type { StudentFacts, User, UserRole } from "@/lib/schemas/user";

const DUPLICATE_KEY = 11000;

export class EmailAlreadyRegisteredError extends ApiError {
  constructor() {
    super("CONFLICT", "An account with this email already exists.");
    this.name = "EmailAlreadyRegisteredError";
  }
}

export interface UserDocument {
  _id: ObjectId;
  email: string;
  name: string;
  role: UserRole;
  passwordHash: string;
  /** Missing on accounts made before session versions, which counts as 0. */
  sessionVersion?: number;
  phone?: string;
  facts?: StudentFacts;
  availableForPlacement?: boolean;
  newsSeenAt?: Date;
  emailVerified?: Date;
  createdAt: Date;
  updatedAt: Date;
}

function toUser(doc: UserDocument): User {
  return {
    _id: doc._id.toString(),
    email: doc.email,
    name: doc.name,
    role: doc.role,
    passwordHash: doc.passwordHash,
    sessionVersion: doc.sessionVersion ?? 0,
    phone: doc.phone,
    facts: doc.facts,
    availableForPlacement: doc.availableForPlacement,
    newsSeenAt: doc.newsSeenAt,
    emailVerified: doc.emailVerified,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class UserRepository {
  constructor(private readonly getCollection: () => Promise<Collection<UserDocument>>) {}

  async findByEmail(email: string): Promise<User | null> {
    const collection = await this.getCollection();
    const doc = await collection.findOne({ email });
    return doc ? toUser(doc) : null;
  }

  async findById(id: string): Promise<User | null> {
    const collection = await this.getCollection();
    const doc = await collection.findOne({ _id: new ObjectId(id) });
    return doc ? toUser(doc) : null;
  }

  /** Batch lookup for admin result tables — avoids N individual queries. */
  async findByIds(ids: string[]): Promise<User[]> {
    if (ids.length === 0) return [];
    const collection = await this.getCollection();
    const docs = await collection.find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray();
    return docs.map(toUser);
  }

  /**
   * `emailVerified` defaults to "now" (already verified) when omitted —
   * every existing caller (seed, admin-provisioning) creates accounts that
   * never went through self-serve signup, so there's nothing to verify.
   * Only `signupService` passes `emailVerified: null` explicitly.
   */
  async create(input: { email: string; name: string; passwordHash: string; role: UserRole; emailVerified?: Date | null }): Promise<User> {
    const collection = await this.getCollection();
    const now = new Date();
    const { emailVerified, ...rest } = input;
    const doc: UserDocument = {
      _id: new ObjectId(),
      ...rest,
      sessionVersion: 0,
      emailVerified: emailVerified === undefined ? now : (emailVerified ?? undefined),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await collection.insertOne(doc);
    } catch (error) {
      // Two sign-ups with one email at the same time: the unique index stops the second.
      if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) throw new EmailAlreadyRegisteredError();
      throw error;
    }
    return toUser(doc);
  }

  /** Used by scripts/seed.ts so re-running the seed is idempotent. Always
   * verified — seeded accounts never go through self-serve signup. */
  async upsertByEmail(input: { email: string; name: string; passwordHash: string; role: UserRole }): Promise<User> {
    const collection = await this.getCollection();
    const now = new Date();
    const result = await collection.findOneAndUpdate(
      { email: input.email },
      {
        $set: {
          name: input.name,
          passwordHash: input.passwordHash,
          role: input.role,
          emailVerified: now,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
        $inc: { sessionVersion: 1 },
      },
      { upsert: true, returnDocument: "after" },
    );
    if (!result) {
      throw new Error(`upsertByEmail failed to return a document for ${input.email}`);
    }
    return toUser(result);
  }

  /** marks a self-serve signup verified after the emailed link is clicked. */
  async markEmailVerified(userId: string): Promise<void> {
    const collection = await this.getCollection();
    await collection.findOneAndUpdate({ _id: new ObjectId(userId) }, { $set: { emailVerified: new Date(), updatedAt: new Date() } });
  }

  async rename(userId: string, name: string): Promise<User | null> {
    const collection = await this.getCollection();
    const doc = await collection.findOneAndUpdate(
      { _id: new ObjectId(userId) },
      { $set: { name, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    return doc ? toUser(doc) : null;
  }

  /** For the student's own facts page. Replaces all of them. */
  async replaceFacts(userId: string, input: { facts: StudentFacts; phone: string | null; availableForPlacement: boolean }): Promise<User | null> {
    const collection = await this.getCollection();
    const { phone, ...rest } = input;
    const doc = await collection.findOneAndUpdate(
      { _id: new ObjectId(userId) },
      { $set: { ...rest, ...(phone && { phone }), updatedAt: new Date() }, ...(!phone && { $unset: { phone: "" } }) },
      { returnDocument: "after" },
    );
    return doc ? toUser(doc) : null;
  }

  async markNewsSeen(userId: string): Promise<void> {
    await (await this.getCollection()).updateOne({ _id: new ObjectId(userId) }, { $set: { newsSeenAt: new Date() } });
  }

  /** Also raises the session version, so every open session ends (sessionCheck.ts). */
  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    const collection = await this.getCollection();
    await collection.findOneAndUpdate({ _id: new ObjectId(userId) }, { $set: { passwordHash, updatedAt: new Date() }, $inc: { sessionVersion: 1 } });
  }

  /** By name. */
  async listOfficers(): Promise<User[]> {
    const docs = await (await this.getCollection()).find({ role: "ADMIN" }).sort({ name: 1, _id: 1 }).toArray();
    return docs.map(toUser);
  }

  async countOfficers(): Promise<number> {
    return (await this.getCollection()).countDocuments({ role: "ADMIN" });
  }

  /** Ends every open session too, because sessionCheck.ts no longer finds the user. */
  async remove(userId: string): Promise<void> {
    await (await this.getCollection()).deleteOne({ _id: new ObjectId(userId) });
  }
}

async function defaultCollection(): Promise<Collection<UserDocument>> {
  const db = await getDb();
  return db.collection<UserDocument>("users");
}

export const userRepository = new UserRepository(defaultCollection);
