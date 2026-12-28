# Prism: final product plan

Status: for approval, 2026-12-28. Nothing new here is built yet.
This replaces the earlier draft, which covered the whole placement season and
was too broad. Items marked **(to confirm)** have not been checked with a
placement cell.

## 1. What we are building

> **Prism turns a company's JD into a shortlist the placement cell can defend,
> by checking every student's best-fitting resume and showing the proof.**

- **User:** the placement officer. Students only supply good resumes.
- **Input:** one JD, and around 600 students who each keep several resumes
  (Software, AI, Product, Growth and so on).
- **Output:** a reviewed shortlist, with a reason and a quoted resume line
  behind every match.

## 2. Why

Each JD needs someone to read hundreds of resumes, and the cell has few people
to do it. So the likely shortcuts are a CGPA cutoff, a keyword search, or the
students staff already know **(to confirm)**. All three miss good people.

Prism should do the reading. Staff should do the deciding.

It also has a second purpose: showing that you can build, measure and run an
AI system. Both purposes want the same thing, which is a small product that
works and has numbers behind it.

## 3. What already exists

### GitHub

From their READMEs. I did not run these projects.

| Project | What it does | What we take from it |
|---|---|---|
| [Resume Matcher](https://github.com/srbhr/Resume-Matcher) (about 29,700 stars) | Helps one applicant tailor a resume to a JD | Opposite side of the problem. Shows that a clear demo and easy setup matter |
| [Resurface](https://github.com/dolevhayut/resurface) | A model writes screening questions once per job; a classifier answers them per resume and quotes the line | **Closest to our method.** Use questions and quotes |
| [Semantic Resume Ranking](https://github.com/Muskanbawistale/semantic-resume-ranking-system) | Model reads the JD, embeddings compare, plain code scores | Close to Prism today, so this alone won't stand out |
| [PlaceWise](https://github.com/Prathamesh02092004/Placewise-Smart-Campus-Placement-Management-System) and [CampusHire AI](https://github.com/hiteshkr25/Campushire-ai) | Full placement portals: students apply, recruiters see ranked applicants | Broad portals are a common student project. Don't build another |
| [OpenCATS](https://github.com/opencats/OpenCATS) (about 800 stars) | Open-source applicant tracking | Tracking is a solved problem. Skip it |

### Commercial products

| Product | What it does | What we take from it |
|---|---|---|
| [Superset](https://joinsuperset.com/university.html) | Runs campus placements end to end: eligibility, postings, shortlists, rounds, offers | Don't compete on breadth. This page doesn't claim resume-to-JD ranking or several resumes per student, but [its blog](https://joinsuperset.com/blogs/intelligent-eligibility-matching-using-a-placement-portal-to-align-student-profiles-with-recruiter-requirements/) covers AI-assisted eligibility matching, so don't claim they lack it |
| [Greenhouse Talent Matching](https://support.greenhouse.io/hc/en-us/articles/41131886674075) | Team sets weighted criteria; candidates land in Strong, Good, Partial, Limited or Needs manual review; people decide | **Best product model.** Staff adjust criteria first, then see groups instead of false precision |
| [Eightfold](https://eightfold.ai/engineering-blog/ai-powered-talent-matching-the-tech-behind-smarter-and-fairer-hiring/) | Embeddings plus readable features and explained scores | Explanations are expected, not a bonus |

### Research

| Finding | What it means for Prism |
|---|---|
| In [ConFit v3](https://arxiv.org/html/2605.09760), re-ranking the top results with a language model raised nDCG@10 from 52.3 to 61.4 on its recruiting data. That re-ranker was specially trained | Try a second, careful read of top candidates. Expect a smaller gain without training |
| In [PJB](https://arxiv.org/html/2603.17386v1), rewriting the JD query lowered nDCG@10 for both models tested, and re-ranking helped only one | Test each AI step. Never assume more AI is better |
| A [study of embedding models](https://arxiv.org/html/2407.20371v1) favoured White-associated names in 85.1% of its tests | Remove names before AI steps and test name swaps |
| A [study of about 200,000 resumes](https://arxiv.org/html/2605.28999v1) found hidden instructions in [roughly 1%](https://pratt.duke.edu/news/thwarting-prompt-injection/) | Treat resume text as untrusted. Prism has no defence today |

### Where Prism fits

I found no project that combines all of these. My search was limited, so say
"I didn't find one", not "nobody has built this".

1. Built for the placement cell, checking **all** students, not only applicants
2. **Several role-specific resumes per student**, with the best one chosen per JD
3. Quoted proof for each requirement, checked by code
4. Published accuracy, quota use and fairness results

## 4. How it works for the placement officer

```text
Add company + JD -> Check criteria -> Cross-check all students -> Review -> Send
```

1. **Add a company and its JD.** Prism drafts 6 to 10 criteria, split into must-have and
   nice-to-have, plus rules such as CGPA and batch.
2. **Check criteria.** The officer edits them. Prism shows the effect at once:
   "CGPA 8.0 leaves 42 students, 7.5 leaves 71." Nothing runs until approved.
3. **Click "Cross-check all students".** Prism reads everyone. Each student appears once, using their
   best-fitting resume.
4. **Review.** Students are grouped as below. Staff add, remove, compare and
   write a reason for overrides.
5. **Send.** Export a CSV and a summary with reasons for the company.
6. **Later, record who the company picked.** One tick per student.

```text
Acme, AI Engineer Intern                  600 students, 71 eligible

Strong 14 | Good 22 | Partial 35 | Needs a look 9 | Not eligible 520

Student    Resume used    Must-haves   Proof                      [Shortlist]
Student A  AI Engineer    5 of 5       "Built a RAG chatbot..."   [+]
Student B  Software       4 of 5       "Deployed a model with..." [+]
           Their Software resume beat their AI resume for this JD
```

(Numbers are illustrative.)

**Needs a look** holds the uncertain cases: unreadable resume, missing marks,
suspicious hidden text, or two scoring methods that strongly disagree. This is
where missed talent gets caught.

## 5. Features

### Core: build these

| Feature | Today | Change |
|---|---|---|
| Several resumes per student, by role | Exists: one published resume per role | Fix the bug where publishing one role's resume drops the others from matching |
| Best resume per JD | Uses the exact role, else a general resume, else **silently skips the student** | Score all published resumes, keep the best, show which and why. Skip nobody |
| Editable criteria | JD is read, but can't be corrected | Edit, add, remove, mark must-have, then approve |
| Cutoff preview | Missing | Live count of eligible students |
| Proof per requirement | Partly exists | Met, Partly met or Not found, each with a quoted line |
| Review groups | Three groups, and ineligible students can look like a best fit | Add Needs a look and Not eligible |
| Shortlist | Missing | Add, remove, note, override reason, compare up to three |
| Companies | Company is only a name on a job | A company page holding its JDs, rules and past shortlists |
| Export | CSV exists, without eligibility | Add eligibility, reasons, contact details; add a summary page |
| Picked by company | Missing | One field per shortlisted student |

### AI showpiece: build after the core works

**Shortlist assistant.** The officer types:

- "Who has shipped something with RAG, even if they don't list it as a skill?"
- "Why is Student A above Student B?"
- "What changes if Docker becomes nice-to-have?"

It gets four read-only tools: search students, get proof, compare students and
preview a criteria change. It answers with links to the proof. It can suggest a
change but can't apply it, reject anyone or send anything.

### Students: keep small

Students don't need to see live company listings. Prism checks everyone who is
available, so listings don't affect matching. They can be added later.

- Upload one resume per role, and mark themselves available for placement
- See what Prism read from each resume, and report a mistake
- See published results as a group with matched proof and gaps, not a score

### Not building

Live company listings, applications, interview rounds, offers, offer policy, company logins, resume
writing, learning plans, alerts beyond the existing emails, mobile app,
several colleges, model training. Existing products cover most of these, and
none makes the shortlist better.

## 6. The matching system

### The problem, reproduced

Two students, one DevOps JD. Student A knows every required skill and proved
them in projects, but has no internship. Student E has an internship but lacks
Kubernetes and Terraform, both must-haves.

Five made-up students were scored by today's engine using real embeddings:

| Student | JD doesn't ask for experience | JD prefers 6 months | JD requires 6 months | One vector per resume (cosine) |
|---|---|---|---|---|
| A: all skills, proven in projects, no internship | 90.2 | **75.2** | 75.2, **not eligible** | 0.756 (4th) |
| B: unrelated internship, no matching skills | 53.0 | 53.0 | 53.0, **eligible** | 0.643 (5th) |
| C: lists every skill, no proof | **90.1** | 75.1 | 75.1, not eligible | 0.767 (3rd) |
| D: skills and relevant internship | 90.2 | 90.2 | 90.2 | 0.823 (2nd) |
| E: relevant internship, missing two must-haves | 79.5 | **79.5** | 79.5 | **0.847 (1st)** |

This is one constructed case. It shows how the scoring fails, not how often.

Five causes:

1. **Experience is its own 15% block.** When a JD mentions it, a student with
   no internship loses all 15 points, whatever they have built.
2. **Any internship can count.** Relevance is a word match, so "prepared Excel
   reports for the software team" passes as software experience.
3. **A listed skill equals a proven skill.** C and A score the same.
4. **Similar is treated as the same.** "Docker" earned E part credit for
   Kubernetes. Even "HTML" earned B part credit for it.
5. **So the missing-skill penalty never fires for E.** It needs a score of
   exactly zero, and similarity is almost never zero.

### Why cosine similarity can't be the final score

Cosine similarity measures whether two texts are about the same thing. It
doesn't check whether each requirement is met. Whole-resume cosine put E, who
lacks two must-haves, above D, who has them all. With a JD that was only a
list of skills, it ranked C, who has no proof, first.

**Update, 2026-12-28.** We then tested on 472 public resumes for 10 very different jobs. There, cosine was good at finding
suitable people: 96% of them in a list three times the needed size. Prism uses
the JD's requirements (50%), cosine (25%) and keywords (25%) to decide who AI reads first. AI reads everyone, and its marks order the list. Proof still decides the marks, because cosine can't show why.
Details: `buildPlan.md` §16.13.

It is also useful for **finding** the right part of a resume. So:

> The vector database finds the proof. It doesn't give the marks.

Published results also combine methods. In [TalentCLEF
2026](https://arxiv.org/html/2606.31692v1), the best English system reached a
MAP of 0.712 against a baseline of 0.400. It combined several embeddings with
criterion-based model scoring and re-ranking.

### The new structure: score proof, not sections

**Rule 1. Each JD becomes a checklist.** For example: Kubernetes (must),
Docker (must), Prometheus (nice).

**Rule 2. An internship is a place to find proof, not a separate reward.**
Projects, internships, open source and certificates all prove skills.

**Rule 3. Each checklist item is marked by its strongest proof.**

| Proof found | Mark |
|---|---|
| Used it with a clear result, or in two or more places | 1.0 |
| Used it in a project or internship | 0.8 |
| Has a closely related skill, with the reason stated | 0.5 |
| Only listed under skills | 0.35 |
| Nothing | 0 |

**Rule 4. Must-haves dominate.** Must-haves are 80% of the skill score and
nice-to-haves 20%. A student missing must-haves can't be in Strong, however
good the rest is.

**Rule 5. Work history counts only if the JD asks.** Then it is at most 10%,
only relevant work counts, and strong projects earn part of it. It blocks a
student only when the officer switches that on.

**Rule 6. Similarity alone earns no marks.** It selects text to read. Marks
need an exact match or a verified quote.

The same five students under a prototype of these rules, for a JD that prefers
six months:

| Student | Today | New | |
|---|---|---|---|
| A: skilled, no internship | 75.2 | **96.7** | Now ahead of E |
| D: skills and relevant internship | 90.2 | 89.5 | Still strong |
| E: internship, missing must-haves | 79.5 | **44.6** | Gaps now count |
| C: lists only | 75.1 | **31.5** | No longer rewarded |
| B: unrelated internship | 53.0 | **0** | No false credit |

A, who had the most proof, stayed ahead of B, C and E, and D ahead of C and E,
in all 480 weight combinations tried. So the structure fixes this case, not
lucky numbers. But the prototype was designed around this case and doesn't yet
do related skills or the careful read. **The marks above are starting points to
tune on the benchmark.**

One consequence to accept: a student who writes a thin resume scores low even
if skilled. That is why students see what Prism found and what lacks proof.

### How a cross-check runs

```text
Resume PDF -> remove names -> entries, skills, embeddings
                                        |
JD PDF -> checklist (officer approves) -> fit for every resume, no AI
                                        |
                        AI reads every resume (free decision model)
             with result / used / related / listed / not shown, each with a chance
                                        |
                        code turns chances into marks
                                        |
                        groups -> officer sees the top 60, with proof
```

| Step | Method |
|---|---|
| Split resumes | One item per project, job, certificate and skill, not one vector per resume. Each is tagged with student, resume and type |
| Order the reading | Fit score, no AI. Best fit is read first, so useful results appear early |
| Read | AI reads every resume whole, with names removed. New resumes are sorted by role and matched to open JDs automatically |
| Mark | Plain code using the rules above |
| Uncertain | "Needs a look", never a silent low score |

"Tokens" are pieces of words used inside the model. What goes into the vector
database is an embedding of each proof item, stored with its text so every
match can be traced back.

**Safety:** remove names and contact details before embeddings and AI steps, treat resume
text as data, flag hidden text for a person, and allow only read-only tools.

**Running it:** record model, prompt version, tokens, time and failures
for each step. Reuse saved answers when neither the resume nor the checklist
item has changed.

## 7. Proving it works

This is what makes the project stand out. One [review of hiring
advice](https://www.louisbouchard.ai/what-i-look-for-when-hiring-ai-engineers/)
asks for exactly this: ship something small, measure it against a real
baseline and defend the choices.

**Data**

| Set | Use | Limits |
|---|---|---|
| [TalentCLEF 2026 Task A](https://zenodo.org/records/19652670), CC BY 4.0 | Public benchmark: rank resumes for a job. English has 10 development jobs with 472 resumes, and 40 test jobs with 476 | Synthetic, and not campus resumes. The 40 test jobs have no answers, so only the 10 development jobs can be scored |
| Our campus set: 8 JDs and 200 synthetic students with 2 resumes each, built from known facts | Tests finding, reading and choosing the best resume | We write it, so it can flatter us. A person also answers 60 "who fits better?" pairs without seeing Prism's answers |
| One past JD with real outcomes | Reality check | Needs permission. Never put it in the repo |

**Compare five versions:** keywords; one vector per resume (cosine); today's
engine; the new proof rules; then the new rules with the careful read. If a step doesn't earn its cost, remove it and say so.

| Measure | Question it answers |
|---|---|
| MAP and nDCG@10 | Is the order right? MAP allows comparison with published TalentCLEF results |
| Fairness pairs | Does a proven skill beat an unrelated internship? About 30 hand-written pairs, starting with the five students in section 6 |
| Recall@20 | Did we miss good people? **Most important** |
| Quote accuracy | Does the quote support the claim? |
| Right resume chosen | Did we pick the best of a student's resumes? |
| Name-swap change | Does changing only the name change the result? Target: no |
| Hidden-text attacks caught | Can a resume cheat? |
| Model requests and time per JD | Is it usable? |

Tune only on development data. Run a small version of these checks on every
code change so quality can't drop unnoticed.

**The AI side, including evaluation, is written in Python;** the screens stay in TypeScript.
`buildPlan.md` D26 gives the reasons and the cost of that choice.

**Everything must be free to run.** Limits and the free deployment are in `buildPlan.md` §26.

## 8. Build order

| Release | Contents | Finished when |
|---|---|---|
| **1. Correct** | Fix multi-resume publishing, duplicate profiles on retry, JD skill names, proof taken from the wrong resume, eligibility display. Remove the known seeded admin password | Each bug has a test that failed before the fix |
| **2. Measured** | Evaluation tool, both datasets, scores for the first three versions, fairness pairs, quota and time records | One command prints the comparison table |
| **3. Useful** | New proof rules, company page, editable criteria, cutoff preview, best resume per JD, review groups, shortlist, export | An officer can go from JD to export without help |
| **4. Smart** | Careful read with quotes, disagreement check, name removal, hidden-text checks | It beats release 2 on Recall@20 within the free quota, or we drop it |
| **5. Shown** | Shortlist assistant, public demo with synthetic students, README, short video, write-up | A stranger understands it in two minutes and can run it from the README |

**If time runs short, stop after release 4 and do the demo and README.** Add the
assistant next, because it shows agent skills. Measurement is never cut.

Measuring comes before new AI on purpose: without a baseline, you can't show
that anything improved.

## 9. Decisions to approve

| Earlier decision | Proposal |
|---|---|
| No Apply flow | **Keep.** Prism checks all available students |
| Admin publishes results | **Keep** |
| One published resume per role | **Keep** |
| Exact role resume, else general, else skip | **Change** to best of all published resumes |
| No second engine until real outcome data exists (`buildPlan.md` §121) | **Change** to allow a measured trial on the public benchmark. Real outcomes are still needed before claiming it works for this college |
| Students see an exact score | **Change** to group, proof and gaps |
| Six weighted sections, with experience at 15% | **Change** to the proof checklist in section 6 |
| Rebuild from scratch? | **Partly.** Rebuild the matching core and the officer's screens. Keep sign-in, uploads, the background queue, the database, email and shared UI: they aren't the problem, and rewriting them shows no AI skill |

## 10. Risks

| Risk | Response |
|---|---|
| Looks like every other resume matcher | Lead with best-of-several-resumes, proof and published results |
| Synthetic results get oversold | State the dataset beside every number |
| Real student data leaks | Demo and repo use synthetic people only; get consent before a pilot |
| The careful read uses too much free quota | Read only the top group; reuse answers; set a limit per JD |
| Staff trust the ranking too much | Show groups and proof; keep Needs a look visible |
| Scope grows again | Anything outside section 5 needs a new decision |

## 11. Ask the placement cell first

1. For your last JD, how did you build the shortlist and how long did it take?
2. What would make you distrust a suggested shortlist?
3. Do students already keep different resumes for different roles?
4. What must the company receive, and in what format?
5. Can we test on one past JD, with consent, and see who was picked?

## 12. How to present it

**In one sentence:** "I built a system that checks 600 students' role-specific
resumes against a JD and gives placement staff a shortlist with proof, then
measured whether each AI step was worth it."

**Resume line, to fill in after measuring:** "Improved Recall@20 from __ to __
over an embedding baseline on a public benchmark, at __ per JD, with every
match backed by a verified quote."

Never fill in a number that wasn't measured. Say "designed for 600 students"
until 600 have been tested, and "piloted" only after a real pilot.

**Be ready to explain:** why code makes the final calculation, which AI step
didn't help, how you caught missed students, and what a synthetic benchmark
can't tell you.
