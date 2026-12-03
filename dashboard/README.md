# For the reviewer

Screenshots: the board, a detail drawer, the Early list by net per hour.

1. Working radar: `scoreSnapshot` (model.js) ranks the 192 protocols with no token, all 40 watchlist slugs among them; the page reruns it and checks every row against board.json. `buildLedger` places all 758 protocols; `kinOf` keeps products of a traded token off.
2. Value model: TVL × `fitMultiple` × `fitOdds`. `selectTerms` keeps a term only if it wins both `heldOut` tests, leave-one-out and `walk` (older price newer); 3 noise controls per part fail. `bootstrap`: s.e., signs, rank ranges. `starterLn`: the kit starter's miss.
3. Farm plans: `farmPlan`, six steps with cost, minutes and timing, net of T-bill; break-even ticket and odds.
4. Page: sort, five filters, traded tokens, ticket and drop share, a `drawer` per row, keyboard, URL hash.
5. Look: app.css, one palette, no framework.
