import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";

const exec = promisify(execFile);

const ACCESS_KEY = "test-access-key";
const SECRET_KEY = "test-secret-key-12345";
const BUCKET = "test-bucket";

/**
 * Real S3-API integration test fixture, same pattern as mongoContainer.ts.
 * Uses RustFS because the MinIO images were removed from Docker Hub.
 */
export async function startS3Container(): Promise<{
  endpoint: string;
  accessKey: string;
  secretKey: string;
  bucket: string;
  stop: () => Promise<void>;
}> {
  const { stdout } = await exec("docker", [
    "run",
    "--rm",
    "-d",
    "-p",
    "0:9000",
    "-e",
    `RUSTFS_ACCESS_KEY=${ACCESS_KEY}`,
    "-e",
    `RUSTFS_SECRET_KEY=${SECRET_KEY}`,
    "rustfs/rustfs:1.0.3",
  ]);
  const containerId = stdout.trim();

  const { stdout: portOutput } = await exec("docker", ["port", containerId, "9000/tcp"]);
  const port = portOutput.trim().split(":").pop();
  const endpoint = `http://127.0.0.1:${port}`;

  await createBucketWhenReady(endpoint);

  return {
    endpoint,
    accessKey: ACCESS_KEY,
    secretKey: SECRET_KEY,
    bucket: BUCKET,
    stop: async () => {
      await exec("docker", ["stop", containerId]);
    },
  };
}

async function createBucketWhenReady(endpoint: string, timeoutMs = 30_000): Promise<void> {
  const client = new S3Client({
    endpoint,
    region: "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId: ACCESS_KEY, secretAccessKey: SECRET_KEY },
  });
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  try {
    while (Date.now() < deadline) {
      try {
        await client.send(new CreateBucketCommand({ Bucket: BUCKET }));
        return;
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  } finally {
    client.destroy();
  }
  throw new Error(`S3 container did not become ready in time: ${String(lastError)}`);
}
