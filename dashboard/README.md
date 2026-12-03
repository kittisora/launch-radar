# For the reviewer

1. Radar: `scoreSnapshot` (model.js) ranks the 192 tokenless protocols, all 40 watchlist slugs in; the page reruns it against board.json. `buildLedger` places all 758 protocols; `kinOf` keeps a traded token's products off.
2. Value: TVL × `fitMultiple` × `fitOdds`, every term kept only if it wins both `heldOut` tests (leave-one-out, `walk`-forward); noise controls fail; `bootstrap` ranges. `within`: odds 3–24 months ahead.
3. Plans: `farmPlan`, six costed, timed steps net of T-bill; `bookFor`, the farming book a budget buys, with its odds of a loss.
4. Page: sort, filters, ticket and drop share, Evidence or Farming book, a `drawer` per row.
