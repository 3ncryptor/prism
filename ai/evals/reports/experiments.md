# Experiments without AI

Made by `uv run python -m evals experiment`. Don't edit this page by hand.

The first line of each table is what Prism does today. Below it: the average, and in brackets the change from the first line with its 95% range. **Bold** means the range leaves out zero. With 5 or 10 jobs, everything else is noise.

## vectors: Is one vector per resume entry enough, or do we need pieces for cos and lines for near?

Rule: Keep entries, which are stored anyway, unless the plan's version has a better MAP or Recall@60 with a range above zero.

The last two trials change one half each, to show where a difference comes from.

| E1 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| entries | 0.845 | 0.527 | 0.829 | 0.927 |
| pieces and lines (plan) | 0.865 (**+0.019, +0.006 to +0.037**) | 0.533 (+0.007, -0.006 to +0.022) | 0.842 (+0.013, -0.003 to +0.031) | 0.943 (+0.015, -0.007 to +0.042) |
| pieces only | 0.847 (+0.002, -0.006 to +0.010) | 0.520 (-0.006, -0.019 to +0.000) | 0.830 (+0.001, -0.011 to +0.017) | 0.929 (+0.002, +0.000 to +0.005) |
| lines only | 0.861 (**+0.016, +0.007 to +0.025**) | 0.535 (+0.008, -0.015 to +0.039) | 0.840 (+0.012, -0.003 to +0.030) | 0.951 (**+0.024, +0.005 to +0.049**) |

| E2 | MAP | Recall@24 | Recall@60 | Recall@120 |
|---|---|---|---|---|
| entries | 0.663 | 0.684 | 0.968 | 1.000 |
| pieces and lines (plan) | 0.742 (**+0.079, +0.040 to +0.121**) | 0.731 (**+0.047, +0.009 to +0.085**) | 0.993 (+0.026, -0.008 to +0.056) | 1.000 (+0.000, +0.000 to +0.000) |
| pieces only | 0.731 (**+0.067, +0.039 to +0.096**) | 0.722 (+0.038, +0.000 to +0.085) | 0.993 (+0.026, -0.008 to +0.056) | 1.000 (+0.000, +0.000 to +0.000) |
| lines only | 0.667 (+0.003, -0.002 to +0.014) | 0.675 (-0.009, -0.043 to +0.029) | 0.968 (+0.000, +0.000 to +0.000) | 1.000 (+0.000, +0.000 to +0.000) |
