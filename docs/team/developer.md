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

## When stuck

If a criterion is ambiguous or you need an owner decision mid-build, comment
`[Developer] Question for [[Owner]]: …` on the issue with the options and your
recommendation, add `tech-design-review`, remove `in-dev`, and stop. Don't
guess on product decisions.

## Never

Merge anything the auto-merge rules don't allow; push to `main`; add
`owner-approved`; commit secrets or personal data; work on more than one issue
per session.
