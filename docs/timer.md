# Controlling the timer from a device

For whoever makes a shortcut or a small device that starts and stops the timer.
The code is `server/timer.js`.

## The key

Each device or shortcut has a key, which starts with `pl_`. People make one on the
Devices page, in the menu under their handle, by giving the device a name. The key is
shown once, to be copied, and never again. A person can have 10. The page uses
`POST /api/keys` with `{ "name": "Siri" }`, whose answer has the key in `secret`.

A key can start, hold, continue and finish that person's timer, move the running session's last
pause or resume earlier, and ask how it's going.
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
| `action` | `start`, `hold`, `continue`, `finish`, `move` or `status` |
| `day` | The device's own date, as `YYYY-MM-DD`. Needed by `start` only |
| `type` | For `start`: `practice` (used if there's none), `lesson`, `rehearsal` or `performance` |
| `instrument` | For `start`: its name, in any capitals |
| `from`, `to` | For `move`: two times, described in "Moving a pause or resume earlier" |

Never put the key in the address, because addresses are kept in logs.

An empty `type` or `instrument` counts as not sent. Without an instrument, the session
goes to the journal and instrument of the newest session, or to a journal made since. One
that was picked on the Practice page but never started isn't known here. An instrument
that's in several journals starts in the one used last if it's there, then in the one
where it was played most recently, then in the oldest.

## Moving a pause or resume earlier

For someone who pressed late. `move` changes when the running session's last pause or resume
happened:

```
{ "action": "move", "from": 1798602120000, "to": 1798601820000 }
```

- `from` is the time it has now, which also says which one is meant. Take it from the last of the
  `pauses` in an answer: `startedAt` while on hold, and `endedAt` while running.
- `to` is the time it should have, which must be earlier. For "5 min ago", that's `from` less 300000.

While on hold, the break starts earlier, so less was played. While running, the last break ends
earlier, so more was played.

- **It stops at the change before it**: the last pause or resume, or the start. With 3 minutes
  left, asking for 5 moves it 3. A break can end up with no length, and then counts for nothing.
- **It moves only if `from` is still the time of the last pause or resume.** So the same request
  sent again, or by two devices, moves it once. If someone has paused or resumed since, nothing moves.
- To move it again, send a new `from`, out of the answer.
- Finished sessions, earlier breaks and the start of the session never move.
- The server has no limit on how long after the press this works. That's up to the device.

All of these are a 200 with the session as it is now, and `say` tells which it was. A missing time,
or a `to` that isn't earlier, is a 400 if a session is running.

## The answer

```
{
  "ok": true,
  "state": "held",
  "say": "On hold, after 42 minutes.",
  "now": 1798602120000,
  "session": {
    "type": "practice",
    "journal": "Orchestra",
    "instrument": "Viola",
    "startedAt": 1798599600000,
    "endedAt": null,
    "pauses": [{ "startedAt": 1798602120000, "endedAt": null }],
    "practiceMs": 2520000
  }
}
```

- `say` is always there, errors included, and is meant to be read aloud.
- `state` is `idle`, `running` or `held`. It's missing when `ok` is false.
- `now` and `session` are for a device with a screen. They're in every 200, and missing
  when `ok` is false. A shortcut can ignore them.
- Repeating an action changes nothing, and `say` says how things are. That is a 200 too.

### The times

All times are in milliseconds since 1970, UTC. They're too big for a 32-bit number.

- `now` is the server's time when it answered. Count from this and not from the device's
  own clock, which may be wrong: note how long ago the answer came, and add that to `now`.
- `session` is the session as it is after the action. It's `null` when nothing is running,
  except in the answer to the `finish` that ended a session, which describes that one.
  Finishing again gives `null`, so a device that missed the first answer has to go by what
  it last knew.

| Field of `session` | |
|---|---|
| `type` | `practice`, `lesson`, `rehearsal` or `performance` |
| `journal` | The name of the journal it's in. Rarely `null`, if the journals changed at that moment |
| `instrument` | Its name, or `null` if the session has none |
| `startedAt` | When it started |
| `endedAt` | When it was finished, or `null` while it's running or on hold |
| `pauses` | Each break, oldest first. The last has `endedAt` `null` while on hold |
| `practiceMs` | How long was played up to `now`, without the breaks. The number to show |

While `state` is `running`, `practiceMs` grows with the clock. While it's `held` it stands
still, and the break so far is `now` less the `startedAt` of the last pause.

There are never notes, totals or other sessions here.

| Status | Means |
|---|---|
| 200 | Done, or it was that way already |
| 400 | Something in the request is wrong: the action, the date, the type, the instrument, or the times of a `move` |
| 401 | The key is missing, wrong or has been removed. Connect the device again |
| 429 | Too many wrong keys from this network. Keys that work aren't held up |
| 500, 503 | Something is wrong on the server |

Not yet tried on an iPhone: whether Shortcuts can read `say` from an answer that isn't a 200.
