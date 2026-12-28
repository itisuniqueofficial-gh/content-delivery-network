---
layout: page
breadcrumbs:
  - { title: Documentation, url: /docs/ }
title: Self-hosted library mapping
description: How files under /cdn/ are organized, how their public URLs and versions are generated, and which validation rules apply.
permalink: /docs/cdn-mapping/
---
## URL Mapping
Local files use this structure: <code>/cdn/{slug}/{version}/{file}</code>.
The public URL is <code>https://cdn.itisuniqueofficial.com</code> plus that local path.
## Example
<code>/cdn/fontawesome/6.5.2/css/all.min.css</code> becomes <code>https://cdn.itisuniqueofficial.com/cdn/fontawesome/6.5.2/css/all.min.css</code>.
## Broken URL Prevention
Every path in <code>_data/cdns.yml</code> must exist in the repository. The validation script checks this automatically.

## Data source

Listings come from `_data/cdns.yml`. Each entry needs `name`, `slug`, `category`, `type`, `version`, `status`, `description`, `local_base`, `local_url`, `original_source`, `license`, `icon`, `tags`, `files`, `usage`, and `fallback_note`. Every path in `files` must exist in the repository.

## Font libraries

Keep CSS and webfont folders in the same relative structure as the original package, because stylesheets reference fonts by relative path.

## Reliability

Only mirror files that run as static assets. Do not list service-managed scripts that depend on account IDs or vendor-side behavior.
