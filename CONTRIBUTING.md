# Contributing

Read [AGENTS.md](AGENTS.md) first. It lists the rules every change must follow.

## Correct or add a provider

1. Edit `_data/providers.yml`. Use `null` for any capability you cannot confirm in vendor documentation.
2. For a new provider, add `_providers/<slug>.md` containing only `slug: <slug>` front matter, and link it from at least one `related` list.
3. Do not add prices, benchmarks, or location counts. Link to the vendor's pages instead.
4. Run `ruby scripts/validate-providers.rb`.
5. In the pull request, link the vendor documentation for every changed value.

## Add a self-hosted library or version

1. Download files from the official release or npm package.
2. Store them under `/cdn/{slug}/{version}/`. Never overwrite or delete an existing version folder.
3. Add the entry to `_data/cdns.yml` and the version to `_data/versions.yml`.
4. Use an existing category slug from `_data/categories.yml`, a status of `active`, `deprecated`, or `experimental`, and a type of `css`, `js`, `font`, `utility`, `ui`, or `analytics`.
5. Include license, fallback note, tags, and usage snippets that reference only `https://cdn.itisuniqueofficial.com/`.
6. Run `ruby scripts/validate-local-cdn.rb`.

## Code changes

Run the full check list from AGENTS.md before you open a pull request. Add tests for new behavior. Keep changes focused and update documentation in the same pull request.
