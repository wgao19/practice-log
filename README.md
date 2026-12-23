# Practice Log

Time your music practice, keep notes on it, and see how it adds up.

- **Practice**: start, pause and finish a session. The timer lives on the server, so closing the tab or switching devices doesn't lose it. Notes save as you type.
- **Finish**: forgot to pause? Enter the break time afterwards and it comes off the total.
- **Journal**: every session by date, with search. Break time and notes stay editable.
- **Stats**: this week, streaks, daily / weekly / monthly charts and a map of the year.

Accounts are a unique handle and a password. There is no email.

## Run it

Needs Node 22.13 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. Run the tests with `npm test`.

## Settings

Set these as environment variables. All are optional.

| Name | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `DATABASE_PATH` | `data/practice.db` | Where the SQLite file lives |
| `INVITE_CODE` | none | If set, people need this code to register |
| `TRUST_PROXY` | off | Set to `1` behind an HTTPS proxy (most hosts), so login cookies are marked secure and rate limits see real addresses |

## Host it

Run it as a single process with a disk that survives restarts. With Docker:

```bash
docker build -t practice-log .
docker run -p 3000:3000 -v practice-data:/data -e INVITE_CODE=choose-one practice-log
```

Use HTTPS, set `INVITE_CODE` if the address is public, and back up the database.

If someone forgets their password, run this on the server and give them the new one:

```bash
npm run reset-password -- their_handle
```

## How it's put together

- `server/`: Express API and SQLite through Node's built-in `node:sqlite`. Schema changes are appended to `MIGRATIONS` in `server/db.js`.
- `public/`: plain JavaScript modules, no build step. `public/js/stats.js` holds all the time arithmetic.

A session belongs to the date on which it started, in the player's own time zone at that moment.
