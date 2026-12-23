# Operator notes

For the **operator**: the interactive session that talks with the owner, files
issues and records decisions. Read this first, then `flow.md`, then the open
issues. Keep it current whenever a decision or the setup changes. No secrets
or email addresses.

## Status

- The first version (timer, journal, stats, accounts) is built.
- The code for hosting is built (#2). The owner's setup steps are in
  [`docs/hosting.md`](../hosting.md).
- Not set up yet: a project issue, and scheduled Developer and
  Reviewer routines. Until the routines exist, run the roles by hand, in
  separate sessions.

## Handling requests

- **Small fixes and polish:** a `low-priority` sub-issue.
- **Anything bigger:** an ordinary sub-issue, or a new `project` issue broken
  into sub-issues (`flow.md` → Breaking work down).
- **Expensive to get wrong:** also add `gated`.
- **Operator PRs** are for `docs/team/`, or an immediate fix the owner asks for.

## Decisions

- **Sign-in:** Google (ID-token flow, client ID only, no client secret) or a
  password. Everyone picks a unique handle. Google email addresses aren't
  stored.

- **Hosting:** Vercel Hobby and Neon Free, both in Singapore (#2). Supabase
  was considered, for Google sign-in on previews, and turned down: free
  projects pause after about a week without use and have no backups.
- **Passwords** stay on the live site beside Google. Resetting one means
  running a script with the database address.
- **Previews** use a separate test database, reset on every preview deploy, and
  a sample account with a password. They share it, so the newest deploy wins.

## Setting up the routines

- One scheduled task per role, each starting a fresh session. The prompt only
  needs to say which role it is and to follow `docs/team/<role>.md` from
  `origin/main`.
- A scheduled task made from a session starts with **no repository**. Attach
  this one in the claude.ai Routines page, or it can't clone or comment.
- Run the Reviewer about half an hour after the Developer.

## Lessons from szuk-and-wei

- **Labels can silently fail to change**, which leaves work invisible to the
  next role. Everyone reads labels back; check them after each run too.
- **Never reuse a merged branch.** Rebase and merge gives commits new SHAs, so
  the old branch can't be rebased.
- **On Vercel, never name an npm script `vercel-build`.** It can run a second
  time alongside `buildCommand`.
- **Google sign-in doesn't work on Vercel previews**, only on addresses listed
  in the Google client. Signed-in checks happen after deploy.
- **Sandboxes can't reach Vercel**, so the owner checks the live site.
