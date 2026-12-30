import { h } from '../dom.js';
import { day, time } from '../format.js';
import { tidyName } from '../instruments.js';
import { localDay } from '../stats.js';
import { addDevice, listDevices, now, removeDevice, renameDevice } from '../store.js';

// The two kinds of key, which the server checks in server/keys.js. The first is chosen unless
// someone picks the other, because it can see less.
const KINDS = {
  timer: {
    name: 'Only the timer', short: 'Only the timer',
    note: 'Start, pause, resume and finish, and ask how it’s going. Enough for Siri.',
  },
  totals: {
    name: 'The timer, your totals and your journals', short: 'Timer, totals and journals',
    note: 'Also your time today and this week, and the names of your journals and instruments. For a device with a screen.',
  },
};

/** When a device last used its key, in words. */
export function lastUsed(at, today = now()) {
  if (at === null) return 'Not used yet';
  const date = localDay(at);
  if (date === localDay(today)) return `Last used today at ${time(at)}`;
  const sameYear = date.slice(0, 4) === localDay(today).slice(0, 4);
  return `Last used ${day(date, { day: 'numeric', month: 'long', ...(!sameYear && { year: 'numeric' }) })}`;
}

/** What can control this person's timer. A new key is only ever in this page, and goes when it's left. */
export function devicesView(app) {
  let devices = [];
  let keyFor = null; // the id of the device whose key is on show
  const status = h('p', { class: 'device-status', role: 'status', tabindex: -1 });
  const list = h('div');
  const adding = h('section', { class: 'device-add', 'aria-labelledby': 'add-title' });

  /** Says what changed. With `focus`, also goes there, because what had the focus is gone. */
  function say(message, focus) {
    status.textContent = message;
    if (focus) status.focus();
  }

  /**
   * Runs a request from a button. app.handle() draws the page again after a 404 or a 409,
   * which would lose a key that's on show, so those are dealt with here.
   */
  async function run(button, action) {
    await app.run(button, async () => {
      say('');
      try {
        await action();
      } catch (err) {
        if (err.status !== 404 && err.status !== 409) throw err;
        await load().catch(() => {}); // changed on another device: show what's true now
        say(err.message, true);
      }
    });
    if (button.isConnected && document.activeElement === document.body) button.focus();
  }

  async function load() {
    devices = await listDevices();
    drawList();
  }

  async function firstLoad() {
    list.replaceChildren(h('p', { class: 'empty' }, 'Loading…'));
    try {
      await load();
      adding.hidden = false; // not before: a list that comes later wouldn't have a device added meanwhile
    } catch (err) {
      if (!el.isConnected) return;
      if (err.status === 401) return void app.handle(err);
      const again = h('button', { class: 'button quiet', type: 'button', onclick: firstLoad }, 'Try again');
      list.replaceChildren(h('p', { role: 'alert' }, err.message), again);
    }
  }

  function drawList() {
    list.replaceChildren(devices.length
      ? h('ul', { class: 'devices' }, devices.map(row))
      : h('p', { class: 'empty' }, 'Nothing is connected yet.'));
  }

  function row(device) {
    const item = h('li');

    function show() {
      const rename = h('button', { class: 'link', type: 'button', 'aria-label': `Rename ${device.name}`, onclick: edit }, 'Rename');
      const remove = h('button', { class: 'link', type: 'button', 'aria-label': `Remove ${device.name}`, onclick: ask }, 'Remove');
      item.replaceChildren(h('div', { class: 'device' },
        h('div', {}, h('p', { class: 'device-name' }, device.name),
          h('p', { class: 'device-note' }, KINDS[device.kind].short), h('p', { class: 'device-note' }, lastUsed(device.lastUsedAt))),
        h('div', { class: 'device-links' }, rename, remove)));
      return { rename, remove };
    }

    function edit() {
      const { field, input, check } = nameField(`rename-${device.id}`, 'Name', device.name);
      const button = h('button', { class: 'button' }, 'Save');
      item.replaceChildren(h('form', {
        class: 'device-form', novalidate: true, 'aria-label': `Rename ${device.name}`,
        onsubmit: (e) => {
          e.preventDefault();
          if (!check()) return;
          run(button, async () => {
            device = await renameDevice(device.id, input.value);
            devices = devices.map((d) => (d.id === device.id ? device : d));
            const { rename } = show();
            if (!el.isConnected) return;
            say(`Renamed to “${device.name}”.`);
            rename.focus();
          });
        },
      }, field, h('div', { class: 'actions' }, button,
        h('button', { class: 'link', type: 'button', onclick: () => show().rename.focus() }, 'Cancel'))));
      input.focus();
    }

    function ask() {
      const id = `remove-${device.id}`;
      const keep = h('button', { class: 'link', type: 'button', onclick: () => show().remove.focus() }, 'Keep it');
      const button = h('button', {
        class: 'button', type: 'button',
        onclick: () => run(button, async () => {
          await removeDevice(device.id);
          devices = devices.filter((d) => d.id !== device.id);
          item.remove();
          if (!devices.length) drawList();
          if (keyFor === device.id) showForm();
          say(`Removed “${device.name}”. It can’t control your timer anymore.`, true);
        }),
      }, 'Remove device');
      item.replaceChildren(h('div', { class: 'device-form', role: 'group', 'aria-labelledby': id },
        h('p', { id }, `Remove “${device.name}”? It stops working straight away.`),
        h('div', { class: 'actions' }, button, keep)));
      keep.focus();
    }

    show();
    return item;
  }

  function showForm() {
    keyFor = null;
    const title = h('h2', { id: 'add-title', tabindex: -1 }, 'Add a device');
    const { field, input, check } = nameField('device-name', 'Name', '', 'What it’s for, such as “Siri” or “Music stand”.');
    const kinds = kindField();
    const button = h('button', { class: 'button' }, 'Add device');
    adding.replaceChildren(title, h('form', {
      class: 'device-form', novalidate: true, 'aria-labelledby': title.id,
      onsubmit: (e) => {
        e.preventDefault();
        if (!check()) return;
        run(button, async () => {
          const { key, secret } = await addDevice(input.value, kinds.value());
          if (!el.isConnected) return; // they've left, so nobody would see the key
          devices.push(key);
          showKey(key, secret);
          // Only adds its row, because another may be being renamed.
          if (devices.length === 1) drawList();
          else list.querySelector('.devices').append(row(key));
          adding.scrollIntoView({ block: 'nearest' }); // with its buttons, above the bar on phones
        });
      },
    }, field, kinds.field, h('div', { class: 'actions' }, button)));
    return title;
  }

  function showKey({ id, name }, secret) {
    keyFor = id;
    const title = h('h2', { id: 'add-title', tabindex: -1 }, `Key for “${name}”`);
    const key = h('code', { class: 'device-key' }, secret);
    const copied = h('p', { role: 'status' });
    const copy = h('button', {
      class: 'button', type: 'button',
      // Safari only copies straight from a press, so nothing may be awaited before this.
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(secret);
          copied.textContent = 'Copied.';
        } catch {
          getSelection().selectAllChildren(key);
          copied.textContent = 'This browser didn’t allow copying. The key is selected, so you can copy it yourself.';
        }
      },
    }, 'Copy');
    adding.replaceChildren(title,
      h('p', {}, 'Copy this key and paste it into the device.'),
      key,
      h('p', {}, h('strong', {}, 'It can’t be shown again.'), ' If you lose it, remove the device and add it again.'),
      h('div', { class: 'actions' }, copy, h('button', { class: 'link', type: 'button', onclick: () => showForm().focus() }, 'Done')),
      copied);
    title.focus();
  }

  const el = h('div', { class: 'page' },
    h('h1', {}, 'Devices'),
    h('p', { class: 'intro' }, 'Connect a shortcut or a small device, and it can control your timer: start, pause, resume and finish, and ask how it’s going. No device can read your notes or your past sessions.'),
    status,
    list,
    adding);

  // The browser may keep the whole page for its Back button, with the key in it.
  const hideKey = () => { if (keyFor !== null) showForm(); };
  window.addEventListener('pagehide', hideKey);
  showForm();
  adding.hidden = true;
  firstLoad();
  return { el, leave: () => window.removeEventListener('pagehide', hideKey) };
}

