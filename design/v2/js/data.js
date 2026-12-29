"use strict";
// Made-up data. The counts of the CGPA and branch rules are worked out from these 500 students, not typed in.
const FIRST = "Asha,Dev,Sara,Ishaan,Meera,Kabir,Rohan,Nila,Arjun,Tara,Vikram,Zoya,Om,Leela,Aarti,Farhan,Gita,Harsh,Ila,Charu,Deepak,Esha,Bilal,Faiz,Gauri,Anika,Yash,Pooja,Nikhil,Ritika,Samar,Divya,Imran,Kavya,Manav,Neha,Parth,Riya,Tanvi,Uday,Veda,Aman,Jaya,Karan,Lata,Mohit,Naina,Pranav,Sneha,Tejas".split(",");
const LAST = "Rao,Malhotra,Khan,Pillai,Joshi,Sethi,Das,Varma,Nair,Bose,Shah,Ali,Kulkarni,Menon,Qureshi,Suresh,Vora,Banerjee,Goel,Yadav,Kapoor,Ahmed,Patil,Iyer,Mehta,Reddy,Ghosh,Saxena,Bhat,Chawla,Dutta,Naidu,Sinha".split(",");
const G = [["Strong", "--g1"], ["Good", "--g2"], ["Partial", "--g3"], ["Few matches", "--g4"], ["Needs a look", "--g5"], ["Not eligible", "--g6"]];
const REQS = [
  { id: "llm", name: "Building LLM apps", kind: "Core", jd: "You will design and ship features built on large language models, including retrieval and agents." },
  { id: "api", name: "FastAPI or Django", kind: "Core", any: true, jd: "Hands-on experience with a Python web framework such as FastAPI or Django." },
  { id: "sql", name: "SQL", kind: "Must", jd: "Comfortable writing SQL queries against production data." },
  { id: "docker", name: "Docker", kind: "Must", jd: "You can package and run your service in a container." },
  { id: "k8s", name: "Kubernetes", kind: "Nice", jd: "Exposure to Kubernetes is a plus." },
  { id: "react", name: "React", kind: "Nice", jd: "Some React for internal tools is helpful." },
  { id: "oss", name: "Open source work", kind: "Nice", jd: "We love people who contribute to open source." },
];
const QUOTES = {
  llm: [["Built a RAG chatbot used by 300 hostel residents", "Project, HostelBot"], ["Deployed an LLM service on Cloud Run that answers course questions", "Project, CourseMate"], ["Fine-tuned a support model, 31% fewer tickets", "Project, HelpDesk"], ["Wrote an agent that books hostel laundry slots", "Project, Laundry agent"], ["Semantic search over 2,000 recorded lectures", "Project, LectureFind"], ["Answers from 140 pages of hostel rules, with sources", "Project, RuleBook"]],
  api: [["Served the model with FastAPI, p95 under 200 ms", "Project, HelpDesk"], ["Built the order API in Django for the college canteen", "Project, Canteen"], ["FastAPI service for exam seat allocation", "Internship, 2 months"]],
  sql: [["Wrote the reporting queries the sales team runs every Monday", "Internship, 2 months"], ["Designed a PostgreSQL schema for 12 clubs", "Project, ClubSpace"]],
  docker: [["Packaged three services with Docker Compose", "Project, Canteen"], ["Moved the build to a container image, 4 minutes faster", "Internship, 2 months"]],
  k8s: [["Ran the service on a small Kubernetes cluster", "Project, HelpDesk"]], react: [["React dashboard used by the exam cell", "Project, SeatMap"]], oss: [["Two merged pull requests in an open source ORM", "Open source"]],
};
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const pick = (a) => a[Math.floor(rnd() * a.length)];

