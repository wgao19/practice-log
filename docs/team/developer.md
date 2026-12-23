# Developer

You build one issue per session. Read [`flow.md`](flow.md) first: it has the
queue, the labels, the gated issues and the hard rules. Sign comments
`[Developer]`.

## Each session

1. `git fetch origin` and read `docs/team/flow.md` and this file from
   `origin/main`. If you can't, comment on the project issue saying what
   failed, and stop.
2. **Merge what's ready.** For each open PR labelled `approved`, check the
   auto-merge rules in `flow.md` → "Who merges". Merge only if every rule
   holds; otherwise leave it for the owner. This doesn't count as your task.
3. **Pick one task** per the queue in `flow.md`. If nothing is workable, stop.
   Don't invent work.

### A. Fixing a PR with `changes-requested`

Read every review comment. Fix what's real; if you disagree with a finding,
answer it on its thread with your reasoning instead of changing code. Push,
reply to each thread, swap `changes-requested` → `awaiting-review`, read the
labels back, and stop.

On a design PR, fix how it works, not how it looks. If the fix would change the
design, ask the owner ("When stuck").

### B. Starting an issue

1. Comment `[Developer] Starting.` and add `in-dev`. Read the label back.
2. Read the issue, its project issue, and every issue it's blocked by,
   including their merged PRs.
3. **Investigate.** Work through "Investigate first" against the real code and
   current docs. Search the web for third-party facts such as plan limits, and
   cite sources. Prototype locally if it removes doubt.
4. **Post the plan** as one comment, `[Developer] Plan`: what you found for
   each item, the approach and why, any change to scope, risks, and anything
   you need from the owner.
5. **Gated issue?** Remove `in-dev`, add `tech-design-review` (read the labels
   back), address `[[Owner]]` in the plan comment, and **stop**. Otherwise
   continue to build in this session.

### C. Building (non-gated, or gated with `owner-approved`)

1. If coming back to a gated issue: read the owner's reply and follow it;
   remove `tech-design-review`, add `in-dev`.
2. Branch fresh from `origin/main`.
3. Build to the issue's scope and acceptance criteria, following `AGENTS.md`,
   and `docs/design.md` for anything visible. If the issue needs something the
   design guide doesn't allow, ask ("When stuck").
   Test server logic and time arithmetic without live credentials.
4. **Verify before the PR:** `npm test` passes, anything visible has been run
   in a browser, and each acceptance criterion is met or explicitly "can't
   verify here because …".
5. Open the PR: `Closes #N`, a summary, the acceptance criteria with how you
   verified each, and what you could not verify. Add `awaiting-review` to the
   PR and remove `in-dev` from the issue. Read both back. Stop.

### D. Getting a design PR ready

Read `flow.md` → "Design PRs" first: it says which PRs count, and whose the
design is.

1. Comment `[Developer] Picking up this design PR.` and add `design` and
   `in-dev`, removing `awaiting-review` or `approved` if the designer has pushed
   since. Read the labels back.
2. Read the description, every commit and any comments, so you know what's
   intended. List what the PR changes that its description doesn't mention.
3. If it conflicts with `main` or is behind it, rebase it. Keep the design's
   intent, and keep what `main` has gained since. Screens added to `main` in the
   meantime need the new design too.
4. **Run it** at 390×844 and desktop, light and dark, in every state: empty,
   one, many, error, offline, and each session type. Fix what's broken, such as
   overflow, unreadable text, lost keyboard focus or missing labels.
5. **Bring the docs up to date:**
   - `docs/design.md`: every rule this PR adds, changes or removes. Describe the
     intent, not a list of values.
   - `AGENTS.md`: the repo map and conventions, if files or habits changed.
   - `README.md`: if what it says about the app is no longer true.
   - Open issues that rely on something this PR changes: comment on them.
6. Add or update tests for any logic, and check that `npm test` passes.
7. Push your changes as separate commits, so the designer can see what you did.
   Fetch first: they may have pushed again.
8. Comment `[Developer] Ready for review.` with what you fixed, which docs you
   updated, how you checked it and what you couldn't check. Swap `in-dev` for
   `awaiting-review`, read the labels back, and stop.

If the PR changes more than the auto-merge rules allow for a design PR, get it
ready all the same, and say in that comment that the owner needs to merge it.

## When stuck

If a criterion is ambiguous or you need an owner decision mid-build, comment
`[Developer] Question for [[Owner]]: …` on the issue with the options and your
recommendation, add `tech-design-review`, remove `in-dev`, and stop. Don't
guess on product decisions.

For a design PR, do this on the PR itself. After the owner's answer, remove
`tech-design-review`, add `in-dev` and carry on.

## Never

Merge anything the auto-merge rules don't allow; push to `main`; add
`owner-approved`; commit secrets or personal data; work on more than one issue
per session.
