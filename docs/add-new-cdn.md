---
layout: page
breadcrumbs:
  - { title: Documentation, url: /docs/ }
title: Add a library
description: How to add a new versioned file set to the self-hosted library without duplicating entries or breaking existing URLs.
permalink: /docs/add-new-cdn/
---
## Steps
1. Download files from the official project source or a trusted package CDN.
2. Store them under <code>/cdn/{slug}/{version}/</code>.
3. Add one entry to <code>_data/cdns.yml</code> using the existing schema.
4. Add category, type, status, license, fallback note, and usage snippets.
5. Run <code>ruby scripts/validate-local-cdn.rb</code> and <code>ruby scripts/validate-providers.rb</code>.
6. Run <code>bundle exec jekyll build</code>.
## Rules
Never overwrite old versions. Avoid duplicate slugs for the same version. Keep local URLs equal to <code>https://cdn.itisuniqueofficial.com</code> plus the file path.