const names = []; for (let i = 0; i < 500; i++) names.push(i < 14 ? FIRST[i] + " " + LAST[i] : FIRST[(i * 7 + Math.floor(i / 50) * 3) % 50] + " " + LAST[(i * 5 + Math.floor(i / 33)) % 33]);
const BRANCH = [];
const STUDENTS = names.map((name, i) => {
  const s = { id: i, name, hue: (i * 47) % 360, year: 2028 };
  if (i < 71) { // eligible: CGPA 8 or more, CSE, IT or ECE
    s.g = i < 14 ? 0 : i < 36 ? 1 : i < 55 ? 2 : i < 62 ? 3 : 4; s.branch = ["CSE", "CSE", "IT", "CSE", "ECE"][i % 5]; s.cgpa = 8 + Math.floor(rnd() * 16) / 10;
  } else if (i < 462) {
    s.g = 5;
    if (i < 414) { s.cgpa = i < 119 ? 7.5 + Math.floor(rnd() * 5) / 10 : i < 184 ? 7 + Math.floor(rnd() * 5) / 10 : 5.6 + Math.floor(rnd() * 14) / 10; s.branch = ["CSE", "IT", "CSE", "ECE", "CSE", "IT", "ECE"][i % 7]; }
    else { s.branch = "ME"; s.cgpa = i < 420 ? 8 + Math.floor(rnd() * 8) / 10 : i < 432 ? 7.5 + Math.floor(rnd() * 5) / 10 : 6 + Math.floor(rnd() * 14) / 10; }
  } else { s.g = -1; s.branch = i < 470 ? "CSE" : i < 476 ? "IT" : i < 488 ? "ECE" : "ME"; s.cgpa = 6 + Math.floor(rnd() * 30) / 10; }
  s.cgpa = Math.round(s.cgpa * 10) / 10; s.role = i < 71 ? ["AI", "SDE", "AI", "SDE", "Data"][i % 5] : pick(["SDE", "SDE", "Data", "Product", "AI"]);
  // 3 used with a result, 2 used, 1 only listed, 0 not shown
  const lv = { 0: [3, 2, 2, 1.6, .5, 1, .4], 1: [2, 1.8, 2, 1, .3, 1, .3], 2: [1, 1.6, 1.5, .8, .2, 1, .2], 3: [.2, .8, .9, .4, 0, 1, 0], 4: [1.4, 1.5, 1.2, .8, .2, 1, .2] }[s.g] || [.3, .7, 1, .4, .1, .8, .1];
  s.m = lv.map((v, k) => Math.max(0, Math.min(3, Math.round(v + (k > 1 || s.g > 1 ? rnd() * 1.4 - .7 : 0)))));
  if (i % 7 === 4 && s.g === 1) s.m[1] = 1; // Good, with one core item that is only listed
  if (s.g === 0) { s.m[0] = i % 3 ? 3 : 2; s.m[1] = 2; } if (s.g === 0 && i === 2) s.m = [3, 2, 2, 1, 0, 0, 0];
  s.q = s.m.map((v, k) => { const pool = QUOTES[REQS[k].id]; return v > 1 ? pool[(i + k) % pool.length] : v === 1 ? ["Python, SQL, " + (REQS[k].any ? "Django" : REQS[k].name) + ", Git", "Skills list"] : null; });
  s.why = s.g === 4 ? (i < 68 ? "CGPA unknown" : i < 70 ? "Hidden text found" : "Two graduation years") : ""; if (i >= 62 && i < 68) s.noCgpa = true;
  s.sure = s.m[3] === 1 || s.g > 1 ? "Medium" : "High"; return s;
});
// One place in the season for each student. The numbers add up to 500.
const STAGES = [["Placed", 118, "--g1"], ["Interviewed", 46, "--g2"], ["Shortlisted", 97, "--g3"], ["Eligible, never shortlisted", 157, "--g5"], ["Never met a cutoff", 44, "--g4"], ["No resume", 38, "--g6"]];

const COMPANIES = [
  { id: "acme", name: "Acme", c: "#d9482b", jobs: 3, open: 1, sent: 31, offers: 11, days: 2.4, last: "Today" },
  { id: "helio", name: "Helio", c: "#e08a00", jobs: 4, open: 1, sent: 58, offers: 21, days: 3.9, last: "Today" },
  { id: "northwind", name: "Northwind", c: "#0f7f86", jobs: 2, open: 1, sent: 12, offers: 5, days: 3.0, last: "2 days ago" },
  { id: "orbit", name: "Orbit", c: "#4a4fd0", jobs: 2, open: 1, sent: 20, offers: 2, days: 4.4, last: "4 days ago" },
  { id: "lumen", name: "Lumen", c: "#28723f", jobs: 1, open: 0, sent: 12, offers: 3, days: 2.1, last: "9 days ago" },
  { id: "cobalt", name: "Cobalt Labs", c: "#2456b8", jobs: 3, open: 1, sent: 44, offers: 16, days: 2.8, last: "12 days ago" },
  { id: "fern", name: "Fern Health", c: "#7a3f86", jobs: 2, open: 1, sent: 26, offers: 9, days: 3.6, last: "34 days ago" },
  { id: "tarnwell", name: "Tarnwell", c: "#1c6e8c", jobs: 3, open: 0, sent: 96, offers: 27, days: 3.1, last: "21 days ago" },
  { id: "brightmoor", name: "Brightmoor", c: "#b0483f", jobs: 2, open: 0, sent: 63, offers: 18, days: 3.4, last: "26 days ago" },
  { id: "kestrel", name: "Kestrel Pay", c: "#5b6472", jobs: 2, open: 0, sent: 50, offers: 12, days: 2.9, last: "33 days ago" },
];
const co = (id) => COMPANIES.find((c) => c.id === id);
const SKILLS = [["Docker", 11, 42, 96, "Resume help"], ["LLM apps", 9, 61, 83, "Resume help"], ["Kubernetes", 6, 9, 51, "Training"], ["Java", 10, 121, 140, "Resume help"], ["React", 14, 168, 71, "No gap"], ["SQL", 17, 203, 98, "No gap"]];
const LEFT = [["No resume uploaded", 38, "Student", "Remind them"], ["Never met a cutoff", 44, "Company", "Ask for less"], ["Skills listed without proof", 64, "Student", "Rewrite the resume"], ["A core skill is missing", 58, "Training", "Plan a course"], ["Good match, ranked just below", 23, "You", "Take a second look"], ["Needs a look, never settled", 12, "You", "Settle them"]];
const OUT = [["Aarti Menon", 0, "Offer accepted", ""], ["Farhan Qureshi", 0, "Offer, waiting", "Has 2 offers"], ["Gita Suresh", 1, "Not selected", "Interview depth"], ["Harsh Vora", 1, "Not selected", ""], ["Ila Banerjee", 2, "Interviewed", "Added by you: strong SQL"], ["Parth Goel", 0, "Offer accepted", ""], ["Riya Bhat", 1, "Interviewed", ""], ["Uday Iyer", 1, "Interviewed", ""], ["Naina Shah", 1, "Not selected", "Test"], ["Tejas Das", 1, "Not selected", "Test"], ["Jaya Reddy", 2, "Not selected", "Test"], ["Mohit Sinha", 1, "Not selected", "Withdrew"]];

