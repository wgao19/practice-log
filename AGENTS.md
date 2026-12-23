# AGENTS.md

## Project overview

Practice Log: a small web app for timing music practice, keeping a journal of
it and seeing stats. It is for a handful of people, each with a unique handle.

## Setup and verify

```
npm install
npm run dev     # http://localhost:3000, reads .env (names in .env.example)
npm test        # Node's built-in runner; no credentials or network needed
```

For anything visible, also run the app in a browser: at phone width (390×844)
and desktop, in light and dark.

## Repo map

- `server/app.js`: every route, and the security headers.
- `server/auth.js`: handles, passwords, login cookies, the failure limiter.
- `server/google-token.js`: checks Google ID tokens.
- `server/sessions.js`: practice sessions, pauses, break time and notes.
- `server/db.js`: SQLite and `MIGRATIONS`.
- `server/reset-password.js`: run by hand for forgotten passwords.
- `public/js/app.js`: routing, header, error messages. `store.js` holds the
  person's data and makes every request. `views/` has one file per screen.
- `public/js/stats.js`: all time and date arithmetic. Pure; tested in Node.
- `public/js/charts.js`, `staff.js`: the charts and the timer's music staff.
- `docs/team/`: how work is planned, built and reviewed.

## Hard rules

- Every route that touches practice data comes after the login check in
  `app.js` and is scoped by `user_id`. Someone else's session answers 404.
- `MIGRATIONS` is append-only: never edit an entry that has shipped.
- Put text on the page with `h()` from `dom.js`, never as HTML.
- Never commit `.env`, a secret, the database, or anyone's email address.
- Don't store email addresses from Google; its `sub` identifies the person.

## Conventions

- Plain JavaScript modules, no framework or build step. Few dependencies.
- Colours and fonts are CSS variables at the top of `public/styles.css`, with
  light and dark values.
- A session belongs to the local date on which it started.

## Development flow

Planning, building and reviewing are described in `docs/team/flow.md`.
