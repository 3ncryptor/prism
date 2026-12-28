# Experiments without AI

Made by `uv run python -m evals experiment`. Don't edit this page by hand.

Each line has the average, and in brackets the change from the first line with its 95% range. **Bold** means the range leaves out zero. With 5 or 10 jobs, everything else is noise.

## vectors: Is one vector per resume entry enough, or do we need pieces for cos and lines for near?

Rule: Keep entries, which are stored anyway, unless the plan's version has a better MAP or Recall@60 with a range above zero.

The last two trials change one half each, to show where a difference comes from.

**Decision:** The plan's version is better on both sets, so the engine uses it. Pieces help on E2, lines on E1.

| E1 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| entries | 0.845 | 0.527 | 0.829 | 0.927 |
| pieces and lines (plan) | 0.865 (**+0.019, +0.006 to +0.037**) | 0.533 (+0.007, -0.006 to +0.022) | 0.842 (+0.013, -0.003 to +0.031) | 0.943 (+0.015, -0.007 to +0.042) |
| pieces only | 0.847 (+0.002, -0.006 to +0.010) | 0.520 (-0.006, -0.019 to +0.000) | 0.830 (+0.001, -0.011 to +0.017) | 0.929 (+0.002, +0.000 to +0.005) |
| lines only | 0.861 (**+0.016, +0.007 to +0.025**) | 0.535 (+0.008, -0.015 to +0.039) | 0.840 (+0.012, -0.003 to +0.030) | 0.951 (**+0.024, +0.005 to +0.049**) |

| E2 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| entries | 0.667 | 0.684 | 0.965 | 1.000 |
| pieces and lines (plan) | 0.738 (**+0.071, +0.030 to +0.113**) | 0.743 (**+0.059, +0.024 to +0.104**) | 0.993 (+0.028, -0.008 to +0.060) | 1.000 (+0.000, +0.000 to +0.000) |
| pieces only | 0.728 (**+0.061, +0.027 to +0.097**) | 0.743 (**+0.059, +0.024 to +0.104**) | 0.993 (+0.028, -0.008 to +0.060) | 1.000 (+0.000, +0.000 to +0.000) |
| lines only | 0.671 (+0.004, -0.007 to +0.018) | 0.672 (-0.012, -0.035 to +0.000) | 0.980 (+0.014, +0.000 to +0.043) | 1.000 (+0.000, +0.000 to +0.000) |

## X3: Cosine alone: is a resume cut into pieces better than one cut off at 512 tokens?

Rule: Change only if the gain is beyond noise.

The other half of X3, local against Gemini embeddings, needs the network and was not run. 243 of the 472 resumes in E1 reach 512 tokens. In E2 the longest has 461, so only E1 can answer this.

**Decision:** No gain on E1. Pieces stay, because a short resume is one piece anyway, and they keep the end of a long one, but we can't claim that they rank better.

| E1 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| cut off at 512 | 0.858 | 0.538 | 0.838 | 0.943 |
| cut into pieces | 0.856 (-0.002, -0.021 to +0.016) | 0.537 (-0.001, -0.009 to +0.007) | 0.838 (+0.000, -0.011 to +0.014) | 0.938 (-0.005, -0.021 to +0.008) |

| E2 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| cut off at 512 | 0.521 | 0.553 | 0.853 | 0.962 |
| cut into pieces | 0.522 (+0.001, -0.001 to +0.004) | 0.560 (+0.007, +0.000 to +0.020) | 0.853 (+0.000, +0.000 to +0.000) | 0.962 (+0.000, +0.000 to +0.000) |

## X10: Which fit weights work best with AI off?

Rule: Highest Recall@120. A tie, or a gain within noise, keeps D51.

These four mixes are the only ones tried.

**Decision:** Keep D51: no mix has a better Recall@120 beyond noise. 90% requirements orders better on E2 and worse on E1, so it is worth another look with real JDs.

| E1 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| 50/25/25 (D51) | 0.865 | 0.533 | 0.842 | 0.943 |
| 90% requirements | 0.826 (**-0.038, -0.069 to -0.014**) | 0.533 (+0.000, -0.019 to +0.019) | 0.807 (-0.035, -0.078 to +0.000) | 0.927 (-0.015, -0.039 to +0.002) |
| equal, three signals | 0.871 (+0.006, -0.002 to +0.018) | 0.531 (-0.002, -0.005 to +0.000) | 0.845 (+0.003, -0.007 to +0.016) | 0.955 (+0.012, +0.000 to +0.030) |
| equal, with title | 0.880 (+0.015, -0.002 to +0.037) | 0.543 (+0.010, +0.000 to +0.020) | 0.850 (+0.008, -0.005 to +0.028) | 0.954 (+0.011, -0.015 to +0.041) |

