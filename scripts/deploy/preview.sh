#!/usr/bin/env bash
# The ONLY supported way to deploy from the CLI. Always a preview; refuses anything else.
# Requires VERCEL_TOKEN-style auth already configured (token is injected by the proxy or passed via --token by the caller; never store it).
set -euo pipefail
cd "$(dirname "$0")/../.."
for a in "$@"; do
  case "$a" in
    --prod|--production|--target|--target=*|--prebuilt) echo "refusing: preview.sh takes no target/production flags" >&2; exit 2;;
  esac
done
branch=$(git rev-parse --abbrev-ref HEAD)
[ "${PREVIEW_CONFIRM_PROJECT:-}" ] || { echo "refusing: set PREVIEW_CONFIRM_PROJECT=<vercel project name> to confirm the project you intend to deploy to (see docs/DEPLOY.md)" >&2; exit 2; }
if [ -f .vercel/project.json ]; then
  linked=$(sed -n 's/.*"projectName":"\([^"]*\)".*/\1/p' .vercel/project.json)
  [ "$linked" = "$PREVIEW_CONFIRM_PROJECT" ] || { echo "refusing: linked project is '$linked', not '$PREVIEW_CONFIRM_PROJECT'" >&2; exit 2; }
fi
npm run build >/dev/null
rm -f .env.local
exec vercel deploy --target preview --yes "$@"
