# launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kittisora/launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kittisora/launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Launch Radar v6** ranks the DeFi protocols that record no token yet by an odds-weighted implied value. Every row prints a held-out range and a bootstrap rank range, and gets a ten-step farm plan that ends in net value per hands-on hour, after gas, fees, contract risk and the T-bill yield the deposit gives up. New in v6, a **scenario bar** reprices every plan, verdict and the farming book live: the deposit (in dollars, or as a share of the pool's TVL), the share of a launch paid to depositors, the weeks held and the odds horizon. Each detail view adds the hurdles a plan must clear, a deposit × drop-share grid, what moves the net, and the nearest priced peers. Every protocol in the snapshot is accounted for. It's an entry for make.fun's token-radar-01 bounty.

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

Every parameter, including the family shrinkage and the category shares, is refitted inside each training set. Candidates are tried in one fixed order. On the 2026-11-14 snapshot:

| Part | Term | Fitted parameter | A: leave-one-out | B: walk-forward | |
|---|---|---|---|---|---|
| Multiple | Family level | shrink k = 7.8 over 6 family medians | 1.772 → 1.744 | 1.762 → 1.698 | kept |
| Multiple | 7-day growth | slope −0.240 | 1.744 → 1.755 | 1.698 → 1.717 | dropped |
| Multiple | Size | slope −0.528 (cap grows as TVL^0.47) | 1.744 → 1.531 | 1.698 → 1.574 | kept |
| Multiple | Years listed | slope −0.155 | 1.531 → 1.548 | 1.574 → 2.066 | dropped |
| Odds | Tokenless age, years listed | δ = +0.623 on the logit per year | 0.696 → 0.607 | 0.827 → 0.711 | kept |
| Odds | 7-day growth | δ = −5.727, the week clipped at its 5th and 95th percentiles | 0.607 → 0.598 | 0.711 → 0.692 | kept |
| Odds | Size | δ = +0.301 per ln TVL | 0.598 → 0.584 | 0.692 → 0.687 | kept |
| Odds | Category token share | δ = +0.797 | 0.584 → 0.568 | 0.687 → 0.673 | kept |

The multiple's error is the mean absolute ln error of the traded tokens' market caps; the odds' error is the log loss of token-or-not.

**Bootstrap.** The kept terms are refitted on 200 resamples (seeded, so two runs agree), and every row is ranked again in each refit. The board prints each row's P5–P95 rank range.

**Launch odds.** P(token on record) is a logistic in the kept terms, fitted by Newton-Raphson. The category term is the shrunk share of a protocol's category that records a token, counted without the protocol itself. A tokenless protocol's odds of a token within d days are (P(age + d) − P(age)) ÷ (1 − P(age)) at its own growth, size and category, with a 3% floor; the implied value reads them one year ahead. `scoreSnapshot` keeps them at 3, 6, 12 and 24 months (Katana DEX: 13%, 24%, 43% and 69%), and the scenario bar picks which horizon the plans use. The odds learn only from **comparable** protocols: the house rule's exclusions applied to tokened and tokenless protocols alike. Held out, their log loss is 0.568 against 0.696 for the base rate (walk-forward 0.673 against 0.827).

## A range that holds on caps it never saw

Every row prints the value's P25–P75 range, taken from the multiple's leave-one-out misses. `rangeHolds` checks it on caps the fit never saw: each traded token's miss is set against the band of the other 118 tokens' misses. 49.6% of the caps fall inside the P25–P75 band (stated 50%) and 78.2% inside P10–P90 (stated 80%).

The typical (median) held-out miss is ×3.33 leave-one-out and ×3.38 walk-forward, against ×4.94 and ×4.75 for one flat multiple.

## Every protocol accounted for

`buildLedger` puts each of the snapshot's 758 protocols in exactly one bucket. The first rule that applies wins:

| Group | Buckets | Total |
|---|---|---|
| Ranked on the board | watchlist 40 · early (under the $50M floor) 133 · off-list (over the floor, left off the house list) 19 | 192 |
| Trade a token, kept off | priced peers 119 · no market cap 283 | 402 |
| Set aside, never ranked | CEX 56 · bridge 43 · liquid staking 43 · wrapped, staked or versioned name 16 · kin of a traded token 6 | 164 |
| **All** | | **758** |

**Kin of a traded token:** a protocol with no token whose name starts with the same word as a protocol that does (GMX Solana and GMX EVM, Kava Mint and Kava Lend). A new product of a team that already has a token is not a launch to farm for. Kin on the watchlist stay ranked and are flagged. The Ledger tab names the largest protocols it never ranks (Bybit, Bitfinex, Robinhood, WBTC, Binance staked ETH, Coinbase Bridge), and lists any bucket's protocols on a click, so the exclusions can be checked.

`buildLedger` throws unless the buckets sum to the snapshot. `main.ts` checks the sum again, and checks that the three board buckets hold exactly the board's rows.

## Farm plans under a scenario

