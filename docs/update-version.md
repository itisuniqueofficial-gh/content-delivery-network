---
layout: page
breadcrumbs:
  - { title: Documentation, url: /docs/ }
title: Update a library version
description: How to add a new version of a self-hosted library file while keeping every existing version URL stable.
permalink: /docs/update-version/
---
## Version Update Workflow
Create a new folder, for example <code>/cdn/jquery/3.8.0/</code>. Do not delete or replace <code>/cdn/jquery/3.7.1/</code>. Add a new data entry or update version metadata only after files exist locally.
## Validation
Run <code>ruby scripts/validate-local-cdn.rb</code> to check duplicate slug/version pairs, local URL mapping, and missing files.
