import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import { GridFSBucket, ObjectId, type GridFSFile } from "mongodb";
import { getDb } from "@/lib/db/client";
import { ApiError } from "@/lib/http/errors";

/** Vercel refuses requests over 4.5 MB (buildPlan.md section 9). */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
const PDF_SIGNATURE = "%PDF";
const BUCKET_NAME = "files";

export type FileKind = "RESUME" | "JD";

/** Who is asking. An owner reaches only their own files; anyone else's look as if they don't exist. */
export type FileAccess = { ownerId: string } | { anyOwner: true };

interface FileMetadata {
  ownerId: string;
  kind: FileKind;
  sha256: string;
}

export interface StoredFile extends FileMetadata {
  id: string;
  /** Random. The name the person gave the file is never used, because it often holds their own name. */
  name: string;
  size: number;
  createdAt: Date;
}

export class FileRejectedError extends ApiError {
  constructor(message: string) {
    super("INVALID", message, { file: message });
    this.name = "FileRejectedError";
  }
}

/** Looks at the content. The file's name and the type the browser sends can say anything. */
function checkPdf(data: Uint8Array): void {
  if (data.byteLength > MAX_FILE_BYTES) throw new FileRejectedError("The file is larger than 4 MB.");
  const start = Buffer.from(data.subarray(0, PDF_SIGNATURE.length)).toString("latin1");
  if (start !== PDF_SIGNATURE) throw new FileRejectedError("The file is not a PDF.");
}

async function getBucket(): Promise<GridFSBucket> {
  return new GridFSBucket(await getDb(), { bucketName: BUCKET_NAME });
}

function toStoredFile(file: GridFSFile): StoredFile {
  const { ownerId, kind, sha256 } = file.metadata as unknown as FileMetadata;
  return { id: file._id.toString(), name: file.filename, size: file.length, createdAt: file.uploadDate, ownerId, kind, sha256 };
}

async function findFile(bucket: GridFSBucket, id: string, access: FileAccess): Promise<GridFSFile | null> {
  if (!ObjectId.isValid(id)) return null;
  const owner = "ownerId" in access ? { "metadata.ownerId": access.ownerId } : {};
  return bucket.find({ _id: new ObjectId(id), ...owner }).next();
}

export async function saveFile(input: { data: Uint8Array; ownerId: string; kind: FileKind }): Promise<StoredFile> {
  const { data, ownerId, kind } = input;
  checkPdf(data);

  const bucket = await getBucket();
  const metadata: FileMetadata = { ownerId, kind, sha256: createHash("sha256").update(data).digest("hex") };
  const upload = bucket.openUploadStream(`${randomUUID()}.pdf`, { metadata: { ...metadata } });
  try {
    await pipeline(Readable.from([Buffer.from(data)]), upload);
  } catch (error) {
    // Removes the parts already written. Also throws, because there is no file record yet, but the
    // first error is the one worth reporting. `upload.abort()` refuses once all parts are sent.
    await bucket.delete(upload.id).catch(() => undefined);
    throw error;
  }

  if (!upload.gridFSFile) throw new Error("GridFS finished without a file record");
  return toStoredFile(upload.gridFSFile);
}

/** Null when there is no such file, or it isn't yours. */
export async function readFile(id: string, access: FileAccess): Promise<{ file: StoredFile; data: Buffer } | null> {
  const bucket = await getBucket();
  const file = await findFile(bucket, id, access);
  if (!file) return null;
  return { file: toStoredFile(file), data: await buffer(bucket.openDownloadStream(file._id)) };
}

/** False when there is no such file, or it isn't yours. */
export async function deleteFile(id: string, access: FileAccess): Promise<boolean> {
  const bucket = await getBucket();
  const file = await findFile(bucket, id, access);
  if (!file) return false;
  await bucket.delete(file._id);
  return true;
}
