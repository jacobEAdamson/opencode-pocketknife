#!/usr/bin/env bash
set -euo pipefail

npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