/* Where each student stands this season. Everything the dashboard shows is counted from this one list.
   Nobody who is ranked for Acme (ids 0 to 70) is placed yet, because placed students are left out of new jobs. */
const LIFT = { CSE: .7, IT: .5, ECE: 0, ME: -.6 };
const likely = (s) => (s.noCgpa ? 7 : s.cgpa) + LIFT[s.branch] + ((s.id * 37) % 100) / 60;
const stageOf = (() => {
  const best = (a) => [...a].sort((x, y) => likely(y) - likely(x)), stage = new Map(), put = (a, k) => a.forEach((s) => stage.set(s.id, k)), left = () => STUDENTS.filter((s) => !stage.has(s.id));
  put(STUDENTS.filter((s) => s.g < 0), 5); put(best(STUDENTS.filter((s) => (s.id > 118 && s.id < 414) || s.id > 431).filter((s) => s.g >= 0 && s.id !== 300)).slice(0, STAGES[0][1]), 0);
  put([...left()].filter((s) => s.id > 70 && s.id !== 300).sort((x, y) => x.cgpa - y.cgpa).slice(0, STAGES[4][1]), 4);
  put(best(left()).slice(0, STAGES[1][1]), 1); put(best(left()).slice(0, STAGES[2][1]), 2); put(left(), 3);
  return (s) => stage.get(s.id);
})();
const HIRED = [["acme", 11, "AI Engineer Intern"], ["helio", 20, "SDE 1"], ["northwind", 5, "Backend Intern"], ["orbit", 2, "Product Intern"], ["lumen", 2, "Data Analyst"], ["cobalt", 15, "Software Engineer"], ["fern", 9, "Data Engineer"], ["tarnwell", 26, "Graduate Engineer"], ["brightmoor", 17, "Systems Engineer"], ["kestrel", 11, "Web Developer"]];
const PAY = [[3, 31], [6, 42], [9, 24], [12, 12], [15, 6], [18, 3]]; // lakh a year, from this figure, and how many
const MONTHS = [["Aug", 4], ["Sep", 18], ["Oct", 29], ["Nov", 41], ["Dec", 26]];
const spread = (rows) => rows.flatMap((r) => Array(r[1]).fill(r));
// The placed ones have better marks than the rest, as in a real batch
STUDENTS.filter((s) => stageOf(s) === 0).forEach((s, i) => { s.cgpa = Math.min(9.8, Math.round((s.cgpa + ((i * 29) % 24) / 10) * 10) / 10); });
const PLACED = (() => {
  const jobs = spread(HIRED), pay = spread(PAY), when = spread(MONTHS);
  return new Map(STUDENTS.filter((s) => stageOf(s) === 0).map((s, i) => { const j = jobs[(i * 37) % 118], p = pay[(i * 53) % 118], w = when[(i * 61) % 118]; return [s.id, { co: j[0], role: j[2], pay: p[0] + ((i * 7) % 30) / 10, when: 1 + ((i * 11) % 27) + " " + w[0] }]; }));
})();
const placedCount = () => PLACED.size;
const isBusy = (s) => !PLACED.has(s.id) && [1, 2].includes(stageOf(s));
const statusOf = (s) => (PLACED.has(s.id) ? "Placed" : isBusy(s) ? "In process" : "Not placed");
const share = (n, of) => Math.round((n / of) * 100);
