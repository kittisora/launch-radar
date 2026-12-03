# launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kittisora/launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kittisora/launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Launch Radar v3** ranks DeFi protocols that record no token yet by an odds-weighted implied value, prints a held-out range beside every value, and gives each one a costed farm plan that ends in net value per hands-on hour. Every protocol in the snapshot is accounted for. It's an entry for make.fun's token-radar-01 bounty.

```
implied value = TVL × peer multiple × launch odds
peer multiple = family level × size term                        fitted on the 119 traded tokens' market cap ÷ TVL
launch odds   = 12-month odds from the tokenless-age curve,      fitted on token-or-not of 383 comparable protocols
                shifted by 7-day growth and size
```

## Every term fitted, then tested held-out twice

Each candidate term is fitted on the snapshot. It joins its part of the model only if it lowers the held-out error on **both** tests, compared with the terms kept before it:

- **A, leave-one-out:** every item is predicted by a fit made without it.
- **B, date blocks:** items are sorted by listing date (undated first) and cut into five blocks. Each block is predicted by a fit on the other four, so one era has to predict another.

Every parameter is refitted inside each training set. Candidates are tried in one fixed order: the part's base term, then 7-day growth and size, then a **control**, a number hashed from the slug that carries no information. The control must fail, and does in both parts. On the 2026-11-14 snapshot:

| Part | Term | Fitted parameter | A: leave-one-out | B: date blocks | |
|---|---|---|---|---|---|
| Multiple | Family level | shrink k = 7.8 over 6 family medians | 1.772 → 1.744 | 1.766 → 1.670 | kept |
| Multiple | 7-day growth | slope −0.24 | 1.744 → 1.755 | 1.670 → 1.682 | dropped |
| Multiple | Size | b = −0.528 (market cap grows as TVL^0.47) | 1.744 → 1.531 | 1.670 → 1.569 | kept |
| Multiple | Control | slope −0.21 | 1.531 → 1.546 | 1.569 → 1.566 | fails |
| Odds | Tokenless age | isotonic curve, 26% → 86% with a token | 0.696 → 0.599 | 0.743 → 0.640 | kept |
| Odds | 7-day growth | δ = −3.03 on the logit, the week clipped to −18%…+9.4% | 0.599 → 0.593 | 0.640 → 0.640 | kept |
| Odds | Size | δ = +0.29 on the logit per ln TVL | 0.593 → 0.578 | 0.640 → 0.625 | kept |
| Odds | Control | δ = −0.26 | 0.578 → 0.580 | 0.625 → 0.628 | fails |

The multiple's error is the mean absolute ln error of the traded tokens' market caps; the odds' error is the log loss of token-or-not.

**7-day growth.** The traded tokens' caps do not price a week's TVL change, so growth stays out of the multiple, as in v2. In v3 it is tested where it can matter, the launch odds, and it is kept there: at the same age and size, a protocol whose TVL fell this week more often already trades a token, so a falling week raises the odds and a rising week lowers them, bounded by the clip. Its gain on test B is small (0.6404 → 0.6401), and it depends on the order: tried after size, it would lower the error on A but raise it on B (0.6237 → 0.6249) and be dropped. The page shows these numbers as they are.

**Launch odds.** P(token on record | age, growth, size) is the logistic of the age curve's logit plus the kept shifts, fitted by Newton-Raphson. A tokenless protocol's 12-month odds are (P(age + 365) − P(age)) ÷ (1 − P(age)) at its own growth and size, with a 3% floor. The odds learn only from **comparable** protocols: the house rule's category and name exclusions (CEX, bridges, liquid staking, wrapped, staked or versioned names) applied to tokened and tokenless protocols alike.

## A range that holds on caps it never saw

Every row prints the value's P25–P75 range, taken from the multiple's leave-one-out misses. `rangeHolds` checks it on caps the fit never saw:

| | Inside P25–P75 (stated 50%) | Inside P10–P90 (stated 80%) |
|---|---|---|
| A, leave-one-out | 49.6% | 78.2% |
| B, date blocks | 49.6% | 79.0% |

The typical (median) held-out miss is ×3.33, against ×4.94 for one flat multiple.

## Every protocol accounted for

`buildLedger` puts each of the snapshot's 758 protocols in exactly one bucket. The first rule that applies wins:

| Group | Buckets | Total |
|---|---|---|
| Ranked on the board | watchlist 40 · early (under the $50M floor) 138 · off-list (over the floor, left off the house list) 20 | 198 |
| Trade a token, kept off | priced peers 119 · no market cap 283 | 402 |
| Set aside by the house rule | CEX 56 · bridge 43 · liquid staking 43 · wrapped, staked or versioned name 16 | 158 |
| **All** | | **758** |

`buildLedger` throws unless the buckets sum to the snapshot. `main.ts` checks the sum again, and checks that the three board buckets hold exactly the board's rows.

## Farm plans with net per hour

Each protocol gets six steps, each with its cost in dollars and its hands-on minutes. The plan uses a $5,000 ticket on the cheapest of the protocol's main chains, held 90 days (120 for protocols under six months old); the page also prices $1K and $25K tickets.

- **Expected airdrop** = ticket × peer multiple × launch odds × 10% community share.
- **All-in cost** = withdrawal fee + gas for every step + fees the action pays (borrow interest, trading fees) + expected smart-contract loss (5%/yr under a year old, 3% under three years, 1.5% after that).
- **Net value** = airdrop − cost. **Net per hour** = net ÷ hands-on hours.
- **Verdict:** Farm at $25 net per hour or more, Probe while net is positive, Watch otherwise. At $5,000 that gives 24 Farm, 34 Probe and 140 Watch.

## The page

- **Board:** integrity checks, the formula, six evidence tiles (coverage, held-out miss against a flat multiple, the range check, the odds against the base rate, terms kept, verdicts), the ledger, both parts' term tables with their fitted parameters, then the ranked table: TVL, 7d, tokenless age, 12-month odds, value if launched, implied value with its range, net per hour, the plan's time and all-in cost, and the verdict. It sorts, filters by list, family, verdict, chain and search, and reprices at three ticket sizes.
- **Detail drawer:** the value built term by term with a running total, the odds step by step (age curve, then growth, then size), the range, the costed verdict and the step-by-step plan.
- **Traded tokens:** the 119 priced tokens that set the multiples; none is ranked.

`dashboard/model.js` is the only model. `main.ts` runs it to write `board.json`, whose summary holds the model card, the range check and the ledger. The page runs the same file again and checks every row's rank, implied value and net per hour against `board.json` (198/198). `dashboard/README.md` maps the judging criteria to the functions that meet them.

The screenshots in `screenshots/` show the board, a detail view (XRPL DEX) and Farm verdicts sorted by net per hour.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
# then open out/dashboard/index.html
```

Node 22.18 or later, standard library only, no network. Two runs write the same bytes. The run prints the ledger, which terms were kept, and the size of the dossier's source text against its 65,536-byte cap.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards. The implied values are this model's own estimates, not a prediction that any token will launch and not financial advice.</sub>
