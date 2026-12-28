// A1 to A7: before signing in, and the account page
(function () {
  const L = [
    ['Building REST APIs', '"Built the <mark data-m>order API in FastAPI</mark>, used by 400 students"', P.mark.used(', with a result')],
    ['Docker', '"Python, <mark data-m>Docker</mark>, Git"', P.mark.listed()],
    ['Kubernetes', '<span class="muted">Nothing found</span>', P.mark.none()],
  ];
  P.screens.A1 = { title: 'Landing', role: 'any', render: () => `
    <main class="land" id="main">
      <div class="top"><span class="brand">${P.logo}Prism</span>${P.go('A2', 'Sign in', 'btn')}</div>
      <section class="land-top">
        <h1 tabindex="-1">Every student checked.<br>Every match backed by a line from their resume.</h1>
        <p>Prism compares all your students' resumes with a job description and gives the placement cell a shortlist it can explain.</p>
        <p class="filters"><button class="btn fill" data-go="O0">Try the demo</button><a class="link" href="#how" data-act="how">How it works</a></p>
      </section>
      <section id="how" tabindex="-1">
        <h2>What a match looks like</h2>
        <table class="stack proofs"><thead><tr><th scope="col">The company asks for</th><th scope="col">What the resume says</th><th scope="col">Prism's mark</th></tr></thead>
        <tbody>${L.map((r) => `<tr tabindex="0"><th scope="row">${r[0]}</th><td class="wide">${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table>
        <p class="note">Point at a requirement to see the words that prove it.</p>
      </section>
      <section class="block cols even">
        <div><h2>Measured, not promised</h2><p class="muted">The result table goes here after experiment X4.</p></div>
        <div><h2>Code on GitHub</h2><p class="muted">The demo uses made-up people only.</p></div>
      </section>
    </main>` };

  const field = (label, type, value = '', extra = '', name = label) => `<label class="field"><span>${label}${type === 'password' && extra !== 'plain' ? '<button type="button" class="link small" data-act="showPw">Show</button>' : ''}</span><input type="${type}" value="${value}" autocomplete="off" aria-label="${name}">${extra && extra !== 'plain' ? `<span class="hint">${extra}</span>` : ''}</label>`;
  const auth = (id, title, h1, body) => { P.screens[id] = { title, role: 'any', render: () => `<main class="auth" id="main"><span class="brand">${P.logo}Prism</span><h1 tabindex="-1">${h1}</h1>${body()}</main>` }; };
  const form = (act, inner, btn) => `<form data-form="${act}" novalidate>${inner}<p class="err" role="alert" hidden></p><button class="btn fill full">${btn}</button></form>`;

  auth('A2', 'Sign in', 'Sign in', () => form('signin', field('Email', 'email') + field('Password', 'password'), 'Sign in') + `<p>${P.go('A5', 'Forgot password?')}</p><p>New here? ${P.go('A3', 'Sign up')}</p>`);
  auth('A3', 'Sign up', 'Create your account', () => form('signup', field('Full name', 'text') + field('College email', 'email') + field('Password', 'password', '', 'At least 8 characters'), 'Create account') + `<p>Have one? ${P.go('A2', 'Sign in')}</p>`);
  auth('A4', 'Verify', 'Check your email', () => `<p>We sent a link to <strong>asha@example.com</strong>.</p><p class="muted">Not there after a minute? Check spam, or send another.</p><button class="btn fill full" data-act="resend">Send a new link</button><p>Wrong address? ${P.go('A3', 'Change it')}</p>`);
  auth('A5', 'Forgot password', 'Forgot your password?', () => `<p class="muted">Enter your email and we'll send a link to choose a new one.</p>` + form('forgot', field('Email', 'email'), 'Send the link') + `<p>${P.go('A2', 'Back to sign in')}</p>`);
  auth('A6', 'Reset password', 'Choose a new password', () => form('reset', field('New password', 'password', '', 'At least 8 characters') + field('Confirm', 'password', '', 'plain'), 'Save password') + `<p>Link expired? ${P.go('A5', 'Get a new one')}</p>`);

  const account = () => {
    const o = P.role === 'officer';
    return `<div style="max-width:440px">
      ${P.head('Account')}
      <form data-form="account">${field('Name', 'text', o ? 'Priya' : 'Naina Kohli')}${field('Email', 'email', o ? 'priya@example.com' : 'naina@example.com')}<p style="margin-top:18px"><button class="btn fill">Save</button></p></form>
      <section class="block"><h2>Password</h2><p style="margin-top:8px">${P.go('A6', 'Change password', 'btn')}</p></section>
      <section class="block"><h2>Delete my account</h2><p class="muted" style="margin:6px 0 10px">${o ? 'Your jobs and shortlists stay with the placement cell.' : 'Your resumes, facts and results are removed.'}</p>
        <div id="del"><button class="btn" data-act="askDelete">Delete my account</button></div></section></div>`;
  };
  P.screens.A7 = { title: 'Account', role: 'both', render: () => (P.role === 'officer' ? P.officer('', account()) : P.studentShell('', account())) };

  const say = (form, text, bad) => { const e = P.$('.err', form); e.textContent = text; e.hidden = false; if (bad) { bad.setAttribute('aria-invalid', 'true'); bad.focus(); } };
  P.forms = {
    signin: (f) => { const [email, pw] = P.$$('input', f); if (!email.value || !pw.value) return say(f, 'Enter your email and password.', email.value ? pw : email); if (pw.value.length < 8) return say(f, 'That email or password is not right.', pw); P.nav(P.role === 'student' ? 'S1' : 'O0'); },
    signup: (f) => { const i = P.$$('input', f); const empty = i.find((x) => !x.value); if (empty) return say(f, 'Fill in all three boxes.', empty); if (i[2].value.length < 8) return say(f, 'Use at least 8 characters for the password.', i[2]); P.nav('A4'); },
    forgot: (f) => { const i = P.$('input', f); if (!i.value.includes('@')) return say(f, 'Enter the email you signed up with.', i); P.toast('If that address has an account, a link is on its way.'); },
    reset: (f) => { const [a, b] = P.$$('input', f); if (a.value.length < 8) return say(f, 'Use at least 8 characters.', a); if (a.value !== b.value) return say(f, 'The two passwords do not match.', b); P.toast('Password saved'); P.nav('A2'); },
    account: () => P.toast('Saved'),
  };
  Object.assign(P.acts, {
    how: (el, e) => { e.preventDefault(); const h = P.$('#how'); h.scrollIntoView({ block: 'center' }); h.focus(); },
    showPw: (el) => { const i = P.$('input', el.closest('.field')); i.type = i.type === 'password' ? 'text' : 'password'; el.textContent = i.type === 'password' ? 'Show' : 'Hide'; },
    resend: () => P.toast('Sent again to asha@example.com'),
    askDelete: () => { P.$('#del').innerHTML = `<p>This can't be undone.</p><p class="filters"><button class="btn" data-act="noDelete">Keep my account</button><button class="btn" data-act="yesDelete">Yes, delete it</button></p>`; P.$('#del button').focus(); },
    noDelete: () => P.render(), yesDelete: () => { P.toast('In the product this deletes the account.'); P.nav('A1'); },
  });
})();
