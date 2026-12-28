#!/bin/sh
# Builds the app and publishes dist/ to the gh-pages branch, which GitHub Pages
# serves at https://shivamtiwari619.github.io/pitcher/. Each deploy is a new
# commit on top of the last one, so nothing is force-pushed.
set -eu

cd "$(dirname "$0")/.."
npm run build
touch dist/.nojekyll

source_commit=$(git rev-parse --short HEAD)
git fetch --quiet origin gh-pages 2>/dev/null || true
parent=$(git rev-parse -q --verify refs/remotes/origin/gh-pages || true)

# Stage dist/ in a throwaway index, so the working tree and the real index stay as they are.
index=$(mktemp)
rm -f "$index"
trap 'rm -f "$index"' EXIT
GIT_INDEX_FILE="$index" git --work-tree=dist add -A .
tree=$(GIT_INDEX_FILE="$index" git write-tree)

if [ -n "$parent" ] && [ "$(git rev-parse "$parent^{tree}")" = "$tree" ]; then
  echo "Nothing changed since the last deploy."
  exit 0
fi

if [ -n "$parent" ]; then
  commit=$(git commit-tree "$tree" -p "$parent" -m "Deploy $source_commit")
else
  commit=$(git commit-tree "$tree" -m "Deploy $source_commit")
fi
git push --quiet origin "$commit:refs/heads/gh-pages"
echo "Published $source_commit to gh-pages."
