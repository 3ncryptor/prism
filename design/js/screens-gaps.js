// I3 Skills and I4 Outcomes
(function () {
  const { skills, skillHeat, outcomes, stopped, explainTest, branches } = P.plan;
  let cause = 'Test';
  const pct = (n) => (n / 462) * 100;
  P.screens.I3 = { title: 'Insights: Skills', role: 'officer', render: () => P.insights('I3', `
    <p class="lead block">Docker is the widest gap: 11 of 24 jobs ask for it, 9% of students show it.</p>
    <section class="block0"><p class="legend"><span><i class="k-g1"></i>Students with proof</span><span><i class="k-g4"></i>Only listed, no proof</span><span>Full width is the 462 students with a resume</span></p>
      ${P.table(['Skill', { t: 'Jobs asking, of 24', c: 'n' }, { t: 'With proof', c: 'n' }, { t: 'Only listed', c: 'n' }, '<span class="sr">Drawn to scale</span>', 'What to do'], skills.map(([n, jobs, has, listed, act]) => `<tr>
        <th scope="row">${n}</th><td class="n" data-l="Jobs">${P.gap(jobs, `${jobs} jobs asking for ${n}`)}</td><td class="n" data-l="Proof">${P.gap(has, `${has} students with proof of ${n}`)}</td><td class="n" data-l="Listed">${P.gap(listed, `${listed} students who only list ${n}`)}</td>
        <td class="wide barcell"><div class="strip" tabindex="0" data-tip="${n}: ${has} with proof, ${listed} only listed, ${462 - has - listed} with neither"><i class="proof" style="width:${pct(has)}%"></i><i class="listed" style="width:${pct(listed)}%"></i></div></td>
        <td>${act === 'no gap' ? P.st('mute', 'ok', 'no gap') : act === 'Training' ? P.st('warn', 'warn', 'Training') : P.st('warn', 'half', 'Resume help')}</td></tr>`), 'stack')}
      <p class="note">Many only listed means resume help, because they may know it and have not shown it. Few listed means training.</p></section>
    <div class="cols even block">
      <section><h2>Skills against branches</h2><p class="muted small">Share of students with proof. Darker is more students.</p>
        <div class="heat">${P.table(['', ...branches.map((b) => ({ t: b, c: 'n' }))], skillHeat.map(([n, ...v]) => `<tr><th scope="row">${n}</th>${v.map((x, i) => `<td><button class="cell h${x > 45 ? 4 : x > 22 ? 3 : x > 12 ? 2 : x > 5 ? 1 : 0}" data-gap="the ${branches[i]} students with proof of ${n} (${x}%)">${x}%</button></td>`).join('')}</tr>`))}</div></section>
      <section><h2>What if they added proof?</h2><p style="margin:8px 0"><label>If 30 students who only list <select aria-label="Skill"><option>Docker</option>${skills.slice(1).map((s) => `<option disabled>${s[0]} (no figures in the plan)</option>`).join('')}</select> added proof of it:</label></p>
        <p class="lead"><strong>7 of the 11</strong> jobs asking for it would gain at least one good match.</p>
        <div class="mini jobs11" role="img" aria-label="7 of 11 jobs">${Array.from({ length: 11 }, (_, i) => `<i class="${i < 7 ? 'k-on' : 'k-lost'}"></i>`).join('')}</div><p class="note">One mark is one job here.</p></section>
    </div>`) };

  const ranges = () => {
    const W = 360, L = 7, R = 10, x = (v) => L + v * (W - L - R) / 10;
    return outcomes.map(([name, sent, offers, per]) => {
      const [lo, hi] = P.wilson(offers, sent).map((v) => v * 10), pad = (v) => v.toFixed(1);
      return `<tr><th scope="row">${name}</th><td class="n" data-l="Sent">${P.gap(sent, `${sent} ${name} students sent`)}</td><td class="n" data-l="Offers">${P.gap(offers, `${offers} ${name} students with offers`)}</td><td class="n" data-l="Per 10"><strong>${per}</strong></td>
        <td class="wide barcell"><svg class="svgc" viewBox="0 0 ${W} 24" tabindex="0" role="img" aria-label="${name}: ${per} per 10, likely ${pad(lo)} to ${pad(hi)}" data-tip="${name}: ${per} offers per 10 sent, likely between ${pad(lo)} and ${pad(hi)}">
        ${[0, 2, 4, 6, 8, 10].map((v) => `<line class="grid" x1="${x(v)}" x2="${x(v)}" y1="0" y2="24"/>`).join('')}<line class="rng" x1="${x(lo)}" x2="${x(hi)}" y1="12" y2="12"/><circle class="pt" cx="${x(+per)}" cy="12" r="6"/></svg></td></tr>`;
    }).join('') + `<tr class="axis"><td colspan="4"></td><td><svg class="svgc" viewBox="0 0 ${W} 18" aria-hidden="true">${[0, 2, 4, 6, 8, 10].map((v) => `<text x="${x(v)}" y="13" text-anchor="${v ? (v === 10 ? 'end' : 'middle') : 'start'}">${v}</text>`).join('')}</svg></td></tr>`;
  };
  P.screens.I4 = { title: 'Insights: Outcomes', role: 'officer', render: () => P.insights('I4', `
    <p class="lead block">412 sent, 124 offers. Strong students get offers more often than Good ones.</p>
    <section class="block0"><h2>Offers per 10 sent, by Prism's group</h2>
      ${P.table(['Group', { t: 'Sent', c: 'n' }, { t: 'Offers', c: 'n' }, { t: 'Per 10', c: 'n' }, 'The line is the likely range'], [ranges()], 'stack')}
      <p class="note">If Good did as well as Strong, Prism's groups would be wrong and the scoring would need correcting.</p></section>
    <div class="cols even block">
      <section><div class="headrow"><h2>Why 288 got no offer</h2><button class="btn" data-go="O5">Add missing reasons</button></div>
        <div class="causes">${stopped.map(([n, v]) => `<button data-act="cause" data-k="${n}" aria-pressed="${n === cause}"><span>${n}</span><span class="n">${v}</span><span><span class="bar" style="width:${(v / 125) * 100}%"></span></span></button>`).join('')}
        <div class="row"><span class="muted">Not recorded</span><span class="n">125</span><span><span class="bar hollow" style="width:100%"></span></span></div></div>
        <p class="note">163 reasons recorded, 125 missing. Pick a reason to compare those students.</p></section>
      <section><h2>${cause === 'Test' ? 'What do students stopped by the test have in common?' : `Stopped by: ${cause.toLowerCase()}`}</h2>
        ${cause === 'Test' ? P.table(['Fact', { t: 'Stopped by test', c: 'n' }, { t: 'Others sent', c: 'n' }, 'Cause?'], explainTest.map((r) => `<tr><td>${r[0]}</td><td class="n">${r[1]}</td><td class="n">${r[2]}</td><td>${P.verdict(r[3])}</td></tr>`))
          + '<p class="note">"Likely" means the gap is large and hard to put down to luck. It is a pattern, not proof.</p>'
        : `<p class="muted" style="margin-top:8px">The plan compares the test group only. In the product, all ${stopped.find((s) => s[0] === cause)[1]} students stopped by ${cause.toLowerCase()} are compared here in the same way.</p><p style="margin-top:10px"><button class="btn" data-act="cause" data-k="Test">Show the test group</button></p>`}</section>
    </div>`) };
  P.acts.cause = (el) => { cause = el.dataset.k; P.render(true); P.$(`.causes [data-k="${cause}"]`).focus({ preventScroll: true }); };
})();
