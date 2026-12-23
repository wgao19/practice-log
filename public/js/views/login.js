import { h } from '../dom.js';
import { enter, store } from '../store.js';

const TEXT = {
  login: { button: 'Log in', ask: 'New here? ', swap: 'Create an account', to: 'register' },
  register: { button: 'Create account', ask: 'Already have an account? ', swap: 'Log in', to: 'login' },
  google: { button: 'Create account', ask: 'Changed your mind? ', swap: 'Back to log in', to: 'login' },
};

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

  function draw(kind) {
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
      h('h1', {}, kind === 'google' ? 'Pick your handle' : 'Practice Log'),
      h('p', {}, kind === 'google'
        ? 'You’re signed in with Google. One last step.'
        : 'Time your practice and keep a journal of it.'),
      store.googleClientId && kind !== 'google'
        && h('div', { class: 'google-area' }, googleBox, h('p', {}, 'or use a password')),
      form,
      h('p', {}, text.ask, h('button', {
        class: 'link', type: 'button',
        onclick: () => { app.notify(''); draw(text.to); },
      }, text.swap)),
    ].filter(Boolean));
    form.elements.handle.focus();
  }

  draw('login');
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
    window.google.accounts.id.renderButton(box, { theme: 'outline', size: 'large', text: 'continue_with', width: 280 });
  }).catch(() => { library = undefined; onError(); });
}
