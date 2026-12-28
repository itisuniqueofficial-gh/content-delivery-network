## Summary

Describe the change and why it is needed.

## Sources

For provider data changes, link the vendor documentation for each changed value.

## Checklist

- [ ] `ruby scripts/validate-local-cdn.rb` and `ruby scripts/validate-providers.rb` pass
- [ ] `npm run build` and `node scripts/check-site.mjs` pass
- [ ] `npm run lint`, `npm run typecheck`, and `npm test` pass
- [ ] `npx playwright test` passes
- [ ] Unconfirmed capabilities are `null`, not guessed
- [ ] No existing `/cdn/{slug}/{version}/` folder was changed or removed
- [ ] Docs and AGENTS.md are updated if behavior or architecture changed
