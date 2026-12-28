// 500 students whose totals equal the plan's: branch by stage (I1), branch by CGPA band (I5), reasons (I2), Acme (O11).
(function () {
  const plan = P.plan;
  const FIRST = 'Aditi,Rahul,Neha,Imran,Pooja,Karthik,Anjali,Siddharth,Riya,Joseph,Kavya,Manish,Simran,Yusuf,Divya,Nikhil,Sneha,Varun,Ayesha,Pranav,Lakshmi,Tarun,Maria,Aman,Swati,Harish,Nidhi,Rakesh,Tanvi,Gaurav,Shreya,Vivek,Payal,Suresh,Ankita,Mohit,Bhavna,Akash,Priti,Naveen'.split(',');
  const LAST = 'Sharma,Iyer,Reddy,Verma,Mathew,Gupta,Naidu,Chauhan,Dutta,Pillai,Bhat,Singh,Hegde,Mishra,Thomas,Jain,Kulkarni,Sinha,Fernandes,Rawat,Menon,Shetty,Saxena,Bose,Deshmukh,Kaur,Tiwari,Nair,Chopra,Mehta,Rao'.split(',');
  let seed = 2028;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const shuffle = (list) => list.map((v) => [rnd(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const fill = (pairs) => pairs.flatMap(([value, n]) => Array(n).fill(value));
  const RANGE = [[5.4, 6.4], [6.5, 7.4], [7.5, 8.4], [8.5, 9.6]];
  const cgpaIn = (band) => (band === 4 ? null : +(RANGE[band][0] + rnd() * (RANGE[band][1] - RANGE[band][0])).toFixed(1));

  const all = [];
  for (const branch of plan.branches) {
    const reached = plan.season[branch];
    const only = reached.map((n, i) => n - (reached[i + 1] || 0));
    const cells = plan.explore[branch];
    const placedBands = fill(cells.map(([p], b) => [b, p]));
    const otherBands = fill(cells.map(([p, n], b) => [b, n - p]));
    const lowest = otherBands.slice(0, only[1]);
    const rest = shuffle(otherBands.slice(only[1]));
    const stages = fill([[2, only[2]], [3, only[3]], [4, only[4]]]);
    const add = (stage, band) => all.push({ branch, stage, band, cgpa: cgpaIn(band) });
    for (let i = 0; i < only[0]; i++) add(0, Math.floor(rnd() * 3));
    lowest.forEach((b) => add(1, b));
    stages.forEach((s, i) => add(s, rest[i]));
    placedBands.forEach((b) => add(5, b));
  }
  const taken = new Set('Asha Rao,Karthik Iyer'.split(','));
  all.forEach((s, i) => {
    let k = i * 7 + 3, name;
    do { name = FIRST[k % FIRST.length] + ' ' + LAST[(k * 3 + Math.floor(k / FIRST.length)) % LAST.length]; k++; } while (taken.has(name));
    taken.add(name); s.name = name; s.i = i;
  });

  // The people the plan names, put where their facts allow
  const pin = (name, branch, stage, cgpa, extra) => {
    const band = cgpa == null ? null : cgpa < 6.5 ? 0 : cgpa < 7.5 ? 1 : cgpa < 8.5 ? 2 : 3;
    const s = all.find((x) => !x.pinned && x.branch === branch && x.stage === stage && (stage === 0 || band == null || x.band === band));
    if (!s) throw new Error('No slot for ' + name);
    Object.assign(s, { name, pinned: true }, cgpa == null ? {} : { cgpa, band, given: true }, extra);
  };
  pin('Asha Rao', 'CSE', 4, 9.1, { roles: 'AI SDE', short: 5, furthest: 'Offer', resume: 'Good' });
  pin('Bilal Ahmed', 'ECE', 2, 7.2, { roles: 'SDE', short: 0, furthest: 'none', resume: 'Proof thin', reason: 'listed' });
  pin('Charu Goel', 'IT', 4, 8.0, { roles: 'DATA', short: 3, furthest: 'Interviewed', resume: 'Good' });
  pin('Deepak Yadav', 'ME', 0, 6.8, { roles: 'none', short: 0, furthest: 'none', resume: 'Missing' });
  pin('Esha Kapoor', 'CSE', 3, 7.9, { roles: 'SDE PRODUCT', short: 2, furthest: 'Shortlisted', resume: 'New' });
  pin('Sara Khan', 'CSE', 3, 8.4, { roles: 'AI SDE' });
  plan.near.forEach(([name, branch]) => pin(name, branch, 2, null, { reason: 'below' }));
  const seats = [['CSE', 3], ['CSE', 5], ['IT', 5], ['CSE', 4], ['ECE', 5]];
  plan.acme.strong.filter(([n]) => !all.some((s) => s.name === n)).forEach(([name], i) => {
    const [branch, stage] = seats[i % seats.length];
    const s = all.find((x) => !x.pinned && x.branch === branch && x.stage === stage && x.band === 3)
      || all.find((x) => !x.pinned && x.branch !== 'ME' && x.stage >= 3 && x.band === 3);
    Object.assign(s, { name, pinned: true });
  });
  [['Aarti Menon', 5], ['Farhan Qureshi', 4], ['Gita Suresh', 4], ['Harsh Vora', 3], ['Ila Banerjee', 4]].forEach(([n, st]) => pin(n, 'IT', st, null));

  // First thing that stopped them (I2)
  const middle = shuffle(all.filter((s) => s.stage === 2 && !s.reason));
  const have = (k) => all.filter((s) => s.reason === k).length;
  const pool = fill(plan.behind.slice(2).map((r) => [r.key, r.n - have(r.key)]));
  middle.forEach((s, i) => { s.reason = pool[i]; });
  all.forEach((s) => { if (s.stage === 0) s.reason = 'noresume'; if (s.stage === 1) s.reason = 'cutoff'; });

  // What happened to each student in the Acme job (O11)
  const strongNames = plan.acme.strong.map(([n]) => n);
  const strong = strongNames.map((n) => all.find((s) => s.name === n));
  strong.forEach((s) => { s.fate = 'g1'; });
  all.filter((s) => s.stage === 0).forEach((s) => { s.fate = 'noresume'; });
  // Inside a band, how many are in its upper half: 65 known students at 8.0 or more, 113 at 7.5, 178 at 7.0
  const upper = (band, isME, count, from) => {
    const group = all.filter((s) => s.stage > 0 && s.band === band && (s.branch === 'ME') === isME);
    const left = count - group.filter((s) => s.given && s.cgpa >= from).length;
    group.filter((s) => !s.given).forEach((s, i) => { s.cgpa = +(from + (i < left ? 0 : -0.5) + Math.floor(rnd() * 5) / 10).toFixed(1); });
  };
  upper(2, false, 23, 8); upper(2, true, 3, 8); upper(1, false, 65, 7); upper(1, true, 6, 7);
  const isEligible = (s) => s.branch !== 'ME' && (s.cgpa == null || s.cgpa >= 8);
  all.filter((s) => s.stage > 0 && s.cgpa == null).forEach((s) => { s.fate = 'look'; });
  const near = shuffle(all.filter((s) => !s.fate && isEligible(s)));
  fill([['g2', 22], ['g3', 19], ['g4', 7], ['look', 3]]).forEach((f, i) => { near[i].fate = f; });
  const out = all.filter((s) => !s.fate);
  out.forEach((s) => { s.fate = s.branch !== 'ME' ? 'cgpa' : s.cgpa >= 8 ? 'branch' : 'both'; });
  // Who each change would bring in
  const cg = out.filter((s) => s.fate === 'cgpa');
  cg.forEach((s) => { s.at75 = s.cgpa >= 7.5; s.at70 = s.cgpa >= 7; });
  out.filter((s) => s.fate === 'branch').forEach((s) => { s.addMe = true; });
  all.filter((s) => s.fate === 'g3').slice(0, 8).forEach((s) => { s.dockerNice = true; });

  all.forEach((s) => { s.cgpaText = s.cgpa == null ? 'unknown' : s.cgpa.toFixed(1); });
  P.students = all;
  P.strong = strong;
  P.byName = (name) => all.find((s) => s.name === name);
  P.furthest = (s) => s.furthest || ['No resume', 'Resume ready', 'Eligible', 'Shortlisted', 'Interviewed', 'Placed'][s.stage];

  const FATES = { g1: 'Strong', g2: 'Good', g3: 'Partial', g4: 'Few', look: 'Needs a look', noresume: 'No resume', cgpa: 'CGPA only', branch: 'Branch only', both: 'CGPA and branch' };
  P.fateName = (f) => FATES[f];
  const inBranch = (b) => (s) => !b || b === 'All' || s.branch === b;
  // "stage:3:ECE" and friends. Every clickable number goes through here, so the list always matches the count.
  P.query = (spec) => {
    const [kind, a, b, c] = spec.split(':');
    const pick = (title, test) => ({ title, list: all.filter(test) });
    if (kind === 'stage') return pick(`${plan.stages[a]}${b && b !== 'All' ? ', ' + b : ''}`, (s) => s.stage >= +a && inBranch(b)(s));
    if (kind === 'lost') return pick(`Got as far as "${plan.stages[a].toLowerCase()}"${b && b !== 'All' ? ', ' + b : ''}`, (s) => s.stage === +a && inBranch(b)(s));
    if (kind === 'never') return pick('Never shortlisted', (s) => s.stage < 3);
    if (kind === 'reason') return pick(plan.behind.find((r) => r.key === a).label, (s) => s.reason === a);
    if (kind === 'second') return pick('Need only a second look', (s) => s.reason === 'below' || s.reason === 'look');
    if (kind === 'fate') return pick('Acme, AI Engineer Intern: ' + FATES[a], (s) => s.fate === a);
    if (kind === 'eligible') return pick('Eligible for Acme, AI Engineer Intern', (s) => ['g1', 'g2', 'g3', 'g4', 'look'].includes(s.fate));
    if (kind === 'good') return pick('Good matches for Acme, AI Engineer Intern', (s) => s.fate === 'g1' || s.fate === 'g2');
    if (kind === 'flag') return pick('Students this change would affect', (s) => s[a]);
    if (kind === 'cell') return pick(`${a === 'All' ? 'All branches' : a}, ${b === 'All' ? 'any CGPA' : plan.bands[b]}${c ? ', placed' : ''}`,
      (s) => s.stage >= (c ? 5 : 1) && inBranch(a)(s) && (b === 'All' || s.band === +b));
    return pick('Students', () => true);
  };
})();
