# launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kittisora/launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kittisora/launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Launch Radar v5** ranks the DeFi protocols that record no token yet by an odds-weighted implied value. Every row prints a held-out range, a bootstrap rank range and its launch odds 3, 6, 12 and 24 months ahead, and gets a costed farm plan that ends in net value per hands-on hour, after gas, fees, contract risk and the T-bill yield the ticket gives up. New in v5, the **farming book** turns those plans into a decision for a budget: which plans $10K, $25K or $100K should fund, the season's schedule and hands-on time, and the spread of the payoff, with the chance of ending at a loss. Every protocol in the snapshot is accounted for. It's an entry for make.fun's token-radar-01 bounty.

```
implied value = TVL × peer multiple × 12-month launch odds
peer multiple = family level × size term          fitted on the 119 traded tokens' market cap ÷ TVL
launch odds   = logistic in years listed, 7-day   fitted on token-or-not of 383 comparable protocols,
                growth, size and category share   then read one year ahead
```

## Every term fitted, then tested held-out twice

Each candidate term is fitted on the snapshot. It joins its part of the model only if it lowers the held-out error on **both** tests, compared with the terms kept before it:

- **A, leave-one-out:** every item is predicted by a fit made without it.
- **B, walk-forward:** items are sorted by listing date (undated first) and cut into five blocks. Each block from the second on is predicted by a fit on the **older** blocks only, so the past has to price the future.

Every parameter, including the family shrinkage and the category shares, is refitted inside each training set. Candidates are tried in one fixed order. Each part ends with **three controls**, numbers hashed from the slug that carry no information. All six must fail, and do. On the 2026-11-14 snapshot:

| Part | Term | Fitted parameter | A: leave-one-out | B: walk-forward | |
|---|---|---|---|---|---|
| Multiple | Family level | shrink k = 7.8 over 6 family medians | 1.772 → 1.744 | 1.762 → 1.698 | kept |
| Multiple | 7-day growth | slope −0.24 | 1.744 → 1.755 | 1.698 → 1.717 | dropped |
| Multiple | Size | b = −0.528 ± 0.096 (cap grows as TVL^0.47) | 1.744 → 1.531 | 1.698 → 1.574 | kept |
| Multiple | Years listed | slope −0.15 | 1.531 → 1.548 | 1.574 → 2.066 | dropped |
| Multiple | Controls 1–3 | slopes −0.55, −0.00, −0.11 | 1.531 → 1.516, 1.543, 1.543 | 1.574 → 1.695, 1.573, 1.575 | fail |
| Odds | Tokenless age, years listed | δ = +0.62 ± 0.11 on the logit per year | 0.696 → 0.607 | 0.827 → 0.711 | kept |
| Odds | 7-day growth | δ = −5.73 ± 1.88, the week clipped to −18%…+9.4% | 0.607 → 0.598 | 0.711 → 0.693 | kept |
| Odds | Size | δ = +0.30 ± 0.07 per ln TVL | 0.598 → 0.584 | 0.693 → 0.687 | kept |
| Odds | Category token share | δ = +0.80 ± 0.17 | 0.584 → 0.568 | 0.687 → 0.673 | kept |
| Odds | Controls 1–3 | δ = −0.22, +0.57, +0.92 | 0.568 → 0.570, 0.568, 0.564 | 0.673 → 0.674, 0.672, 0.692 | fail |

The multiple's error is the mean absolute ln error of the traded tokens' market caps; the odds' error is the log loss of token-or-not. Each control helps on at most one test, which is why one test alone is not enough.

**Bootstrap.** The kept terms are refitted on 200 resamples (seeded, so two runs agree). The ± above is the bootstrap standard error; every kept term keeps its sign in 100% of the refits. Each row's rank is recomputed in every refit, and the board prints its P5–P95 rank range.

