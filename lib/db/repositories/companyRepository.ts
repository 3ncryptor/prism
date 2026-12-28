import { randomUUID } from "node:crypto";
import { MongoServerError, type Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import { ApiError } from "@/lib/http/errors";
import { companyNameKey, companySchema, type Company } from "@/lib/schemas/company";

const DUPLICATE_KEY = 11000;

export class CompanyExistsError extends ApiError {
  constructor() {
    const message = "A company with this name is already on the list.";
    super("CONFLICT", message, { name: message });
    this.name = "CompanyExistsError";
  }
}

export class CompanyRepository {
  constructor(private readonly getCollection: () => Promise<Collection<Company>>) {}

  /** Throws CompanyExistsError for the same name, whatever its case and spaces. */
  async create(name: string): Promise<Company> {
    const now = new Date();
    const company: Company = { _id: randomUUID(), name, nameKey: companyNameKey(name), notes: "", createdAt: now, updatedAt: now };
    try {
      await (await this.getCollection()).insertOne(company);
    } catch (error) {
      if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) throw new CompanyExistsError();
      throw error;
    }
    return company;
  }

  async list(): Promise<Company[]> {
    const companies = await (await this.getCollection()).find().sort({ nameKey: 1 }).toArray();
    return companies.map((company) => companySchema.parse(company));
  }

  async findById(id: string): Promise<Company | null> {
    const company = await (await this.getCollection()).findOne({ _id: id });
    return company ? companySchema.parse(company) : null;
  }

  /** False when there is no such company. */
  async setNotes(id: string, notes: string): Promise<boolean> {
    const result = await (await this.getCollection()).updateOne({ _id: id }, { $set: { notes, updatedAt: new Date() } });
    return result.matchedCount === 1;
  }
}

export const companyRepository = new CompanyRepository(async () => (await getDb()).collection<Company>("companies"));
