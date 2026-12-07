#!/usr/bin/env bash
# Copy lib/btsow-cold.lib.js and lib/nas-xunlei-button.lib.js from
# Elijah-Neverdie/bts_web_tool into vendor/. Does not @require them.
#
# Usage:
#   scripts/vendor-bts-libs.sh                 # commit recorded in vendor/SOURCE
#   scripts/vendor-bts-libs.sh <ref>           # commit, branch, or tag
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
source_file="$root/vendor/SOURCE"
repo="https://github.com/Elijah-Neverdie/bts_web_tool"

if [[ ! -f "$source_file" ]]; then
  echo "missing $source_file" >&2
  exit 1
fi

default_ref="$(sed -n 's/^commit: //p' "$source_file" | head -n 1)"
ref="${1:-$default_ref}"
if [[ -z "$ref" ]]; then
  echo "usage: scripts/vendor-bts-libs.sh <bts_web_tool ref>" >&2
  exit 1
fi

if [[ "$ref" =~ ^[0-9a-fA-F]{40}$ ]]; then
  sha="$(printf '%s' "$ref" | tr 'A-F' 'a-f')"
else
  sha="$(git ls-remote "$repo.git" "refs/heads/$ref" "refs/tags/$ref" | awk 'NR==1 { print $1 }')"
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    echo "cannot resolve bts_web_tool ref: $ref" >&2
    exit 1
  fi
fi

base="https://raw.githubusercontent.com/Elijah-Neverdie/bts_web_tool/${sha}"
curl -fsSL "$base/lib/nas-xunlei-button.lib.js" -o "$root/vendor/nas-xunlei-button.lib.js"
curl -fsSL "$base/lib/btsow-cold.lib.js" -o "$root/vendor/btsow-cold.lib.js"

python3 - "$source_file" "$sha" "$ref" <<'PY'
import sys
path, sha, ref = sys.argv[1:]
lines = open(path, encoding="utf-8").read().splitlines()
out = []
seen_commit = False
seen_branch = False
for line in lines:
    if line.startswith("commit:"):
        out.append("commit: " + sha)
        seen_commit = True
        continue
    if line.startswith("branch:") and not ref == sha:
        out.append("branch: " + ref)
        seen_branch = True
        continue
    out.append(line)
if not seen_commit:
    out.append("commit: " + sha)
text = "\n".join(out).rstrip() + "\n"
open(path, "w", encoding="utf-8").write(text)
PY

echo "vendored nas-xunlei-button.lib.js and btsow-cold.lib.js at $sha"
