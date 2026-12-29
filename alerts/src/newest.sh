# Keeps only the watchlist that was uploaded last, under the name watchlist.json.
set -euo pipefail
newest=$(git ls-files -z -- 'watchlist*.json' | while IFS= read -r -d '' f; do
  printf '%s\t%s\n' "$(git log -1 --format=%ct -- "$f")" "$f"
done | sort -n | tail -n 1 | cut -f 2-)
[ "$newest" = watchlist.json ] || mv -f -- "$newest" watchlist.json
git ls-files -z -- 'watchlist*.json' | while IFS= read -r -d '' f; do
  [ "$f" = watchlist.json ] || rm -f -- "$f"
done