`farmPlan` prices a row under a scenario: a deposit (dollars, or basis points of the protocol's TVL), the share of the launch's value paid to depositors, the weeks held, and the odds horizon. The default is $5,000, 10%, 13 weeks and 12 months. Each plan has ten tagged steps on the cheapest of the protocol's main chains, each with its cost, hands-on minutes and when it happens:

setup · verify · **check** (a stop rule: go on only if TVL has not fallen 25% in the week and no pause or exploit is posted) · fund · act (by category: supply and borrow, LP, margin and trade, KYC and mint, stake, vault, bridge) · deepen · cadence (weekly) · **exit** (at the last week, or at once if TVL falls below 75% of today's) · records · claim.

- **Expected airdrop** = deposit × peer multiple × launch odds × drop share.
- **All-in cost** = withdrawal fee + gas for every step + fees the action pays + expected smart-contract loss (5%/yr under a year old, 3% under three years, 1.5% after that) + the T-bill yield the deposit forgoes at 4%/yr.
- **Net value** = airdrop − cost. **Net per hour** = net ÷ hands-on hours.
- **Hurdles:** the T-bill over the same weeks, a $25/h wage floor over the plan's hours, the drop share and the odds at which the plan breaks even, and the smallest deposit that pays.
- **Verdict:** Farm at $25 net per hour or more, Probe while net is positive, Watch otherwise.

On the 2026-11-14 snapshot the default gives 5 Farm, 6 Probe and 181 Watch; a 20% drop gives 15 Farm and 33 Probe; a 24-month horizon 15 Farm and 32 Probe; a $25,000 deposit 10 Farm and 2 Probe. The large protocols stay Watch under every scenario: their peers price them at a low multiple of TVL, so a dollar deposited earns less airdrop than its T-bill yield and contract risk cost. Katana DEX at the default: $75.25 all-in, 2.75 h hands-on, $160 net, $58/h; it pays from a $195 deposit, and breaks even at a 3.2% drop share.

## A farming book for a budget

`bookFor` takes the plans that pay, best net per hour first, one deposit each, until the capital runs out. Each launch pays its deposit × multiple × drop share; with launches taken as independent, the payoff's distribution is built on a 1,000-step grid, which gives the P10, median and P90 of the net, the chance of ending at a loss, and the chance that no token launches at all. The book follows the board's filters and the scenario.

At the default scenario:

| Capital | Plans | Expected net | Median | P10 · P90 | Chance of a loss | Hands-on |
|---|---|---|---|---|---|---|
| $10K | 2 Farm | $305 | $398 | −$146 · $950 | 34.5% | 5.5 h |
| $25K | 5 Farm | $563 | $569 | $16 · $1,167 | 7.8% | 13.8 h |
| $100K | 5 Farm + 6 Probe, $55K used | $670 | $654 | −$153 · $1,554 | 16.2% | 30.5 h |

Spreading $25K over five plans makes a loss much less likely than $10K over two. Past five plans, more capital buys little: the Probe plans add about $100 of expected net but double the chance of a loss.

`main.ts` writes the $25K book to `board.json` as `summary.farming_book`.

## The page

- **Header:** six integrity checks (watchlist coverage, ranks in order, every row and the total equal to `board.json`, the ledger's sum, no traded token ranked, and the **model seal**: an FNV-1a hash of `model.js`'s source that `main.ts` writes to `data.js` and the page computes again, so a stale or edited model shows red), the scenario bar with the verdict counts it gives, and the formula.
- **Board:** five tiles (coverage, Farm and Probe counts under the scenario, the farming book, the walk-forward miss with the range check, the odds' held-out log loss), then three tabs: **Farming book** at $10K, $25K or $100K; **Evidence**, both parts' term tables, candidate by candidate; **Ledger**, every bucket, clickable. Then the ranked table: rank and rank range, TVL, 7d, tokenless age, odds at the chosen horizon, value if launched, implied value with its range, net per hour, the plan's steps, time and cost, and the verdict. It sorts on every column, filters by list, family, verdict and search, and exports the filtered rows under the scenario as CSV or JSON. State lives in the URL hash, so every view can be linked. A phone layout stacks it in one column.
- **Detail view:** the implied value as a headline with its range and rank range, the plan's net under the scenario, the value built term by term with a running total and the odds' inputs, the costed verdict and its hurdles, net by deposit × drop share with the current cell marked, what moves the net (peer multiple P25–P75, drop share, horizon, weeks), the ten-step plan with cost and time chips and its stop rules, and the five nearest traded peers of the same family with their cap ÷ TVL and held-out fit.

`dashboard/model.js` is the only model. `main.ts` runs it to write `board.json`, whose summary holds the model card, the odds fit, the range check, the ledger and the farming book. The page runs the same file again and checks every row's rank, implied value and net per hour against `board.json` (192/192). `dashboard/README.md` maps the judging criteria to the functions that meet them.

The screenshots in `screenshots/` show the board sorted by net per hour, a detail view (Katana DEX), and the Evidence tab over the Farm rows of a 20% drop with 24-month odds.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
# then open out/dashboard/index.html
```

Node 22.18 or later, standard library only, no network. Two runs write the same bytes. The run prints the ledger, which terms were kept, and the size of the dossier's source text against its 65,536-byte cap.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards. The implied values are this model's own estimates, not a prediction that any token will launch and not financial advice.</sub>
