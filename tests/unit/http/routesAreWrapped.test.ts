import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { findUnwrappedHandlers } from "../../helpers/routeExports";

const API_FOLDER = join(process.cwd(), "app/api");

/** Auth.js brings its own checks; the health check must work without a session. */
const EXCEPTIONS = ["auth/[...nextauth]/route.ts", "health/route.ts"];

const routes = readdirSync(API_FOLDER, { recursive: true, encoding: "utf8" })
  .map((path) => path.split(sep).join("/"))
  .filter((path) => /(^|\/)route\.(ts|tsx|js)$/.test(path) && !EXCEPTIONS.includes(path));
const officerRoutes = routes.filter((path) => path.startsWith("admin/"));
const otherRoutes = routes.filter((path) => !path.startsWith("admin/"));

const read = (path: string) => readFileSync(join(API_FOLDER, path), "utf8");

describe("every API route goes through a shared wrapper", () => {
  it("finds the routes", () => {
    expect(officerRoutes.length).toBeGreaterThan(0);
    expect(otherRoutes.length).toBeGreaterThan(0);
  });

  it.each(officerRoutes)("app/api/%s only exports officer handlers", (path) => {
    expect(findUnwrappedHandlers(read(path), ["officerRoute"])).toEqual([]);
  });

  it.each(otherRoutes)("app/api/%s only exports wrapped handlers", (path) => {
    expect(findUnwrappedHandlers(read(path), ["studentRoute", "accountRoute", "publicRoute"])).toEqual([]);
  });
});

describe("findUnwrappedHandlers", () => {
  const imported = 'import { officerRoute, publicRoute } from "@/lib/http/apiRoute";\n';

  it("accepts a wrapped handler, settings and files that are not built yet", () => {
    expect(findUnwrappedHandlers(`${imported}export const GET = officerRoute(async () => x);`, ["officerRoute"])).toEqual([]);
    expect(findUnwrappedHandlers("export const maxDuration = 60;", ["officerRoute"])).toEqual([]);
    expect(findUnwrappedHandlers("export {};", ["officerRoute"])).toEqual([]);
  });

  it.each([
    ["a plain function", "export async function GET() {}", "GET"],
    ["an arrow function", "export const POST = async () => x;", "POST"],
    ["another wrapper", `${imported}export const GET = publicRoute(h);`, "GET"],
    ["a wrapper from somewhere else", 'import { officerRoute } from "./own";\nexport const GET = officerRoute(h);', "GET"],
    ["a renamed import", 'import { publicRoute as officerRoute } from "@/lib/http/apiRoute";\nexport const GET = officerRoute(h);', "GET"],
    ["a named export", `${imported}const GET = officerRoute(h);\nexport { GET };`, "GET"],
    ["a re-export", 'export { DELETE } from "./other";', "DELETE"],
    ["a star export", 'export * from "./other";', "*"],
    ["destructuring", "export const { GET, POST } = handlers;", "{ GET, POST }"],
  ])("reports %s", (_name, source, expected) => {
    expect(findUnwrappedHandlers(source, ["officerRoute"])).toEqual([expected]);
  });
});
