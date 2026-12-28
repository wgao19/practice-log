# Controlling the timer from a device

For whoever makes a shortcut or a small device that starts and stops the timer.
The code is `server/timer.js`.

## The key

Each device or shortcut has a key, which starts with `pl_`. People make one on the
Devices page, in the menu under their handle, by giving the device a name. The key is
shown once, to be copied, and never again. A person can have 10. The page uses
`POST /api/keys` with `{ "name": "Siri" }`, whose answer has the key in `secret`.

A key can start, hold, continue and finish that person's timer, and ask how it's going.
It can't read notes or past sessions, or change anything else. Removing it stops it at
once, and so does resetting the person's password. It never expires.

## The request

```
POST /api/timer
Authorization: Bearer pl_…
Content-Type: application/json

{ "action": "start", "day": "2026-12-28", "instrument": "Viola" }
```

| Field | |
|---|---|
| `action` | `start`, `hold`, `continue`, `finish` or `status` |
| `day` | The device's own date, as `YYYY-MM-DD`. Needed by `start` only |
| `type` | For `start`: `practice` (used if there's none), `lesson`, `rehearsal` or `performance` |
| `instrument` | For `start`: its name, in any capitals |

Never put the key in the address, because addresses are kept in logs.

An empty `type` or `instrument` counts as not sent. Without an instrument, the session
goes to the journal and instrument of the newest session, or to a journal made since. One
that was picked on the Practice page but never started isn't known here. An instrument
that's in several journals starts in the one used last if it's there, then in the one
where it was played most recently, then in the oldest.

## The answer

```
{ "ok": true, "state": "running", "say": "Started. Viola." }
```

- `say` is always there, errors included, and is meant to be read aloud.
- `state` is `idle`, `running` or `held`. It's missing when `ok` is false.
- Repeating an action changes nothing, and `say` says how things are. That is a 200 too.

| Status | Means |
|---|---|
| 200 | Done, or it was that way already |
| 400 | Something in the request is wrong: the action, the date, the type or the instrument |
| 401 | The key is missing, wrong or has been removed. Connect the device again |
| 429 | Too many wrong keys from this network. Keys that work aren't held up |
| 500, 503 | Something is wrong on the server |

Not yet tried on an iPhone: whether Shortcuts can read `say` from an answer that isn't a 200.
