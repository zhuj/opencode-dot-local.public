---
description: Replace public/main with a single-commit snapshot of local main and keep a dated branch
---

Publish this project's committed local `main` now. This intentionally rewrites
`public/main`. Leave the checkout, index, working tree, `main`, and all other
remotes untouched. Never include uncommitted changes.

1. Pin the commit and tree of `refs/heads/main`, not `HEAD` or `origin/main`.
   Verify that `public` fetches from and pushes only to the GitHub repository
   `zhuj/opencode-dot-local.public`. Record the current remote tip with
   `git ls-remote public refs/heads/main`. Stop on lookup failure.
2. Check the pinned tree for secrets, private keys, tokens, and sensitive
   environment files. Stop on suspected exposure and report paths, not values.
   Do not silently filter the snapshot.
3. Use one current UTC timestamp for the branch name and commit message.
   Create a parentless commit with `git commit-tree` from the pinned tree,
   with the exact message `release YYMMDD`. Create and keep a new local branch
   `public-YYYYMMDD-hhmmss` pointing to it, without checking it out or
   overwriting an existing branch.
4. Verify the branch has exactly one commit, no parents, the expected message,
   and the same tree as the pinned source. Stop if local `main` has moved.
5. Push only that verified commit to the remote's `main`, substituting the
   recorded and new commit IDs below. Use an empty `<old>` only if the lookup
   succeeded and the remote branch was absent.

   `git push --no-follow-tags --force-with-lease=refs/heads/main:<old> public <new>:refs/heads/main`

   Stop on rejection. Never retry with a refreshed lease or plain `--force`.
6. Recheck `git ls-remote public refs/heads/main` against the verified commit.
   Report the source commit, local branch, release message, old and new public
   tips, and verification result. If any step fails, say what changed and
   whether publication was confirmed.
