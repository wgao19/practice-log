# Practice Log

Time your music practice, keep notes on it, and see how it adds up.

- **Practice**: start, pause and finish a session. The timer lives on the server, so closing the tab or switching devices doesn't lose it. Notes save as you type.
- **Finish**: forgot to pause? Enter the break time afterwards and it comes off the total.
- **Journal**: every session by date, with search. Break time and notes stay editable.
- **Stats**: this week, streaks, daily / weekly / monthly charts and a map of the year.

People log in with Google or with a password, and everyone picks a unique handle. No email address is stored.

## Run it

Needs Node 22.13 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. Run the tests with `npm test`.

## Settings

Set these as environment variables, or in a `.env` file (see `.env.example`). All are optional.

| Name | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `DATABASE_PATH` | `data/practice.db` | Where the SQLite file lives |
| `INVITE_CODE` | none | If set, people need this code to register |
| `GOOGLE_CLIENT_ID` | none | Turns on “Sign in with Google” (below) |
| `TRUST_PROXY` | off | Set to `1` behind an HTTPS proxy (most hosts), so login cookies are marked secure and rate limits see real addresses |

### Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com), pick or create a project and open **Google Auth Platform**. Set the app name to “Practice Log” and the audience to External, keeping the default scopes. While the app is in Testing, only the test users you list can sign in; publish it to let anyone.
2. Under **Clients**, create a **Web application**. Add these **Authorized JavaScript origins**: your site's address, `http://localhost` and `http://localhost:3000`. Leave redirect URIs empty.
3. Set `GOOGLE_CLIENT_ID` to the client ID and restart. The client secret isn't used, so don't put it anywhere.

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
