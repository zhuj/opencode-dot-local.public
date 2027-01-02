#!/usr/bin/env bash
# Publish a single-commit squashed snapshot of origin/main to public:main.
#
# Intentional contract: this rewrites public history on purpose (one root
# commit containing the origin/main tree). It never creates or deletes a
# local branch. Run with --dry-run to preview the source tree without
# pushing (it still fetches origin/main, updating the remote-tracking ref).
# Any other argument is rejected before any effect.
set -euo pipefail

dry_run=0
for arg in "$@"; do
  case "$arg" in
    --dry-run)
      dry_run=1
      ;;
    -h | --help)
      echo "Usage: $0 [--dry-run]"
      echo "Publishes a squashed single-commit snapshot of origin/main to public:main."
      echo "--dry-run fetches origin/main, then prints the source commit/tree and pushes nothing."
      exit 0
      ;;
    *)
      echo "Unsupported argument: $arg" >&2
      echo "Usage: $0 [--dry-run]" >&2
      exit 2
      ;;
  esac
done

script_dir=$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
cd "$(git -C "$script_dir" rev-parse --show-toplevel)"

git remote get-url origin >/dev/null
git remote get-url public >/dev/null

# Start from the latest origin/main without changing the current checkout.
git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main
source_commit=$(git rev-parse --verify 'origin/main^{commit}')
source_tree=$(git rev-parse --verify "${source_commit}^{tree}")

if [[ "$dry_run" -eq 1 ]]; then
  printf 'Dry run: would publish squashed snapshot of origin/main %s (tree %s) to public:main\n' \
    "$source_commit" "$source_tree"
  exit 0
fi

# Create the replacement history as a dangling commit object; no local
# branch is created, so cleanup can never delete a branch this script
# did not create.
squashed_commit=$(git commit-tree "$source_tree" -m 'Initial public snapshot')

[[ $(git rev-list --count "$squashed_commit") -eq 1 ]]
[[ $(git rev-parse --verify "${squashed_commit}^{tree}") == "$source_tree" ]]
[[ -z $(git rev-list --parents -n 1 "$squashed_commit" | awk '{print $2}') ]]

public_tip=$(git ls-remote public refs/heads/main | awk 'NR == 1 { print $1 }')

if [[ -n "$public_tip" ]]; then
  git push --force-with-lease="refs/heads/main:${public_tip}" public \
    "${squashed_commit}:refs/heads/main"
else
  git push public "${squashed_commit}:refs/heads/main"
fi

remote_tip=$(git ls-remote public refs/heads/main | awk 'NR == 1 { print $1 }')
[[ "$remote_tip" == "$squashed_commit" ]]

printf 'Published squashed commit %s to public/main\n' "$squashed_commit"
