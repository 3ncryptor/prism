// Runs the matching code of v0.1, unchanged, on the input that evals/v01.py prepares.
// Usage: node v01_run.mjs <folder with the old code>, JSON in on stdin, JSON out on stdout.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const oldCode = path.resolve(process.argv[2]);

// The old files import each other as "@/lib/...", which only Next.js understands.
registerHooks({
  resolve(name, context, next) {
    if (!name.startsWith("@/")) return next(name, context);
    const file = path.join(oldCode, `${name.slice(2)}.ts`);
    if (!existsSync(file)) throw new Error(`v0.1 has no ${name}`);
    return next(pathToFileURL(file).href, context);
  },
});

const load = (file) => import(pathToFileURL(path.join(oldCode, file)).href);
const { evaluateMatch } = await load("lib/matching/matchingEngine.ts");
const { selectResumeForJob } = await load("lib/matching/selectResumeForJob.ts");
const { SCORING_V1_DEFAULTS } = await load("lib/config/matchingDefaults.ts");

const { jobs, students } = JSON.parse(readFileSync(0, "utf8"));
const scores = {};
for (const job of jobs) {
  scores[job.id] = {};
  for (const student of students) {
    // v0.1 looks at one resume: the one tagged for this role, or one without a tag.
    const chosen = selectResumeForJob(job.role, student.resumes);
    if (!chosen) continue;
    const found = new Map(job.keys.map((key, i) => [key, evidence(student.found[job.id][i])]));
    const result = evaluateMatch(chosen.profile, job.profile, SCORING_V1_DEFAULTS, found);
    scores[job.id][chosen.id] = result.score;
  }
}
process.stdout.write(JSON.stringify(scores));

function evidence([score, secondBestScore, featureType]) {
  return { score, secondBestScore, featureType, text: "" };
}
