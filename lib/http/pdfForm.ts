import { MAX_FILE_BYTES } from "@/lib/files/store";
import { ApiError } from "@/lib/http/errors";

/** Room for the other parts of the form. */
const MAX_BODY_BYTES = MAX_FILE_BYTES + 100_000;

const invalid = (message: string) => new ApiError("INVALID", message, { file: message });

/**
 * Reads a multipart form with a PDF in `file`. The size is checked first, so a huge body is not
 * read into memory. `readFields` runs before the file is read, so its errors come first.
 */
export async function readPdfForm<T>(
  request: Request,
  readFields: (form: FormData) => T,
): Promise<T & { fileName: string; data: Uint8Array }> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) throw invalid("The file is larger than 4 MB.");
  const form = await request.formData().catch(() => null);
  if (!form) throw new ApiError("INVALID", "Send a form with a PDF file.");

  const fields = readFields(form);
  const file = form.get("file");
  if (!(file instanceof File)) throw invalid("Choose a PDF file.");
  return { ...fields, fileName: file.name, data: new Uint8Array(await file.arrayBuffer()) };
}
