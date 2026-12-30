# Controlling the timer from a device

For whoever makes a shortcut or a small device that starts and stops the timer.
The code is `server/timer.js`.

## The key

Each device or shortcut has a key, which starts with `pl_`. People make one on the
Devices page, in the menu under their handle, by giving the device a name. The key is
shown once, to be copied, and never again. A person can have 10. The page uses
`POST /api/keys` with `{ "name": "Siri", "kind": "timer" }`, whose answer has the key in `secret`.

There are two kinds, chosen when the device is added:

| `kind` | On the Devices page | |
|---|---|---|
| `timer` | Only the timer | Can start, hold, continue and finish that person's timer, move the running session's last pause or resume earlier, and ask how it's going. Used if there's no `kind`, and what every key made before there were kinds is |
| `totals` | The timer, your totals and your journals | Can also read today's and this week's totals and the journals, and start in a journal it names |

Neither can read notes or past sessions, or change anything else. A key's kind can't be
changed: remove the device and add it again. Removing a key stops it at once, and so does
resetting the person's password. It never expires.

Someone who steals a `totals` key can see the time played on each day of this week, and the names
of the journals and instruments. If they keep using it, they can collect the totals week by week
until it's removed. With either kind they can control the timer and see the running session.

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
| `day` | The device's own date, as `YYYY-MM-DD`. Needed by `start`, and by every action for the totals |
| `type` | For `start`: `practice` (used if there's none), `lesson`, `rehearsal` or `performance` |
| `instrument` | For `start`: its name, in any capitals |
| `journalId` | For `start`, with a `totals` key only: the `id` of one of the `journals` in an answer |
| `from`, `to` | For `move`: two times, described in "Moving a pause or resume earlier" |

Never put the key in the address, because addresses are kept in logs.

An empty `type`, `instrument` or `journalId` counts as not sent. Without an instrument, the session
goes to the journal and instrument of the newest session, or to a journal made since. One
that was picked on the Practice page but never started isn't known here. An instrument
that's in several journals starts in the one used last if it's there, then in the one
where it was played most recently, then in the oldest.

With a `journalId`, the session goes to that journal, and `instrument` has to be one of its
instruments. Without an instrument, it's the one played last there, or else its first. When a
session is running already, `start` changes nothing, so neither is looked at.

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
- With a `totals` key, every 200 also has `totals`, `journals` and `next`: see below.
- Repeating an action changes nothing, and `say` says how things are. That is a 200 too.

### The statuses

| Status | Means |
|---|---|
| 200 | Done, or it was that way already |
| 400 | Something in the request is wrong: the action, the date, the type, the instrument, or the times of a `move` |
| 401 | The key is missing, wrong or has been removed. Connect the device again |
| 403 | A `timer` key sent a `journalId`. Nothing was started |
| 404 | `journalId` isn't one of this person's journals. It may have been deleted, so ask for `status` to get them again. Also for any other address under `/api/timer` |
| 429 | Too many wrong keys from this network. Keys that work aren't held up |
| 500, 503 | Something is wrong on the server |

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

There are never notes or other sessions here.

### The totals and the journals

Only for a `totals` key. A `timer` key never gets these, whatever it sends.

```
{
  …
  "totals": {
    "today": 3120000,
    "week": [
      { "day": "2026-12-28", "practiceMs": 2700000 },
      { "day": "2026-12-29", "practiceMs": 0 },
      { "day": "2026-12-30", "practiceMs": 3120000 },
      …
    ]
  },
  "journals": [
    { "id": 12, "name": "Orchestra", "instruments": ["Violin", "Viola"] },
    { "id": 15, "name": "Choir", "instruments": [] }
  ],
  "next": { "journalId": 12, "instrument": "Viola" }
}
```

- `totals` are the same as in Stats, in milliseconds: all journals and types together, on the
  date each session started. **The running session isn't in them** until it's finished. The answer
  to `finish` has it already.
- `today` is the date sent as `day`, and `week` is the seven days from the Monday before it, or
  from `day` itself if that's a Monday.
- `totals` is `null` if `day` is missing or wrong. That never stops a `hold`, `continue`, `finish` or `move`.
- `journals` are oldest first, and there's always at least one. Two can have the same name, so use the `id`.
- `next` is where a `start` without a journal or an instrument would go. `instrument` is `null` if
  that journal has none.

Not yet tried on an iPhone: whether Shortcuts can read `say` from an answer that isn't a 200.
