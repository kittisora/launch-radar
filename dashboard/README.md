# For the reviewer

Screenshots of this page: 1 the board, 2 a protocol's detail drawer, 3 Farm verdicts sorted by net per hour.

1. Working radar: `scoreSnapshot` (model.js) ranks the 198 protocols that record no token, all 40 watchlist slugs among them. main.ts runs this file to write board.json; the page reruns it and checks each row's rank, value and net per hour against board.json. `buildLedger` puts all 758 protocols in one bucket each.
2. Value model: TVL × `fitMultiple` (family, size) × `fitOdds` (tokenless age, 7-day growth, size). `selectTerms` keeps a term only if it beats the model without it on both `heldOut` tests; a random control fails. `rangeHolds` tests the printed range. Traded tokens price the multiples, never ranked.
3. Farm plans: `farmPlan`, six steps, each with dollar cost and hands-on minutes, then net per hour and a verdict.
4. Page: sorting, five filters, ticket size, a `drawer` per row, state in the URL hash.
5. Look: app.css, one palette and spacing scale, no framework.
