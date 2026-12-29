import { ObjectId, type Db } from "mongodb";
import { listStudents } from "@/lib/services/studentListService";
import { studentFilterSchema } from "@/lib/schemas/studentList";
import { codeOf, dataOf } from "../resumes/api";
import { signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";
import { officerApi as api } from "./api";
import { addMadeUpRun } from "./results";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));
jest.setTimeout(60_000);

const JOB = { company: " Globex ", role: "Data Analyst", lakhs: 8.5, on: "2026-12-20" };

describe("placement by hand", () => {
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => {
    ({ db, stop } = await startTestDatabase());
    process.env.AI_SERVICE_SECRET = "x".repeat(64);
    // Nothing here needs the AI service.
    process.env.AI_SERVICE_URL = "http://127.0.0.1:9";
  }, 60_000);
  afterAll(() => stop());
  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: new ObjectId().toString(), role: "ADMIN" };
  });

  const addTwo = () => addMadeUpRun(db, [{ name: "Asha", group: "GOOD" }, { name: "Bela", group: "GOOD" }]);
  const view = async (name: string) => {
    const { students, counts } = await listStudents(studentFilterSchema.parse({ view: name }));
    return { names: students.map((student) => student.name), count: counts[name as keyof typeof counts] };
  };

  it("counts the same on the student's page, the list and Today, and can be undone", async () => {
    const { ids: [asha] } = await addTwo();

    expect(dataOf(await api.place(asha, JOB)).placement).toMatchObject({ company: "Globex", lakhs: 8.5 });

    const page = dataOf(await api.student(asha));
    expect(page.student.status).toBe("PLACED");
    expect(page.mainReason).toBe("PLACED");
    expect(page.placement).toMatchObject({ company: "Globex", role: "Data Analyst", lakhs: 8.5, isByHand: true });
    expect(await view("PLACED")).toEqual({ names: ["Asha"], count: 1 });
    expect(dataOf(await api.today())).toMatchObject({ students: 1, kpis: { placed: { value: 1, of: 2 } } });

    await api.unplace(asha);
    expect((await api.unplace(asha)).status).toBe(200);
    expect(dataOf(await api.student(asha))).toMatchObject({ student: { status: "NOT_PLACED" }, placement: null });
    expect(dataOf(await api.today()).kpis?.placed).toMatchObject({ value: 0, of: 2 });
    const actions = await db.collection("auditLogs").find({ targetId: asha }).sort({ createdAt: 1 }).toArray();
    expect(actions.map(({ action }) => action)).toEqual(["STUDENT_PLACED", "STUDENT_PLACEMENT_UNDONE"]);
  });

  it("an accepted offer places the student, and a sent list is in process", async () => {
    const { jobId, ids: [asha, bela] } = await addTwo();
    await api.shortlist(jobId, asha);
    await api.shortlist(jobId, bela);
    await api.recordOutcomes(jobId, { studentIds: [asha, bela], stage: "SENT" });
    await api.recordOutcomes(jobId, { studentIds: [asha], stage: "ACCEPTED" });

    expect(await view("PLACED")).toEqual({ names: ["Asha"], count: 1 });
    expect(await view("IN_PROCESS")).toEqual({ names: ["Bela"], count: 1 });
    const page = dataOf(await api.student(asha));
    expect(page.placement).toMatchObject({ company: "Acme", role: "AI Engineer Intern", isByHand: false });
    expect(dataOf(await api.student(bela)).student.status).toBe("IN_PROCESS");
    // It would hide which of the two is true.
    expect(codeOf(await api.place(asha, JOB))).toEqual([409, "CONFLICT"]);

    await api.recordOutcomes(jobId, { studentIds: [bela], reason: "OTHER" });
    expect(dataOf(await api.student(bela)).student.status).toBe("NOT_PLACED");
    expect((await view("IN_PROCESS")).count).toBe(0);

    // The company screens count the same two students.
    const [row] = dataOf(await api.companies()).companies;
    expect(row).toMatchObject({ name: "Acme", sent: 2, offers: 1, daysToShortlist: 0 });
    const { jobs, stops } = dataOf(await api.company(row.id));
    expect(jobs).toMatchObject([{ matches: { good: 2, eligible: 2 }, sent: 2, offers: 1 }]);
    expect(stops).toEqual([{ reason: "OTHER", students: 1 }]);
  });

  it("refuses wrong input and people who are not students", async () => {
    const { ids: [asha] } = await addTwo();
    for (const wrong of [{ ...JOB, company: " " }, { ...JOB, lakhs: -1 }, { ...JOB, on: "2999-01-01" }, { ...JOB, on: "soon" }]) {
      expect(codeOf(await api.place(asha, wrong))).toEqual([400, "INVALID"]);
    }
    expect(codeOf(await api.place(new ObjectId().toHexString(), JOB))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.unplace("none"))).toEqual([404, "NOT_FOUND"]);
    expect(await db.collection("placements").countDocuments()).toBe(0);
  });
});
