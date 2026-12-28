// Figures copied from buildPlan.md section 8. Everything here is made up. Do not add statistics.
window.P = { screens: {}, acts: {}, dir: 'register', mode: 'light', state: 'ready' };

P.plan = {
  branches: ['CSE', 'IT', 'ECE', 'ME'],
  stages: ['Students', 'Resume ready', 'Eligible for one', 'Shortlisted', 'Interviewed', 'Offer accepted'],
  // reached each stage, by branch (I1)
  season: {
    CSE: [210, 202, 196, 142, 94, 71], IT: [110, 104, 98, 63, 39, 29],
    ECE: [120, 108, 92, 46, 25, 15], ME: [60, 48, 32, 10, 6, 3],
  },
  bands: ['under 6.5', '6.5 to 7.5', '7.5 to 8.5', '8.5 and up', 'unknown'],
  // [placed, students with a resume] (I5)
  explore: {
    CSE: [[5, 40], [29, 95], [20, 38], [17, 26], [0, 3]], IT: [[2, 20], [12, 52], [9, 20], [6, 10], [0, 2]],
    ECE: [[1, 30], [6, 58], [5, 13], [3, 6], [0, 1]], ME: [[0, 18], [1, 19], [1, 8], [1, 3], [0, 0]],
  },
  // I2, in the order they are checked
  behind: [
    { key: 'noresume', label: 'No resume uploaded', n: 38, who: 'Student', fix: 'remind them' },
    { key: 'cutoff', label: 'Never met a cutoff', n: 44, who: 'Company', fix: 'ask for less' },
    { key: 'listed', label: 'Skills only listed, no proof', n: 64, who: 'Student', fix: 'rewrite resume' },
    { key: 'missing', label: 'A core skill is missing', n: 58, who: 'Training', fix: '' },
    { key: 'below', label: 'Good match, ranked just below', n: 23, who: 'You', fix: 'second look' },
    { key: 'look', label: 'Needs a look, never settled', n: 12, who: 'You', fix: 'settle them' },
  ],
  near: [
    ['Esha Nambiar', 'CSE', 'Helio, SDE 1, Good 71', '4 places'],
    ['Faiz Khan', 'IT', 'Acme, Data Intern, Good 69', '2 places'],
    ['Gauri Patil', 'ECE', 'Northwind, Web, Good 66', '7 places'],
  ],
  // I3: skill, jobs asking of 24, students with proof, only listed, what to do
  skills: [
    ['Docker', 11, 42, 96, 'Resume help'], ['LLM apps', 9, 61, 83, 'Resume help'], ['Kubernetes', 6, 9, 51, 'Training'],
    ['React', 14, 168, 71, 'no gap'], ['SQL', 17, 203, 98, 'no gap'], ['Java', 10, 121, 140, 'Resume help'],
  ],
  skillHeat: [['Docker', 14, 9, 4, 2], ['LLM apps', 19, 14, 6, 4], ['SQL', 59, 49, 24, 19]],
  // I4
  outcomes: [['Strong', 190, 74, '3.9'], ['Good', 158, 41, '2.6'], ['Others', 64, 9, '1.4']],
  stopped: [['Test', 61], ['Interview depth', 44], ['Communication', 27], ['Withdrew', 19], ['Role filled', 12]],
  explainTest: [
    ['Listed the core skill, no proof', '38%', '17%', 'likely'],
    ['From the SDE role', '64%', '55%', 'unclear'],
    ['CGPA under 7.5', '21%', '19%', 'no'],
  ],
  // Acme, AI Engineer Intern (O3, O4, O11)
  acme: {
    cutoffs: { '8.0': { eligible: 71, cgpaOnly: 343 }, '7.5': { eligible: 119, cgpaOnly: 295 }, '7.0': { eligible: 184, cgpaOnly: 230 } },
    groups: [
      { key: 'g1', label: 'Strong', n: 14 }, { key: 'g2', label: 'Good', n: 22 }, { key: 'g3', label: 'Partial', n: 19 },
      { key: 'g4', label: 'Few', n: 7 }, { key: 'look', label: 'Needs a look', n: 9 }, { key: 'ne', label: 'Not eligible', n: 391 },
    ],
    reqs: [
      ['Building LLM apps', 'core', 23, 19, 29], ['FastAPI or Django', 'core', 41, 12, 18],
      ['SQL', 'must', 52, 9, 10], ['Docker', 'must', 17, 14, 40],
    ],
    strong: [
      ['Asha Rao', 'AI', 'High', 'Built a RAG chatbot used...'], ['Dev Malhotra', 'SDE', 'High', 'Deployed an LLM service...'],
      ['Sara Khan', 'AI', 'Medium', 'Fine-tuned a support model, 31% fewer tickets'], ['Ishaan Pillai', 'SDE', 'High', 'Agent that books hostel...'],
      ['Meera Joshi', 'AI', 'High', 'Search over 2,000 lectures'], ['Kabir Sethi', 'DATA', 'Medium', 'FastAPI service for exam...'],
      ['Rohan Das', '', '', 'Answers from hostel rules'], ['Nila Varma', '', '', 'Chat with lab manuals'], ['Arjun Nair', '', '', ''],
      ['Tara Bose', '', '', ''], ['Vikram Shah', '', '', ''], ['Zoya Ali', '', '', ''], ['Om Kulkarni', '', '', ''], ['Leela Menon', '', '', ''],
    ],
  },
  companies: [
    ['Acme', 3, 1, 31, '11', 2.4, 'today', 0], ['Northwind', 2, 1, 12, '5', 3.0, '2 days ago', 2], ['Lumen', 1, 0, 12, 'waiting', 2.1, '9 days ago', 9],
    ['Helio', 4, 1, 58, '21', 3.9, 'today', 0], ['Orbit', 2, 1, 20, '2', 4.4, '4 days ago', 4],
  ],
  kpi: {
    placed: 'Students with an accepted offer, divided by students available.',
    never: 'Available students on no shortlist this season.',
    days: 'Average days from JD upload to export.',
    offers: 'Offers, divided by students sent, times 10.',
    good: 'Strong and Good, out of eligible students, for one job.',
  },
};
