# Development flow

How work moves through this repo, adapted from szuk-and-wei. The operator
turns requests into issues, the Developer plans and builds them, the Reviewer
checks them, and the owner approves what matters. Role instructions:
[`operator.md`](operator.md), [`developer.md`](developer.md),
[`reviewer.md`](reviewer.md). The Developer and Reviewer read these files from
`origin/main` on each run, so changing the flow is a normal PR to this folder.

## Who does what

| Who | Does | Never |
|---|---|---|
| **Operator** (the session talking with the owner) | Turns requests into issues, records decisions, keeps the queue in order | Adds `owner-approved` |
| **Developer** (own session) | Investigates an issue, posts a plan, builds it, opens one PR; gets design PRs ready; merges PRs that pass the auto-merge rules | Merges anything else; pushes to `main`; adds `owner-approved` |
| **Reviewer** (separate session) | Reviews PRs labelled `awaiting-review`; exercises the change; approves or requests changes | Writes the fix; merges; adds `owner-approved` |
| **Designer** (the owner, or a design session) | Opens design PRs and design issues; decides how things look | Pushes to `main` |
| **Owner** | Answers questions; approves plans on gated issues; merges gated-issue and role-doc PRs | |

A role is addressed in comments as `[[Developer]]`, `[[Reviewer]]`,
`[[Owner]]` and signs as `[Developer]` / `[Reviewer]`. **Never `@`-mention a
role name**: those are real GitHub accounts.

## Breaking work down

A larger goal is one **project issue** (label `project`) with sub-issues, one
per PR. Each sub-issue is small enough to build and review in one session and
has these sections:

- **Goal**: what changes for the person using the app.
- **Scope**: what's in, and what's deliberately out.
- **Investigate first**: facts to check before planning.
- **Acceptance criteria**: a checklist someone else could verify.
- **Dependencies**: "Blocked by #N", or "None".

An issue with no parent isn't in the queue, so nobody builds it. That's the way
to keep one that isn't ready.

## The queue

An issue is **workable** when every issue it is blocked by is closed.

At the start of every session, before picking a task, the Developer merges any
PRs that pass the auto-merge rules. That doesn't count as the session's task.
Then it takes, in this order:

1. an open PR labelled `changes-requested` that closes an issue or is labelled
   `design`
2. an issue or design PR labelled `owner-approved` + `tech-design-review`
   (build it, or carry on with it)
3. the oldest design PR that is new (no label except `design`) or that the
   designer has pushed to since the Developer called it ready ("Design PRs")
4. the lowest-numbered workable sub-issue of an open `project` issue with no
   `in-dev`, no `tech-design-review`, no open PR and no `low-priority`
5. only when step 4 finds nothing: the same, among `low-priority` issues

## Gated issues: the owner approves the plan first

Issues labelled `gated` are those where a wrong choice is expensive: accounts
and sign-in, moving or deleting people's data, hosting, anything that costs
money. The operator adds the label when filing; the owner can add it any time.

| Step | Gated issue | Other issues |
|---|---|---|
| 1. Investigate | Developer works through "Investigate first", posts a `[Developer] Plan` comment | same |
| 2. Approval | Developer adds `tech-design-review`, stops. Owner replies and adds `owner-approved` | skip: carry on in the same session |
| 3. Build | Developer builds, opens PR, adds `awaiting-review` | same |
| 4. Review | Reviewer → `approved` or `changes-requested` | same |
| 5. Merge | **Owner** merges | **Developer** merges if the auto-merge rules pass, otherwise the owner |

`tech-design-review` means "waiting on the owner", for a plan approval or for
a question the Developer can't resolve.

## Labels

| Label | On | Meaning |
|---|---|---|
| `project` | issue | Parent issue; its sub-issues are the queue |
| `gated` | issue | The owner approves the plan and merges the PR |
| `low-priority` | issue | Taken only when nothing else is workable |
| `design` | PR only | Came from a designer, with no issue; see "Design PRs" |
| `in-dev` | issue, design PR | Developer is working on it |
| `tech-design-review` | issue, design PR | Waiting on the owner (plan or question) |
| `owner-approved` | issue, design PR | Owner approved the plan or answered; the Developer may carry on |
| `awaiting-review` | PR | Ready for the Reviewer |
| `approved` | PR | Reviewer approved; merged per "Who merges" |
| `changes-requested` | PR | Reviewer found problems; Developer fixes |

**Labels are the only signal between roles. Read every label change back.**
After adding or removing one, fetch the issue or PR again and confirm the full
set is what you intended: the new label present, the one it replaces gone. If
not, set it again and re-check. Only then mention it in a comment.

## Branches and PRs

- **One fresh branch from `origin/main` per issue**, one PR per issue, with a
  description starting `Closes #N`. Never reuse a merged branch. If the
  session's environment mandates a branch name, use it, but start it from
  `origin/main`.
- PRs are merged with **Rebase and merge**.

## Design PRs

Designers, including the owner in a design session, open PRs straight to this
repo with no issue. The Developer picks each one up, gets it ready, and it then
goes through review and merging like any other.

