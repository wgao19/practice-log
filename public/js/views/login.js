import { h } from '../dom.js';
import { enter, store } from '../store.js';

export function loginView(app) {
  const el = h('div', { class: 'cover login' });

  function draw(kind) {
    const joining = kind === 'register';
    const button = h('button', { class: 'button' }, joining ? 'Create account' : 'Log in');
    const field = (name, label, props, hint) => h('label', {}, label,
      h('input', { name, required: true, ...props }),
      hint && h('span', { class: 'hint' }, hint));

    const form = h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(form));
        app.run(button, async () => {
          await enter(kind, fields);
          app.render();
        });
      },
    },
    field('handle', 'Handle', {
      autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: 20,
      ...(joining && { pattern: '[A-Za-z0-9_]{3,20}', title: '3 to 20 letters, numbers or underscores' }),
    }, joining && '3 to 20 letters, numbers or underscores. No one else can have the same one.'),
    field('password', 'Password', {
      type: 'password',
      autocomplete: joining ? 'new-password' : 'current-password',
      ...(joining && { minlength: 8, maxlength: 200 }),
    }, joining && 'At least 8 characters.'),
    joining && store.inviteRequired && field('invite', 'Invite code', { autocomplete: 'off' }),
    button);

    el.replaceChildren(
      h('h1', {}, 'Practice Log'),
      h('p', { class: 'lede' }, 'Time your practice and keep a journal of it.'),
      form,
      h('p', {}, joining ? 'Already have an account? ' : 'New here? ',
        h('button', {
          class: 'link', type: 'button',
          onclick: () => { app.notify(''); draw(joining ? 'login' : 'register'); },
        }, joining ? 'Log in' : 'Create an account')),
    );
    form.elements.handle.focus();
  }

  draw('login');
  return el;
}
