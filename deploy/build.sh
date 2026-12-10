#!/usr/bin/env bash
# Builds every project into one static site in ./site for GitHub Pages.
# Each project ends up in its own folder: site/<name>/index.html.
# Vite apps are built with a relative base so they work under any subpath.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
OUT="$ROOT/site"
rm -rf "$OUT"
mkdir -p "$OUT"

VITE_APPS=(alwayzz aurai cinematic equilibrium mainframe mainframe-inspo wanderful)
STATIC_PAGES=(evolve flowdesk grass-footer meadowbell myna offline planet-jumping sora-ya vantage vesper)

echo "== splash-squad (root)"
npm ci --no-audit --no-fund
npm run build -- --base ./ --outDir "$OUT/splash-squad" --emptyOutDir

for app in "${VITE_APPS[@]}"; do
  echo "== $app"
  (cd "$app" && npm ci --no-audit --no-fund && npm run build -- --base ./ --outDir "$OUT/$app" --emptyOutDir)
done

for page in "${STATIC_PAGES[@]}"; do
  echo "== $page"
  cp -r "$page" "$OUT/$page"
done

cp deploy/index.html "$OUT/index.html"
cp -r deploy/shots "$OUT/shots"   # project screenshots shown on the landing page
touch "$OUT/.nojekyll"
echo "lab.sahelyon.com" > "$OUT/CNAME"   # GitHub Pages custom domain
echo "Site built in $OUT"