**Launch odds.** P(token on record) is a logistic in the kept terms, fitted by Newton-Raphson. The category term is the shrunk share of a protocol's category that records a token, counted without the protocol itself. A tokenless protocol's 12-month odds are (P(years + 1) − P(years)) ÷ (1 − P(years)) at its own growth, size and category, with a 3% floor. `within` reads the same curve 3, 6 and 24 months ahead, so the drawer gives each protocol a launch timeline (Katana DEX: 13%, 24%, 43% and 69%), and `board.json` carries all four for every row. The odds learn only from **comparable** protocols: the house rule's exclusions applied to tokened and tokenless protocols alike. Held out, its log loss is 0.568 against 0.696 for the base rate (walk-forward 0.673 against 0.827). The page prints its record by years listed:

| Years listed | Protocols | Record a token | Model, held out |
|---|---|---|---|
| 0–0.5 | 67 | 25% | 21% |
| 0.5–1 | 49 | 39% | 33% |
| 1–2 | 124 | 39% | 46% |
| 2–3 | 64 | 63% | 62% |
| 3 or more | 79 | 86% | 82% |

## A range that holds on caps it never saw

Every row prints the value's P25–P75 range, taken from the multiple's leave-one-out misses. `rangeHolds` checks it on caps the fit never saw: each traded token's miss is set against the band of the other 118 tokens' misses. 49.6% of the caps fall inside the P25–P75 band (stated 50%) and 78.2% inside P10–P90 (stated 80%).

The typical (median) held-out miss is ×3.33 leave-one-out and ×3.38 walk-forward, against ×4.94 and ×4.75 for one flat multiple. The kit's starter formula, scored on the same caps, misses by ×5.24. The board plots each traded token's held-out prediction against its real cap.

## Every protocol accounted for

`buildLedger` puts each of the snapshot's 758 protocols in exactly one bucket. The first rule that applies wins:

| Group | Buckets | Total |
|---|---|---|
| Ranked on the board | watchlist 40 · early (under the $50M floor) 133 · off-list (over the floor, left off the house list) 19 | 192 |
| Trade a token, kept off | priced peers 119 · no market cap 283 | 402 |
| Set aside, never ranked | CEX 56 · bridge 43 · liquid staking 43 · wrapped, staked or versioned name 16 · kin of a traded token 6 | 164 |
| **All** | | **758** |

**Kin of a traded token** (added in v4): a protocol with no token whose name starts with the same word as a protocol that does (GMX Solana and GMX EVM, Kava Mint and Kava Lend). A new product of a team that already has a token is not a launch to farm for. Kin on the watchlist stay ranked and are flagged. The board also names the largest protocols it never ranks, however large (Bybit, Bitfinex, Robinhood, WBTC, Binance staked ETH, Coinbase Bridge), so the exclusions can be checked at a glance.

`buildLedger` throws unless the buckets sum to the snapshot. `main.ts` checks the sum again, and checks that the three board buckets hold exactly the board's rows.

## Farm plans with net per hour

Each protocol gets six steps, each with its cost in dollars, its hands-on minutes and when it happens. The plan uses a $5,000 ticket on the cheapest of the protocol's main chains, held 90 days (120 for protocols under six months old). The page also prices $1K and $25K tickets and a 5%, 10% or 20% community drop.

- **Expected airdrop** = ticket × peer multiple × launch odds × community share (10% by default).
- **All-in cost** = withdrawal fee + gas for every step + fees the action pays + expected smart-contract loss (5%/yr under a year old, 3% under three years, 1.5% after that) + the T-bill yield the ticket forgoes at 4%/yr.
- **Net value** = airdrop − cost. **Net per hour** = net ÷ hands-on hours.
- **Break-even:** each plan states the smallest ticket that pays, and the launch odds at which the $5,000 plan breaks even.
- **Verdict:** Farm at $25 net per hour or more, Probe while net is positive, Watch otherwise. At $5,000 and 10% that gives 5 Farm, 6 Probe and 181 Watch. Charging the T-bill and using one-year odds makes this much stricter than v3, on purpose: most protocols do not pay for the capital they tie up.