/** What a new device can use. It can't be changed afterwards. */
function kindField() {
  const field = h('fieldset', { class: 'device-kinds' },
    h('legend', {}, 'What it can use'),
    Object.entries(KINDS).map(([kind, { name, note }]) => h('label', {},
      h('input', {
        type: 'radio', name: 'device-kind', value: kind, checked: kind === 'timer',
        'aria-labelledby': `kind-${kind}`, 'aria-describedby': `kind-${kind}-note`,
      }),
      h('span', {}, h('span', { id: `kind-${kind}` }, name), h('span', { class: 'hint', id: `kind-${kind}-note` }, note)))));
  return { field, value: () => field.querySelector(':checked').value };
}

/** A field for a device's name. `check` says what's wrong and goes to the field, or returns true. */
function nameField(id, label, value, hint) {
  const error = h('p', { class: 'field-error', id: `${id}-error`, 'aria-live': 'polite' });
  const note = hint && h('p', { class: 'hint', id: `${id}-hint` }, hint);
  const input = h('input', { id, maxlength: 60, autocomplete: 'off', value, oninput: () => { if (error.textContent) mark(); } });

  function mark() {
    const missing = !tidyName(input.value);
    error.textContent = missing ? 'Give the device a name.' : '';
    input.setAttribute('aria-invalid', String(missing));
    const described = [missing && error.id, note?.id].filter(Boolean).join(' ');
    if (described) input.setAttribute('aria-describedby', described);
    else input.removeAttribute('aria-describedby');
    return !missing;
  }

  function check() {
    if (mark()) return true;
    input.focus();
    return false;
  }

  if (note) input.setAttribute('aria-describedby', note.id);
  return { field: h('div', { class: 'field' }, h('label', { for: id }, label), input, note, error), input, check };
}
