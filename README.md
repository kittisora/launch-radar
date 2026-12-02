# launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kittisora/launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kittisora/launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Launch Radar** ranks DeFi protocols that record no token yet by an odds-weighted implied value, and gives each one a costed farm plan. It's an entry for make.fun's token-radar-01 bounty.

```
implied value = TVL × peer multiple(family, TVL) × growth(7d) × launch odds(12 months | tokenless age)
```

- **Peer multiple (fitted):** the snapshot's traded tokens give ln(market cap ÷ TVL) by family plus a size elasticity. The family prior weight and the size term are chosen by leave-one-out error.
- **Growth (assumed):** the 7-day TVL change, capped at −30%/+60%, carried four weeks forward and halving each week.
- **Launch odds (fitted):** the share of peers that trade a token, by age, fitted as a non-decreasing curve. A tokenless protocol's odds are the share of its untokened cohort that launches over the next year.
- **Farm plans:** six steps per protocol, each with a cost and a time, on the cheapest of the protocol's main chains. The verdict (Farm, Probe or Watch) compares the expected airdrop on a $1,000 ticket with the gas and smart-contract risk.

`dashboard/model.js` is the only model. `main.ts` runs it to write `board.json`, and the page runs the same file to recompute every row and check it against `board.json`.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
# then open out/dashboard/index.html
```

Node 22.18 or later, standard library only, no network.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards. The implied values are this model's own estimates, not a prediction that any token will launch and not financial advice.</sub>
