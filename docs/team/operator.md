# Operator notes

For the **operator**: the interactive session that talks with the owner, files
issues and records decisions. Read this first, then `flow.md`, then the open
issues. Keep it current whenever a decision or the setup changes. No secrets
or email addresses.

## Status

- The first version (timer, journal, stats, accounts) is built.
- The app is live at https://practice-log-sable.vercel.app. Setup and limits are
  in [`docs/hosting.md`](../hosting.md).
- The project issue is #5. New work goes there as sub-issues; until there is
  one, the Developer has nothing to do.

## Handling requests

- **Small fixes and polish:** a `low-priority` sub-issue.
- **Anything bigger:** an ordinary sub-issue, or a new `project` issue broken
  into sub-issues (`flow.md` → Breaking work down).
- **Expensive to get wrong:** also add `gated`.
- **Issues from a designer** need a parent before the team sees them (`flow.md` →
  Design issues). Look for open issues without one. Check that the owner agrees and
  that nothing is missing, then add them to a project.
- **Operator PRs** are for `docs/team/`, or an immediate fix the owner asks for.

## Decisions

- **Sign-in:** Google (ID-token flow, client ID only, no client secret) or a
  password. Everyone picks a unique handle. Google email addresses aren't
  stored.
- **No invite code:** the owner found it over-complicated, so anyone with the
  address can register. `INVITE_CODE` still works if that changes.
- **Hosting:** Vercel Hobby and Neon Free, both in Singapore (#2). Supabase
  was considered, for Google sign-in on previews, and turned down: free
  projects pause after about a week without use and have no backups.
- **Passwords** stay on the live site beside Google. Resetting one means
  running a script with the database address.
- **Previews** use a separate test database, reset on every preview deploy, and
  a sample account with a password. They share it, so the newest deploy wins.
- **Design:** the Pencil design (#7), made directly with the owner. Its rules are
  in [`docs/design.md`](../design.md). The music staff on the timer stays.
- **Design PRs** come straight to the repo without an issue. The team gets them
  ready, reviews them and merges them (`flow.md` → Design PRs).
- **Findings from design reviews** are logged by the designer as issues, and join the
  queue as sub-issues of a project (`flow.md` → Design issues).

## Routines

| Routine | Trigger | Runs at (Singapore) |
|---|---|---|
| Practice Log Developer | `trig_017kMuKKEvKVbTukhn2VrME8` | 10:09, 14:09, 18:09, 21:09 |
| Practice Log Reviewer | `trig_01GgLC5zjo2RNJjkbZcSCu6v` | 10:53, 14:53, 18:53, 21:53 |

- Each run is a fresh session. Its prompt only points to the role files here and
  repeats the rules that matter most, so change the files, not the prompt.
- Each routine needs this repository attached in its settings at
  claude.ai/code/routines, which only the owner can do. One made with
  `create_trigger` starts without it, and its runs can't attach it themselves:
  they can read the code but not issues or PRs.
- `fire_trigger` runs one straight away. Read the result on GitHub, or with
  `list_events`.
- Pause both with `update_trigger` when there will be no work for a while.

## Lessons from szuk-and-wei

- **Labels can silently fail to change**, which leaves work invisible to the
  next role. Everyone reads labels back; check them after each run too.
- **Never reuse a merged branch.** Rebase and merge gives commits new SHAs, so
  the old branch can't be rebased.
- **On Vercel, never name an npm script `vercel-build`.** It can run a second
  time alongside `buildCommand`.
- **Google sign-in doesn't work on Vercel previews**, only on addresses listed
  in the Google client. Signed-in checks happen after deploy.
- **Sandboxes can't reach most of Vercel.** The owner's Default environment
  allows the live address, but not previews or build logs.

## Lessons from this repo

- **A passing `vercel build` doesn't prove a route works.** The first home page
  fix looked right in its output and did nothing live. After a deploy that
  changes `vercel.json` or `app.js`, check the live address.
