import { ObjectId, type Db } from "mongodb";
import { getDb } from "@/lib/db/client";

export interface AvailableStudent {
  id: string;
  name: string;
  branch: string | null;
  createdAt: Date;
  /** A resume that companies' jobs are matched with. */
  hasResume: boolean;
}

interface UserFields {
  name: string;
  createdAt: Date;
  facts?: { branch?: { value: string } | null } | null;
}

/** The students who look for a placement now, without those already placed (section 8.3). */
export class StudentStandingRepository {
  constructor(private readonly getDatabase: () => Promise<Db>) {}

  async hasStudents(): Promise<boolean> {
    return (await (await this.getDatabase()).collection("users").findOne({ role: "STUDENT" }, { projection: { _id: 1 } })) !== null;
  }

  /** By name. The same filters as ai/prism/store/run_inputs.py, which chooses the students of a run. */
  async listAvailable(): Promise<AvailableStudent[]> {
    const db = await this.getDatabase();
    const placed = await this.listPlaced(db);
    const [users, withResume] = await Promise.all([
      db
        .collection<UserFields & { _id: ObjectId; role: string; availableForPlacement?: boolean }>("users")
        .find({ role: "STUDENT", availableForPlacement: { $ne: false }, _id: { $nin: placed.map((id) => new ObjectId(id)) } })
        .project<UserFields & { _id: unknown }>({ name: 1, createdAt: 1, "facts.branch": 1 })
        .sort({ name: 1, _id: 1 })
        .toArray(),
      db.collection("resumes").distinct("studentId", { isPublished: true, activeVersionId: { $ne: null } }),
    ]);
    const hasResume = new Set<string>(withResume);
    return users.map(({ _id, name, createdAt, facts }) => {
      const id = String(_id);
      return { id, name, createdAt, branch: facts?.branch?.value ?? null, hasResume: hasResume.has(id) };
    });
  }

  private async listPlaced(db: Db): Promise<string[]> {
    const [accepted, byHand] = await Promise.all([
      db.collection("shortlists").distinct("studentId", { stage: "ACCEPTED" }),
      db.collection("placements").distinct("studentId"),
    ]);
    return [...new Set<string>([...accepted, ...byHand])];
  }
}

export const studentStandingRepository = new StudentStandingRepository(getDb);
