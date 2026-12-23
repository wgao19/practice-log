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
| **Developer** (own session) | Investigates an issue, posts a plan, builds it, opens one PR; merges PRs that pass the auto-merge rules | Merges anything else; pushes to `main`; adds `owner-approved` |
| **Reviewer** (separate session) | Reviews PRs labelled `awaiting-review`; exercises the change; approves or requests changes | Writes the fix; merges; adds `owner-approved` |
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

## The queue

An issue is **workable** when every issue it is blocked by is closed.

At the start of every session, before picking a task, the Developer merges any
PRs that pass the auto-merge rules. That doesn't count as the session's task.
Then it takes, in this order:

1. its own open PR (one that closes an issue) labelled `changes-requested`
2. an issue labelled `owner-approved` + `tech-design-review` (build it)
3. the lowest-numbered workable sub-issue of an open `project` issue with no
   `in-dev`, no `tech-design-review`, no open PR and no `low-priority`
4. only when step 3 finds nothing: the same, among `low-priority` issues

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
| `in-dev` | issue | Developer is building it |
| `tech-design-review` | issue | Waiting on the owner (plan or question) |
| `owner-approved` | issue | Owner approved the plan; the Developer may build |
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

## Work the owner does directly

The owner may design or build something in their own session, without an issue.
Its PR says so in the description and gets `awaiting-review` like any other, so
the Reviewer checks it. If the review finds problems, they're fixed in the owner's
session, not by the Developer. The owner merges it, and can do so without
waiting for the review.

## Who merges

**The owner merges** PRs for `gated` issues, any PR that changes `docs/team/`,
and any PR that doesn't close a sub-issue of a `project` issue.

**The Developer merges** any other PR, but only when **all** of these hold,
checked fresh at merge time:

1. It closes (`Closes #N`) an open sub-issue of a `project` issue that isn't
   `gated`.
2. It doesn't change any file under `docs/team/`.
3. It's labelled `approved` and not `changes-requested`.
4. The latest `[Reviewer]` review names the PR's **current head commit**. If
   anything was pushed after the approval, it needs re-review.
5. That review says `Owner check before merge: not required`.
6. Every check on the head commit is green, the `Test` workflow included, and
   GitHub reports no merge conflict.
7. No comment from the owner after the approval asks to hold or wait.

To merge: **Rebase and merge**. Read back that the PR is merged and its issue
closed, then comment `[Developer] Merged (auto-merge, all rules in flow.md
met).`, repeating any `Owner check after merge` line for the owner. If any
rule fails, don't merge and don't change labels.

**Conflicts with `main`:** rebase the PR branch onto `origin/main` rather than
merging `main` into it, because Rebase and merge can't replay a merge commit.
Keep both sides' intent, re-run the tests, push with `--force-with-lease`
(allowed for your own PR branch only), and set `awaiting-review` again.

## Hard rules for every role

1. Merge only as "Who merges" allows. Never add or remove `owner-approved`.
2. Never commit to, push to or rewrite `main`.
3. Never commit secrets, email addresses or anyone's practice data.
4. One task per session, then stop. Report honestly what was and wasn't
   verified.
5. Follow `AGENTS.md` for repo facts.
