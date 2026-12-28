#!/usr/bin/env bash
# Build command for Cloudflare Pages (native Git integration). A failure here fails the Pages
# deployment, so data errors and SEO regressions never reach production.
set -euo pipefail
export JEKYLL_ENV=production
bundle install
ruby scripts/validate-local-cdn.rb
ruby scripts/validate-providers.rb
bundle exec jekyll build
node scripts/check-site.mjs
node scripts/check-headers.mjs
