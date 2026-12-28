import type { Result } from "@/lib/http/result";

/** Saves a file from the web API. A plain link would save the error answer as the file. Returns what went wrong. */
export async function downloadFile(path: string): Promise<string | null> {
  try {
    const response = await fetch(path);
    if (!response.ok) {
      const result = (await response.json()) as Result<never>;
      return result.ok ? null : result.error.message;
    }
    const [, name = "export.csv"] = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/) ?? [];
    const url = URL.createObjectURL(await response.blob());
    Object.assign(document.createElement("a"), { href: url, download: name }).click();
    URL.revokeObjectURL(url);
    return null;
  } catch {
    return "The file could not be saved. Check your connection and try again.";
  }
}
