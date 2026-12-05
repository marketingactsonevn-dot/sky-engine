#!/bin/bash
# Triển khai thư mục `site/` lên nhánh `gh-pages` của GitHub Pages (chỉ cần quyền `repo`, không cần `workflow`).
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO"
SHA="$(git subtree split --prefix site HEAD)"
git push -f origin "$SHA:refs/heads/gh-pages"
echo "✓ Đã triển khai site/ ($SHA) lên nhánh gh-pages → https://marketingactsonevn-dot.github.io/sky-engine/"
