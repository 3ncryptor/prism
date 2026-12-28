// Loading, empty and error for every signed-in screen. The prototype bar switches between them.
(function () {
  const S = {
    O0: { doing: 'Counting this season', empty: null, fail: "Today's numbers did not load", lost: 'Nothing was lost. Your open jobs are still running.' },
    O1: { doing: 'Loading companies', empty: ['No companies yet', 'Add the first company and its jobs will be listed here.', 'Add company'], fail: 'The company list did not load', lost: 'Nothing was lost.' },
    O2: { doing: 'Loading Acme', empty: ['No jobs from this company yet', 'Upload a job description and Prism drafts the checklist.', 'Upload JD (PDF)'], fail: 'This company did not load', lost: 'Nothing was lost.' },
    O3: { doing: 'Drafting the checklist from the JD', empty: ['Prism could not draft this checklist', 'The JD text is saved. You can write the requirements yourself.', 'Write the checklist yourself'], fail: 'Your last change was not saved', lost: 'The CGPA cutoff is still 8.0 on our side. Your other edits are safe.' },
    O4: { doing: 'Reading resumes, best matches first', empty: ['Nobody is Strong for this job', 'No resume shows proof of both core requirements. Why shows which rule or skill stopped them.', 'See why', 'O11'], fail: 'The check stopped while reading resumes', lost: 'Results so far are saved. Retry carries on from there.' },
    O5: { doing: 'Loading the shortlist', empty: ['No one is on this shortlist', 'Add students from Results. The 14 Strong ones are one click away.', 'Open Results', 'O4'], fail: 'The export failed', lost: 'The shortlist is saved. Nothing was sent to the company.' },
    O6: { doing: 'Searching resumes', empty: ['Ask about the students in this job', 'Try "Who has used Docker in a project?"', 'Open Results', 'O4'], fail: 'That question got no answer', lost: 'It did not use up one of your questions.' },
    O7: { doing: 'Checking each service', empty: ['Nothing to report', 'Problems appear here when a resume cannot be read or an answer is rejected.', 'Back to Today', 'O0'], fail: 'The checks did not run', lost: 'Resume reading may still be working.' },
    O8: { doing: 'Loading 214 skills', empty: ['No skills yet', 'Add skills so Prism knows that "k8s" and "Kubernetes" are the same.', 'Add a skill'], fail: 'Settings did not load', lost: 'Nothing was changed.' },
    O9: { doing: 'Loading students', empty: ['No students match', 'Filters in use: ME, CGPA 9 and up, Placed.', 'Clear filters'], fail: 'The student list did not load', lost: 'Nothing was lost.' },
    O10: { doing: 'Going through 24 jobs', empty: ['No job results yet', 'They appear after the first job this student is checked for.', 'Back to students', 'O9'], fail: "This student's history did not load", lost: 'Nothing was lost.' },
    O11: { doing: 'Counting who each rule stopped', empty: ['This job has not been run', 'Approve the checklist and check all students. Then this page shows where they were lost.', 'Open the checklist', 'O3'], fail: 'The breakdown did not load', lost: 'Results and the shortlist are safe.' },
    I1: { doing: 'Counting 500 students', empty: ['No season data yet', 'This fills in after the first job is checked.', 'Go to Companies', 'O1'], fail: 'Season did not load', lost: 'Nothing was lost.' },
    I2: { doing: 'Finding what stopped each student', empty: ['Everyone has been shortlisted at least once', 'There is no one to list here.', 'Back to Season', 'I1'], fail: 'Left behind did not load', lost: 'Nothing was lost.' },
    I3: { doing: 'Comparing jobs with resumes', empty: ['No checklists yet', 'Skills need at least one approved checklist to compare with.', 'Go to Companies', 'O1'], fail: 'Skills did not load', lost: 'Nothing was lost.' },
    I4: { doing: 'Loading outcomes', empty: ['No outcomes recorded', 'Paste a company reply on any shortlist and this page starts counting.', 'Record one', 'O5'], fail: 'Outcomes did not load', lost: 'Recorded results are safe.' },
    I5: { doing: 'Counting your question', empty: ['No students match', 'Filters in use: Graduating 2028, Has a resume.', 'Clear filters'], fail: 'That count failed', lost: 'Your choices are kept.' },
    S1: { doing: 'Loading your resumes', empty: ['You have no resume here yet', 'Upload one and Prism checks it for every open job. PDF with real text, up to 5 MB.', 'Upload a resume'], fail: 'Your resume did not upload', lost: 'This PDF is a picture of a page. Export it again from Word or Google Docs. Your other resumes are safe.' },
    S2: { doing: 'Loading your facts', empty: ['Your college has not added your facts', 'Fill in your branch and CGPA to be counted.', 'Add my facts'], fail: 'Your facts were not saved', lost: 'What you typed is still in the form.' },
    S3: { doing: 'Loading your results', empty: ['Nothing published yet', 'Your resumes are checked for every open job automatically.', 'See my resumes', 'S1'], fail: 'Your results did not load', lost: 'Nothing was lost.' },
    S4: { doing: 'Reading this resume, about 20 seconds', empty: ['Prism found no skills in this resume', 'Check that the PDF has real text, then replace it.', 'Replace'], fail: 'This resume could not be read', lost: 'Your older version is still in use.' },
  };
  let slow;
  P.hasStates = (id) => !!S[id];
  P.stateBody = (id, state, title) => {
    const s = S[id];
    if (state === 'loading') {
      clearTimeout(slow); slow = setTimeout(() => { const p = P.$('#doing'); if (p) p.textContent = s.doing + '...'; }, 5000);
      const w = [92, 78, 85, 64, 90, 72, 81, 58];
      return `${P.head(title)}<div aria-busy="true" style="margin-top:26px;max-width:760px"><p class="sr">Loading</p>${w.map((x) => `<div class="sk" style="width:${x}%"></div>`).join('')}<p class="muted" id="doing" role="status"></p></div>`;
    }
    if (state === 'empty' && id === 'O0') {
      return `${P.head('Today', { sub: 'Set up your first season' })}<ol class="steps" style="max-width:620px">
        <li><span>Add a company</span>${P.go('O1', 'Add company', 'btn fill')}</li><li><span>Upload its job description</span>${P.go('O2', 'Upload JD', 'btn')}</li>
        <li><span>Invite students to add their resumes</span>${P.go('O9', 'Invite', 'btn')}</li></ol>`;
    }
    if (state === 'empty') {
      const [head, text, act, go] = s.empty;
      return `${P.head(title)}<div class="state"><h2>${head}</h2><p>${text}</p><button class="btn fill" ${go ? `data-go="${go}"` : 'data-act="ready"'}>${act}</button></div>`;
    }
    return `${P.head(title)}<div class="state" role="alert"><h2>${P.st('bad', 'warn', s.fail)}</h2><p>${s.lost}</p><button class="btn fill" data-act="ready">${id === 'S1' ? 'Choose another file' : 'Retry'}</button></div>`;
  };
  P.acts.ready = () => { P.state = 'ready'; P.nav(P.id + (P.param ? ':' + P.param : '')); };
})();