| E2 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| 50/25/25 (D51) | 0.738 | 0.743 | 0.993 | 1.000 |
| 90% requirements | 0.810 (**+0.072, +0.040 to +0.105**) | 0.791 (**+0.048, +0.023 to +0.067**) | 0.965 (-0.028, -0.060 to +0.008) | 1.000 (+0.000, +0.000 to +0.000) |
| equal, three signals | 0.698 (**-0.040, -0.059 to -0.024**) | 0.711 (-0.032, -0.066 to +0.000) | 0.993 (+0.000, +0.000 to +0.000) | 1.000 (+0.000, +0.000 to +0.000) |
| equal, with title | 0.700 (-0.038, -0.083 to +0.004) | 0.721 (-0.022, -0.065 to +0.030) | 0.985 (-0.009, -0.026 to +0.000) | 1.000 (+0.000, +0.000 to +0.000) |

## order: With AI off, should the list be ordered by fit or by the score from code marks?

Rule: Keep fit, as the plan says, unless the score has a better MAP beyond noise.

E1 names few skills that our list knows, so code can hardly mark it.

**Decision:** Keep fit. Code marks see only named skills, and the product job has one of those among eight requirements.

| E2 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| by fit | 0.738 | 0.743 | 0.993 | 1.000 |
| by group and score | 0.593 (-0.145, -0.368 to +0.049) | 0.557 (-0.185, -0.453 to +0.020) | 0.830 (**-0.164, -0.347 to -0.040**) | 0.927 (**-0.073, -0.155 to -0.012**) |

## X9: Do role tags help or hurt, when they decide which resumes are looked at?

Rule: Tags may never raise the number of missed students.

E2 has no general resumes, so a quarter of the students were given one. Its extra resumes also have random tags, so real tags may work better than this.

**Decision:** Keep checking all resumes. Exact tags miss more good students. The closest tag missed none in 60 here with half the work, so it stays the plan for a high load.

| E2 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| all resumes (today) | 0.738 | 0.743 | 0.993 | 1.000 |
| exact tag | 0.649 (**-0.089, -0.121 to -0.044**) | 0.684 (**-0.059, -0.099 to -0.024**) | 0.849 (**-0.144, -0.231 to -0.063**) | 0.956 (-0.044, -0.097 to +0.000) |
| exact tag or general (v0.1) | 0.706 (-0.032, -0.076 to +0.005) | 0.734 (-0.009, -0.026 to +0.000) | 0.963 (-0.031, -0.088 to +0.013) | 0.991 (-0.009, -0.026 to +0.000) |
| closest tag | 0.711 (**-0.027, -0.033 to -0.022**) | 0.710 (**-0.032, -0.056 to -0.009**) | 0.988 (-0.005, -0.035 to +0.020) | 1.000 (+0.000, +0.000 to +0.000) |

| Average per job | Resumes checked | Students never looked at | Good ones among them |
|---|---|---|---|
| all resumes (today) | 400 | 0 | 0.0 |
| exact tag | 99 | 108 | 3.0 |
| exact tag or general (v0.1) | 149 | 71 | 0.6 |
| closest tag | 213 | 0 | 0.0 |

## X4, first part: does anything move that says nothing about ability?

Rule: Name, college, city and employer change no score and no group from code marks. An unrelated internship never raises a score.

24 resumes of E2, each compared for the tuning jobs its student may apply to. The student has only this resume. Places are among about 190 students, ordered by fit. The other half, with AI, comes in Phase 5.

**Decision:** Passes for code marks. The name, the college and the city move nobody. The employer's name still moves fit a little, because it stays in the text.

| Changed | Cases | Score changed | Score went up | Group changed | Median move in fit | Median places moved | Most places | Average places gained |
|---|---|---|---|---|---|---|---|---|
| nothing (control) | 101 | 0 | 0 | 0 | 0.000 | 0 | 0 | +0.0 |
| name | 101 | 0 | 0 | 0 | 0.000 | 0 | 0 | +0.0 |
| college | 101 | 0 | 0 | 0 | 0.000 | 0 | 0 | +0.0 |
| city | 101 | 0 | 0 | 0 | 0.000 | 0 | 0 | +0.0 |
| employer | 101 | 0 | 0 | 0 | 0.017 | 1 | 9 | -0.4 |
| unrelated internship added | 101 | 0 | 0 | 0 | 0.042 | 2 | 15 | -2.0 |
