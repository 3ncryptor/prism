import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import path from "node:path";

const AI_FOLDER = path.join(process.cwd(), "ai");
const START_TIMEOUT_MS = 30_000;

async function findFreePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** The real Python service, with the test-only job type from ai/tests/jobs.py. Needs `uv sync` in ai/. */
export async function startAiService(env: { MONGODB_URI: string; AI_SERVICE_SECRET: string; PRETEND_ASSISTANT?: string }, fixedPort?: number) {
  const port = fixedPort ?? (await findFreePort());
  const python = path.join(AI_FOLDER, ".venv/bin/python");
  const service = spawn(python, ["-m", "uvicorn", "tests.jobs_app:app", "--port", String(port)], {
    cwd: AI_FOLDER,
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let log = "";
  service.stderr.on("data", (chunk) => (log += chunk));
  service.once("error", (error) => (log += `${error.message}. Run "uv sync" in ai/ first`));
  const exited = new Promise((resolve) => service.once("close", resolve));

  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!(await fetch(`${url}/internal/health`).catch(() => null))?.ok) {
    if (Date.now() > deadline || service.exitCode !== null) {
      service.kill();
      throw new Error(`The AI service did not start: ${log}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return {
    url,
    stop: async () => {
      service.kill();
      await exited;
    },
  };
}