**Which PRs count.** An open PR is a design PR if it has the `design` label, or
if all of these hold:

- its branch is in this repo, not a fork
- it closes no issue and has none of the labels below
- it mainly changes how the app looks or reads

A draft isn't ready: leave it alone. PRs from forks are the owner's to deal
with, whatever their labels: don't run their code, push to them or merge them.

**Who does what**

| Step | Who |
|---|---|
| 1. Open the PR, as a draft until it's ready | Designer |
| 2. Pick it up: add `design` and `in-dev`, bring it up to date with `main`, fix bugs, update docs and tests (`developer.md` → D) | Developer |
| 3. Swap `in-dev` for `awaiting-review` | Developer |
| 4. Review it → `approved` or `changes-requested` | Reviewer |
| 5. Fix what the review found | Developer |
| 6. Merge | Developer if the auto-merge rules pass, otherwise the owner |

**The design is the designer's.** The Developer makes it work and the Reviewer
checks that it does. Neither changes how it looks because they'd prefer
something else. If making it work means changing the design, or it goes against
a rule in `docs/design.md` without saying so, the Developer asks the owner on the
PR, adds `tech-design-review` and stops. The owner answers there and adds
`owner-approved`.

If the designer pushes again after the PR was picked up, that's part of the PR:
keep it. If it was already `awaiting-review` or `approved`, the Developer takes
that label off, adds `in-dev` and gets the PR ready again, because the earlier
review no longer covers it. The owner can still merge a design PR at any
time without waiting for the team.

## Design issues

What a design review finds is logged as issues, for the Developer to build. A
design PR is for a change the designer makes themselves, or for mockups.

1. **One issue per change**, with the sections in "Breaking work down". Also say:
   - how to see the problem: the screen, its size and the steps
   - what it should become, with the exact words for any text, including what a
     screen reader says
   - which rule in `docs/design.md` it changes, if any
   - whether the design or the build was wrong
2. **Settle open questions with the owner first**, and write down what they decided.
   Something that needs mockups gets a design PR before the issue.
3. **Check for overlap.** If an open issue or PR changes the same files or words, add
   it under Dependencies.
4. **When it's ready, make it a sub-issue** of the open project it belongs to, or of #5.
   On GitHub, open that project issue and choose to add an existing issue as a
   sub-issue. In a session:

   ```
   gh api repos/wgao19/practice-log/issues/5/sub_issues \
     -F sub_issue_id=$(gh api repos/wgao19/practice-log/issues/N -q .id)
   ```

   This is what puts it in the queue, so the Developer may start at its next run.
5. **Labels:** none, or `low-priority` if it can wait. `design` is only for PRs. If it's
   about sign-in, or moves or deletes people's data, ask the operator to file it.

From there it's an ordinary issue: planned, built, reviewed and merged like the
rest. The Developer builds what it says, updates `docs/design.md` in the same PR,
and asks on the issue if something doesn't work as designed.

**Other work the owner does directly**, without an issue, says so in its
description and gets `awaiting-review`. If the review finds problems, they're
fixed in the owner's session. The owner merges it, with or without the review.

## Who merges

**The owner merges** PRs for `gated` issues, any PR that changes `docs/team/`,
and any PR that neither closes a sub-issue of a `project` issue nor is a design
PR.

**The Developer merges** any other PR, but only when **all** of these hold,
checked fresh at merge time:

1. One of these is true:
   - It closes (`Closes #N`) an open sub-issue of a `project` issue that isn't
     `gated`.
   - It's labelled `design`, its branch is in this repo, and it only changes
     `public/`, `test/`, `docs/`, `README.md`, `AGENTS.md` or
     `server/sample-data.js`. It must not change how people sign in, or what is
     sent to or stored by the server.
2. It doesn't change any file under `docs/team/`.
3. It's labelled `approved`, and not `changes-requested` or
   `tech-design-review`.
4. The latest `[Reviewer]` review names the PR's **current head commit**. If
   anything was pushed after the approval, it needs re-review.
5. That review says `Owner check before merge: not required`.
6. Every check on the head commit is green, the `Test` workflow included, and
   GitHub reports no merge conflict.
7. No comment from the owner after the approval asks to hold or wait.

To merge: **Rebase and merge**. Read back that the PR is merged and its issue,
if it has one, closed, then comment `[Developer] Merged (auto-merge, all rules in flow.md
met).`, repeating any `Owner check after merge` line for the owner. If any
rule fails, don't merge and don't change labels, except on a design PR that the
designer has pushed to ("Design PRs").

**Conflicts with `main`:** rebase the PR branch onto `origin/main` rather than
merging `main` into it, because Rebase and merge can't replay a merge commit.
Keep both sides' intent, re-run the tests, push with `--force-with-lease`
(allowed only for your own PR branches and design PRs you've picked up), and set `awaiting-review` again.

## Hard rules for every role

1. Merge only as "Who merges" allows. Never add or remove `owner-approved`.
2. Never commit to, push to or rewrite `main`.
3. Never commit secrets, email addresses or anyone's practice data.
4. One task per session, then stop. Report honestly what was and wasn't
   verified.
5. Follow `AGENTS.md` for repo facts.
