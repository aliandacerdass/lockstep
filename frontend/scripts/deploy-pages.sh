#!/usr/bin/env bash
# Builds a static export of the frontend (without the relayer API routes) and publishes it
# to the repository's gh-pages branch. The relayer routes need a server host such as Vercel.
set -euo pipefail
REPO_URL=${REPO_URL:-https://github.com/sayweer/defi-hackathon-template.git}
BASE_PATH=${BASE_PATH:-/defi-hackathon-template}
SRC=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d)
rsync -a --exclude node_modules --exclude .next --exclude out "$SRC/" "$TMP/"
cd "$TMP"
rm -rf src/app/api src/lib/server
cat > next.config.ts <<CFG
import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "export",
  basePath: "$BASE_PATH",
  images: { unoptimized: true },
  trailingSlash: true,
};
export default nextConfig;
CFG
npm ci --no-audit --no-fund
npx next build
cd out && touch .nojekyll
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C "$SRC" config user.name)" -c user.email="$(git -C "$SRC" config user.email)" commit -q -m "deploy: static build of the LOCKSTEP frontend"
git push -q -f "$REPO_URL" gh-pages
echo "Published to gh-pages (base path $BASE_PATH)."
