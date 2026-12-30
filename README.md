# Practice Log

Time your music practice, keep notes on it, and see how it adds up.

- **Practice**: start, pause and finish a session: practice, a lesson, a rehearsal or a performance. The timer lives on the server, so closing the tab or switching devices doesn't lose it. Notes save as you type. Started by mistake? The cross at the top cancels it. Didn't have it running? Add a past session by typing a line such as "lesson Monday 8-9pm". Or import a year of lessons, rehearsals and concerts from a calendar file (`.ics`), or a practice log from a spreadsheet saved as CSV. The file is read on your device and never uploaded.
- **Finish**: forgot to pause? Enter the break time afterwards and it comes off the total.
- **History**: every session, a month at a time, with a calendar to jump around in and a search through everything. Type, break time and notes stay editable. Play several instruments? Keep a journal for each, or several in one: a journal is a notebook, and History shows one or all of them.
- **Stats**: this week, streaks, daily / weekly / monthly charts, time by session type and a map of the past year or any earlier one. For everything, or one journal or instrument.
- **Devices**: let a shortcut or a small device control the timer, with a key of its own. You choose whether it can also see your totals and the names of your journals. It can never read notes or past sessions. What it sends is in [docs/timer.md](docs/timer.md).

People log in with Google or with a password, and everyone picks a unique handle. No email address is stored.

## Run it

Needs Node 22.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. Your data is kept in `data/`. There is nothing else to install: the database runs inside the app.

To start with five months of made-up practice instead, run `npm run dev:sample` and log in as `sample` with the password `practice-log`. Changes are forgotten when you stop it.

Run the tests with `npm test`.

## Settings

Set these in Vercel, or in a `.env` file on your computer (see `.env.example`).

| Name | What it does |
|---|---|
| `DATABASE_URL` | The Postgres database. Needed on Vercel; not used by `npm run dev` |
| `INVITE_CODE` | If set, people need this code to register |
| `GOOGLE_CLIENT_ID` | If set, turns on “Continue with Google” |

## Host it

The live site runs free on Vercel, with its database on Neon. Setup is in [docs/hosting.md](docs/hosting.md).

## How it's put together

- `server/`: Express API on Postgres.
- `public/`: plain JavaScript modules, no build step. `public/js/stats.js` holds all the time arithmetic.
- `AGENTS.md` has the full map and the rules; `docs/team/` describes how work is planned and reviewed.

A session belongs to the date on which it started, in the player's own time zone at that moment.