## A farming book for a budget

A plan answers "is this protocol worth farming?". The farming book answers the question a farmer actually has: "I have $25K; what should I do with it this season?". `bookFor` (in `model.js`) takes the plans that pay, best net per hour first, one ticket each, until the capital runs out. Then it reports:

- **The picks**, each with its ticket, launch odds and net value.
- **The season's schedule** across the whole book: day 0 (fund the wallets and deposit), the weekly check-ins with their hands-on time per week, the hold (where the contract risk and forgone T-bill yield fall), the withdrawal, and the claims if tokens launch. Each line has its hands-on time and cost.
- **The spread of the payoff.** Each launch pays its ticket × multiple × drop share. With launches taken as independent, the book enumerates every one of the 2^n outcomes, and so prints the P10, median and P90 of the net, the chance of ending at a loss, and the chance that no token launches at all.
- **How many launch.** A bar chart of the chance that 0, 1, 2 … of the picks launch within 12 months, each bar with its mean net. For the $25K book: none 8% (−$352), one 26% ($110), two 35% ($571), three 23% ($1,030), four 8%, all five 1%. One launch out of five already pays for the whole book.

On the 2026-11-14 snapshot, with $5,000 tickets and a 10% drop:

| Capital | Plans | Expected net | Median | P10 · P90 | Chance of a loss | Hands-on |
|---|---|---|---|---|---|---|
| $10K | 2 Farm | $308 | $400 | −$144 · $952 | 34.5% | 4.0 h |
| $25K | 5 Farm | $568 | $575 | $23 · $1,172 | 7.8% | 10.0 h |
| $100K | 5 Farm + 6 Probe, $55K used | $683 | $664 | −$141 · $1,568 | 16.0% | 22.2 h |

Two things show here that a ranked list hides. Spreading $25K over five plans makes a loss much less likely than $10K over two. And past five plans, more capital buys little: the Probe plans add $115 of expected net but double the chance of a loss, and $45K finds no plan that pays at all. The book follows the board's filters, so a chain or a family can be planned on its own: the two Solana plans that pay, for example, make a $10K book with a 59% chance of a loss.

`main.ts` writes the $25K book to `board.json` as `summary.farming_book`.

## The page

- **Board:** seven integrity checks, the formula, and six tiles (coverage, walk-forward miss against a flat multiple and the kit starter, the range check, the odds' held-out log loss, terms kept and controls failed, the farming book's net and chance of a loss). Then one of two views, switched in the header. **Evidence** holds the ledger, both parts' term tables with bootstrap errors, the held-out scatter and the odds' record. **Farming book** holds the book at $10K, $25K or $100K. Then comes the ranked table: rank and rank range, TVL, 7d, tokenless age, 12-month odds, value if launched, implied value with its range, net per hour, the plan's time and all-in cost, and the verdict. It sorts on every column, filters by list, family, verdict, chain and search, and reprices at three ticket sizes and three drop shares. State lives in the URL hash, so every view can be linked.
- **Detail drawer:** the value built term by term with a running total, the snapshot figures the odds read, the range and rank range, the launch timeline, the costed verdict with its break-even ticket and odds, and the step-by-step plan.

`dashboard/model.js` is the only model. `main.ts` runs it to write `board.json`, whose summary holds the model card, the odds fit, the range check, the ledger and the farming book. The page runs the same file again and checks every row's rank, implied value and net per hour against `board.json` (192/192). `dashboard/README.md` maps the judging criteria to the functions that meet them.

The screenshots in `screenshots/` show the board, a detail view (Katana DEX), and the farming book at $100K over the Early list sorted by net per hour.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
# then open out/dashboard/index.html
```

Node 22.18 or later, standard library only, no network. Two runs write the same bytes. The run prints the ledger, which terms were kept, and the size of the dossier's source text against its 65,536-byte cap.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards. The implied values are this model's own estimates, not a prediction that any token will launch and not financial advice.</sub>
