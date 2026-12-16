# <Project> brief

Goal: <what users should see and when>. Counterexample: <input that exposes a plausible failure>.
Sources: <paths, revision, reproduction>. Deadline: <local time, zone and UTC, or no hard deadline>.

## Ownership (one entry per name in roster.json)

- `<member>`: Edit only `<workspace and paths>`. Start with `<independent deliverable>`. Once `<provider and version>` is ready, integrate `<dependency>`. Give `<consumer>` a reachable `<path or commit and runnable example>`. Check: `<command>` should produce `<observable result>`.
- `coordinator`: Own `<shared changes and integration order>`. Verify the combined result with `<command and expected outcome>`. Fallback model: `<actual route>`.

## Work and handoffs

Your name is `$HERD_MEMBER`. Do your part without launching agents or undoing others' work. If committing, use `git commit --only -- <your paths>`. Send cross-project corrections only to `~/.agents/corrections/inbox/`. No extra ports or sudo.

1. On `[board] #N`, read the full post and any updates with `"$HERD_BIN/herd-read" "$HERD_PROJECT"`. Post with `"$HERD_BIN/herd-post" "$HERD_PROJECT" "$HERD_MEMBER" 'text'`. Cite earlier posts by `#N`.
2. Run scripts, builds and tests from your workspace with `"$HERD_BIN/herd-run" -- <command and arguments>` in the shared foreground Terminal. Report an unavailable terminal or uncertain result. Never resend blindly, switch to a hidden job or type into another pane. Keep secrets out of commands and posts.
3. Ask the person who can unblock you: `@provider [blocked] #N what works, what's missing, what would unblock me`. Continue independent work. Ask `@coordinator` about scope, quota or unowned blockers. A 503 capacity error is temporary, not a quota limit.
4. As soon as the minimal example works, post `@consumer [ready] #N revision, path, runnable example`. List each recipient before the tag rather than broadcasting. On `[rework]`, fix and recheck just the rejected item.
5. Write changes, actual commands, exit codes, evidence and gaps to `$HERD_PROJECT/${HERD_MEMBER}_REPORT.md`. Post `@coordinator [done] #N result and report path`. The coordinator reruns the checks on the combined work.
