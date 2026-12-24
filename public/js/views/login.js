import { h } from '../dom.js';
import { enter, store } from '../store.js';

const TEXT = {
  login: { title: 'Log in', button: 'Log in', ask: 'New here? ', swap: 'Create an account', to: 'register' },
  register: { title: 'Create an account', button: 'Create account', ask: 'Already have an account? ', swap: 'Log in', to: 'login' },
  google: { title: 'Pick your handle', button: 'Create account', ask: 'Changed your mind? ', swap: 'Back to log in', to: 'start' },
};

/**
 * Starts with a choice of Google or a password, and shows the form for a password only
 * once it's chosen. Where Google isn't set up there's nothing to choose, so it starts
 * with the form.
 */
export function loginView(app) {
  const el = h('div', { class: 'cover login' });
  let credential; // Google's token, while someone new picks a handle

  const googleBox = h('div', { class: 'google' });
  if (store.googleClientId) {
    showGoogleButton(googleBox, async (token) => {
      app.notify('');
      try {
        if (await enter('google', { credential: token })) return app.render();
        credential = token;
        draw('google');
      } catch (err) {
        app.handle(err);
      }
    }, () => app.notify('Couldn’t load Google sign-in. You can still use a password.'));
  }

  const tagline = () => h('p', { class: 'login-tagline' }, 'Time your practice and keep a journal of it.');

  function drawStart(focus) {
    const password = h('button', { class: 'button quiet', type: 'button', onclick: () => draw('login') }, 'Continue with a password');
    el.classList.add('is-start');
    el.replaceChildren(h('h1', {}, 'Practice Log'), tagline(), h('div', { class: 'login-ways' }, googleBox, password));
    if (focus) password.focus();
  }

  function draw(kind) {
    if (kind === 'start') return drawStart(true);
    const first = kind === 'login' && !store.googleClientId;
    el.classList.remove('is-start');
    const text = TEXT[kind];
    const joining = kind !== 'login';
    const button = h('button', { class: 'button' }, text.button);
    const field = (name, label, props, hint) => h('label', {}, label,
      h('input', { name, required: true, ...props }),
      hint && h('span', { class: 'hint' }, hint));

    const form = h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(form));
        app.run(button, async () => {
          await enter(kind, kind === 'google' ? { ...fields, credential } : fields);
          app.render();
        });
      },
    },
    field('handle', 'Handle', {
      autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: 20,
      ...(joining && { pattern: '[A-Za-z0-9_]{3,20}', title: '3 to 20 letters, numbers or underscores' }),
    }, joining && '3 to 20 letters, numbers or underscores. No one else can have the same one.'),
    kind !== 'google' && field('password', 'Password', {
      type: 'password',
      autocomplete: joining ? 'new-password' : 'current-password',
      ...(joining && { minlength: 8, maxlength: 200 }),
    }, joining && 'At least 8 characters.'),
    joining && store.inviteRequired && field('invite', 'Invite code', { autocomplete: 'off' }),
    button);

    el.replaceChildren(...[
      h('h1', {}, first ? 'Practice Log' : text.title),
      first && tagline(),
      kind === 'google' && h('p', {}, 'You’re signed in with Google. One last step.'),
      form,
      h('p', {}, text.ask, h('button', {
        class: 'link', type: 'button',
        onclick: () => { app.notify(''); draw(text.to); },
      }, text.swap)),
      store.googleClientId && kind !== 'google' && h('button', {
        class: 'link', type: 'button', onclick: () => { app.notify(''); draw('start'); },
      }, 'Use Google instead'),
    ].filter(Boolean));
    form.elements.handle.focus();
  }

  if (store.googleClientId) drawStart();
  else draw('login');
  return el;
}

let library;
let onCredential; // Google keeps the first callback it is given, so point it here

function showGoogleButton(box, callback, onError) {
  onCredential = callback;
  library ??= new Promise((resolve, reject) => {
    const script = h('script', { src: 'https://accounts.google.com/gsi/client', async: true, onload: resolve, onerror: reject });
    document.head.append(script);
  }).then(() => {
    window.google.accounts.id.initialize({
      client_id: store.googleClientId, ux_mode: 'popup', callback: ({ credential }) => onCredential(credential),
    });
  });
  library.then(() => {
    window.google.accounts.id.renderButton(box, { theme: 'outline', size: 'large', text: 'continue_with', width: Math.min(384, document.documentElement.clientWidth - 40) });
  }).catch(() => { library = undefined; onError(); });
}
