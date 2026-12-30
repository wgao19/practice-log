# AGENTS.md

## Project overview

Practice Log: a small web app for timing music practice, keeping a journal of
it and seeing stats. It is for a handful of people, each with a unique handle.

## Setup and verify

```
npm install
npm run dev          # http://localhost:3000, data kept in data/
npm run dev:sample   # the same with a sample account, in memory
npm test             # Node's built-in runner; no credentials or network needed
```

For anything visible, also run the app in a browser: at phone width (390×844)
and desktop, in light and dark.

## Repo map

- `app.js`: Vercel's way in. `server/index.js` is the local one.
- `vercel.json`: build command, region and security headers. The local server
  reads its headers from here too (`server/site.js`).
- `server/app.js`: every API route.
- `server/auth.js`: handles, passwords, login cookies, the attempt limiter.
- `server/google-token.js`: checks Google ID tokens.
- `server/sessions.js`: practice sessions, types, pauses, break time
  and notes.
- `server/books.js`: journals ("books" in code) and their instruments, and which book a
  session goes in.
- `server/keys.js`: the keys that let a person's own devices control their timer, and the two
  kinds of key.
- `server/timer.js`: `POST /api/timer`, the one route that takes a key, and the sentences, times
  and totals it answers with. `docs/timer.md` describes it for whoever connects a device.
- `server/db.js`: the connection to Postgres (Neon). `server/local-db.js` is the
  same thing in-process (PGlite), for local use and tests only: the live app
  must not import it.
- `server/migrations.js`: `MIGRATIONS`, the schema.
- `server/deploy.js`: Vercel's build command. Migrates the live database, or
  resets the test one (`test-database.js`, `sample-data.js`).
- `server/reset-password.js`: run by hand for forgotten passwords.
- `public/js/app.js`: routing, header, error messages. `store.js` holds the
  person's data and makes every request. `views/` has one file per screen.
- `public/js/stats.js`: all time and date arithmetic. Pure; tested in Node.
- `public/js/line.js`: reads a past session typed as one line, and has the words
  for each type. Pure; tested in Node.
- `public/js/calendar.js`: reads past events from a calendar file (`.ics`) and
  suggests their types. Pure; tested in Node. The file must never leave the
  browser: only the sessions someone chooses are sent.
- `public/js/csv.js`: reads past sessions from a spreadsheet saved as CSV, and makes the
  template. Pure; tested in Node. This file must never leave the browser either.
- `public/js/types.js`: the session types, their wording and the picker.
- `public/js/instruments.js`: the instruments the journal form offers, and matching what's
  typed to them. Pure; tested in Node.
- `public/js/recording.js`: which journal and instrument a session goes to, and the rows
  and words for choosing. Pure; tested in Node. `server/timer.js` uses it too, with
  `instruments.js` and `stats.js`, so all three must keep working without a browser.
- `public/js/choice-list.js`, `journal-choice.js`: a button that opens a list to choose
  from, for any screen, and the choice of a journal and instrument made with it.
- `public/js/views/session-filters.js`, `session-text.js`: the search through sessions, and the
  words of a row with a tick box, for the screens that share them.
- `public/js/date-field.js`, `file-field.js`: the calendar for picking a date, and
  the field for choosing a file.
- `public/js/charts.js`, `staff.js`: the charts and pencils, and the timer's
  music staff.
- `public/icon.svg`: the app icon. `public/icons/` has PNG copies of it for phones'
  home screens, listed in `public/manifest.webmanifest` and `index.html`.
- `device/`: software for a small device by the music stand, in C++, with its own `README.md`. The web
  app must not import it. `.vercelignore` keeps it out of the Vercel build, and
  `.github/workflows/device.yml` builds it.
- `docs/design.md`: what the colours, pencil and type mean. Read it before
  changing anything visible.
- `docs/hosting.md`: accounts, settings and first deploy.
- `docs/team/`: how work is planned, built and reviewed.

## Hard rules

- Every route that touches practice data comes after the login check in
  `app.js` and is scoped by `user_id`. The one exception is `/api/timer` in
  `server/timer.js`, which has its own check: it takes a device key and never a login
  cookie, only controls that person's timer, and never returns notes or past sessions.
  Only a key of the kind `totals` also gets today's and the week's totals and the journals with
  their instruments, and can name the journal to start in. A `timer` key, which every key is unless
  the person chose otherwise when making it, gets none of that. A key's kind never changes.
  No other route may accept a key. Someone else's session or key answers 404.
- A device key is shown once, when it's made. Only its hash is stored, and it must never be
  in a URL, a log or an error message.
- `MIGRATIONS` is append-only: never edit an entry that has shipped. Each must
  also work with the previous version, which is still live while it runs.
- Never loosen the checks in `test-database.js` and `deploy.js` that keep
  previews and the live database apart.
- Put text on the page with `h()` from `dom.js`, never as HTML.
- Never commit `.env`, a secret, the database, or anyone's email address.
- Don't store email addresses from Google; its `sub` identifies the person.

## Conventions

- Plain JavaScript modules, no framework or build step. Few dependencies.
- Colours and fonts are CSS variables at the top of `public/styles.css`, with
  light and dark values. What each is for is in `docs/design.md`.
- A session belongs to the local date on which it started.

## Development flow

Planning, building and reviewing are described in `docs/team/flow.md`.

**Working on a design with the owner?** Open the PR straight to this repo, from
a branch in it, and add the `design` label. No issue is needed. Keep it a draft
until it's ready, because the team picks up any design PR that isn't. Say in the
description what changed and why, and anything that's deliberate but might look
like a mistake. The team then updates the docs, reviews it and merges it.

**Found something in a design review that the team should build?** File an issue and
make it a sub-issue of #5, or nobody will pick it up: `docs/team/flow.md`, "Design
issues".
