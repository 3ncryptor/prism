"use strict";
/* The same maths as ai/prism/engine/score.py and groups.py, on the saved readings. No AI runs when a
   number changes, so every student can be placed again while the slider moves. */
const DEFAULTS = { good: 55, strong: 75, misses: 1, listed: 0.35, nice: 0.2 };
const PRESETS = [
  ["Strict", { good: 65, strong: 80, misses: 0, listed: 0.25, nice: 0.2 }],
  ["Balanced", DEFAULTS],
  ["Wide net", { good: 45, strong: 75, misses: 2, listed: 0.5, nice: 0.2 }],
];
const RANKED = STUDENTS.filter((s) => s.id < 62); // could apply, and nothing left to settle
const markOf = (level, t) => [0, t.listed, 0.8, 1][level];
const avg = (pairs) => pairs.reduce((a, [v, w]) => a + v * w, 0) / pairs.reduce((a, [, w]) => a + w, 0);

function rawScore(levels, t) {
  const pairs = (nice) => REQS.flatMap((r, k) => ((r.kind === "Nice") === nice ? [[markOf(levels[k], t), r.kind === "Core" ? 2 : 1]] : []));
  return 100 * ((1 - t.nice) * avg(pairs(false)) + t.nice * avg(pairs(true)));
}
// Made-up starting scores, so that the default settings give 14 Strong, 22 Good, 19 Partial and 7 Few
const START = (i) => (i < 14 ? 95 - i * 1.4 : i < 36 ? 74 - (i - 14) * 0.88 : i < 55 ? 54 - (i - 36) : 33 - (i - 55) * 3);
const scoreOf = (s, t) => Math.max(0, Math.min(100, START(s.id) + rawScore(s.m, t) - rawScore(s.m, DEFAULTS)));
const CORE = REQS.flatMap((r, k) => (r.kind === "Core" ? [k] : []));

function groupOf(s, t) {
  const score = scoreOf(s, t), misses = CORE.filter((k) => markOf(s.m[k], t) < 0.5).length;
  if (score >= t.strong && CORE.every((k) => s.m[k] > 1)) return 0;
  if (score >= t.good && misses <= t.misses) return 1;
  return score >= 35 ? 2 : 3;
}
function placeAll(t) { RANKED.forEach((s) => { s.score = scoreOf(s, t); s.g = groupOf(s, t); }); }
const isFound = (g) => g < 2;
const byRank = (a, b) => a.g - b.g || (b.score ?? 0) - (a.score ?? 0) || a.id - b.id;

// Students a company hired, or the team added by hand, although Prism had put them below Good
const MISSED = [37, 39, 41, 44, 48, 50, 53, 56, 60];
const foundAgain = () => MISSED.filter((id) => isFound(STUDENTS[id].g)).length;

/* Why a student is where they are, from the same numbers */
const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
function reasons(s, t) {
  if (s.score === undefined) return { line: s.why ? `${s.why}. A person has to settle this first.` : "A rule of this job shuts this student out.", cost: null };
  const order = [...RANKED].sort(byRank), place = order.indexOf(s), core = CORE.filter((k) => s.m[k] > 1).length;
  const costs = REQS.map((r, k) => ({ r, k, points: s.m[k] > 1 ? 0 : rawScore(s.m.map((v, i) => (i === k ? 2 : v)), t) - rawScore(s.m, t) })).sort((a, b) => b.points - a.points);
  const shown = core === CORE.length ? "Both core items are used in real work" : core ? `Only one core item is used in real work` : "Neither core item is used in real work";
  return { place: place + 1, line: shown + ".", cost: costs[0].points > 0.5 ? costs[0] : null, above: order[place - 1], below: order[place + 1] };
}
placeAll(DEFAULTS);
