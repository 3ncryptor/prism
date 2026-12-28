import {
  uploadFile,
  downloadFile,
  getPresignedDownloadUrl,
  buildResumeKey,
  buildJobKey,
  resetS3ClientForTests,
} from "@/lib/storage/s3Client";
import { startS3Container } from "../s3Container";

describe("s3Client (real S3 API in Docker)", () => {
  let stop: () => Promise<void>;

  beforeAll(async () => {
    const s3 = await startS3Container();
    stop = s3.stop;
    process.env.S3_ENDPOINT = s3.endpoint;
    process.env.S3_BUCKET = s3.bucket;
    process.env.S3_ACCESS_KEY = s3.accessKey;
    process.env.S3_SECRET_KEY = s3.secretKey;
    resetS3ClientForTests();
  }, 60_000);

  afterAll(async () => {
    await stop();
  }, 30_000);

  it("buildResumeKey/buildJobKey match buildPlan.md §5.1's convention", () => {
    expect(buildResumeKey("student-1", "resume-1", "pdf")).toBe(
      "resumes/student-1/resume-1/original.pdf",
    );
    expect(buildJobKey("job-1", "docx")).toBe("jds/job-1/original.docx");
  });

  it("uploadFile then downloadFile round-trips the same bytes", async () => {
    const key = buildResumeKey("student-2", "resume-2", "pdf");
    const content = Buffer.from("%PDF-1.4 fake resume content");

    await uploadFile(key, content, "application/pdf");
    const downloaded = await downloadFile(key);

    expect(downloaded.equals(content)).toBe(true);
  });

  it("getPresignedDownloadUrl returns a URL that actually fetches the content", async () => {
    const key = buildResumeKey("student-3", "resume-3", "pdf");
    const content = Buffer.from("presigned url test content");
    await uploadFile(key, content, "application/pdf");

    const url = await getPresignedDownloadUrl(key, 60);
    const response = await fetch(url);
    const body = Buffer.from(await response.arrayBuffer());

    expect(response.ok).toBe(true);
    expect(body.equals(content)).toBe(true);
  });
});
