---
layout: page
title: Provider data
description: How CDN provider facts are stored, sourced, and verified, what Not verified means, and how to update a provider entry.
breadcrumbs:
  - { title: Documentation, url: /docs/ }
---
## Where the data lives

All provider facts are in `_data/providers.yml`. Provider categories are in `_data/provider_categories.yml`. Each provider also needs a one-line file `_providers/<slug>.md` that creates its page at `/providers/<slug>/`. The directory, compare tool, URL builder, and provider pages read the same data, and the full dataset is published at [/data/providers.json]({{ '/data/providers.json' | relative_url }}).

## Verified and unverified values

Capability fields (`http2`, `http3`, `ipv6`, `tls`, `purge`, `image_optimization`, `api`, `free_tier`) hold `true`, `false`, or `null`. A `null` value is shown as **Not verified**. It does not mean the vendor lacks the feature. This directory does not publish benchmarks, uptime figures, or prices. Pricing fields describe the pricing model and link to the vendor's own page.

## Sources and review

Facts come from public vendor documentation linked on each provider page. They can become stale. Confirm anything that affects a purchase or migration with the vendor.

## Discontinued services

A provider with `status: discontinued` appears as historical, carries a visible notice, is excluded from the directory by default, and has no integration instructions.

## Update a provider

1. Edit the entry in `_data/providers.yml`. Use `null` when you cannot confirm a value.
2. Link the documentation that supports the change.
3. Run `ruby scripts/validate-providers.rb` and `bundle exec jekyll build`.
4. Open a pull request that names the source for each changed value.
