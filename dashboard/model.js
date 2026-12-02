/* Launch Radar's model: the one file main.ts runs to write board.json and the page runs to show its
   work, so the board and the screen are the same arithmetic. Every term is fitted from the snapshot's
   own figures or stated below as an assumption; no protocol is scored by its name.

   implied value = TVL x peer multiple(family, TVL) x growth(7d) x launch odds(12 months | tokenless age)  */
(function (root, make) {
  var api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RadarModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** What the snapshot cannot fit, stated once; the Model tab prints this object. */
  var ASSUME = {
    growth_clamp: [-30, 60], // a week's TVL change, in per cent, capped both ways
    growth_weeks: 4, // the weekly trend is carried four weeks forward...
    growth_decay: 0.5, // ...halving each week (exponent 1 + .5 + .25 + .125)
    odds_horizon_days: 365, // launch odds are for the next twelve months
    odds_floor: 0.03, // no protocol's odds go below 3%
    community_share: 0.1, // share of a launch's value paid to depositors, pro rata to TVL
    ticket_usd: 1000, // the farm plan's standard position
    risk_per_year: [[365, 0.05], [1095, 0.03], [Infinity, 0.015]], // smart-contract loss rate by age
    shrink_grid: [0, 1, 2, 4, 8, 16, 32, 1e9], // prior weights tried, picked by held-out error
    age_bins: [0, 90, 180, 365, 540, 730, 1095, 1460, 99999],
  };

  /** Category -> family: the peer group whose traded tokens price a pre-token protocol. */
  var FAMILIES = {
    lend: ['Lending & CDP', 'Lending|CDP|CDP Manager|Uncollateralized Lending|Collateral Markets|Collateral Management|Interest Rate Derivatives'],
    trade: ['Trading', 'Dexs|Liquidity Manager|Derivatives|Options|Synthetics|Prediction Market|OTC Marketplace|NFT Marketplace|Launchpad'],
    vault: ['Vaults & yield', 'Risk Curators|Onchain Capital Allocator|Yield|Yield Aggregator|Basis Trading|Leveraged Farming|Farm|Indexes|Options Vault|CeDeFi|Governance Incentives|Token Locker'],
    rwa: ['RWA & stables', 'RWA|Stablecoin Wrapper|Dual-Token Stablecoin|Stablecoin Issuer|Algo-Stables|Reserve Currency'],
    stake: ['Staking', 'Liquid Staking|Staking Pool|Restaking|Liquid Restaking|Restaked BTC|Anchor BTC|Decentralized BTC'],
    infra: ['Networks & other', ''],
  };
  var CAT_FAMILY = {};
  Object.keys(FAMILIES).forEach(function (f) {
    FAMILIES[f][1].split('|').forEach(function (c) { if (c) CAT_FAMILY[c] = f; });
  });
  function familyOf(category) { return CAT_FAMILY[category] || 'infra'; }

  /** Typical cost of one DeFi transaction per chain, in USD (Nov 2026 fee levels); unknown chains $0.25. */
  var GAS = { Ethereum: 2.5, Bitcoin: 2, Tron: 1.2, Cardano: 0.2, Doge: 0.1, Litecoin: 0.05, Binance: 0.05, Avalanche: 0.05, Polygon: 0.02,
    Arbitrum: 0.05, Base: 0.03, Optimism: 0.03, Linea: 0.05, Scroll: 0.05, 'zkSync Era': 0.05, Starknet: 0.05, Mantle: 0.03, Blast: 0.03,
    Mode: 0.03, Ink: 0.03, Unichain: 0.03, Katana: 0.03, 'Robinhood Chain': 0.03, 'World Chain': 0.03, 'Plume Mainnet': 0.03, Fraxtal: 0.03,
    Berachain: 0.03, CORE: 0.03, BOB: 0.05, Hemi: 0.05, Cronos: 0.05, TON: 0.05, Solana: 0.01, Sui: 0.01, Aptos: 0.01, Near: 0.01, Sei: 0.01,
    Plasma: 0.01, Stable: 0.01, Tempo: 0.01, MegaETH: 0.01, Celo: 0.01, xDai: 0.01, Injective: 0.01, 'Hyperliquid L1': 0.02, Monad: 0.02,
    Sonic: 0.02, Arc: 0.02, Flare: 0.02, Kava: 0.02, Cosmos: 0.02, Noble: 0.02, Ripple: 0.001, Stellar: 0.001, Algorand: 0.001, Hedera: 0.001 };
  function gasOf(chain) { return GAS[chain] === undefined ? 0.25 : GAS[chain]; }

  /** The house's own watchlist rule (quoted from the snapshot's notes): it only filters, never scores. */
  var SET_ASIDE = /^(Bridge|Canonical Bridge|Liquid Staking|Liquid Restaking|Restaked BTC|CEX)$/;
  function passesHouseRule(p) {
    return !SET_ASIDE.test(p.category || '') && !/\s(v\d+(\.\d+)?|\d+\.\d+)$/i.test(p.name) &&
      !/\b(wrapped|staked|staking)\b/i.test(p.name) && !/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i.test(p.name);
  }
  function isPreToken(p) { return p.mcap_usd === null && p.gecko_id === null && p.symbol === null; }

  function median(xs) {
    var s = xs.slice().sort(function (a, b) { return a - b; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function ageDays(asOf, listed) {
    if (!listed) return null;
    return Math.max(0, Math.floor((Date.parse(asOf + 'T00:00:00Z') - Date.parse(listed + 'T00:00:00Z')) / 864e5));
  }

  /** Peer multiples: ln(mcap / TVL) of every traded token = family level + b x (ln TVL - ln TVL ref).
      b, the size elasticity, is an OLS slope over the peers; each family's level is its median
      size-adjusted ln multiple, shrunk toward the all-peer median with weight n / (n + k). Both k and
      whether b is used at all are picked by leave-one-out error: every peer priced without itself. */
  function fitMultiples(peers) {
    var lt0 = 0;
    peers.forEach(function (p) { lt0 += p.lt / peers.length; });
    function slope(skip) {
      var n = 0, mx = 0, my = 0, sxy = 0, sxx = 0;
      peers.forEach(function (q, j) { if (j !== skip) { n++; mx += q.lt; my += q.lr; } });
      mx /= n; my /= n;
      peers.forEach(function (q, j) { if (j !== skip) { sxy += (q.lt - mx) * (q.lr - my); sxx += (q.lt - mx) * (q.lt - mx); } });
      return sxy / sxx;
    }
    function level(fam, skip, k, b) { // family's ln multiple at the reference TVL
      var same = [], rest = [];
      peers.forEach(function (q, j) {
        if (j === skip) return;
        var a = q.lr - b * (q.lt - lt0);
        rest.push(a);
        if (q.fam === fam) same.push(a);
      });
      var g = median(rest);
      if (!same.length) return g;
      var w = same.length / (same.length + k);
      return w * median(same) + (1 - w) * g;
    }
    var trials = ASSUME.shrink_grid.map(function (k) {
      var e0 = 0, e1 = 0;
      peers.forEach(function (p, i) {
        var b = slope(i);
        e0 += Math.abs(p.lr - level(p.fam, i, k, 0));
        e1 += Math.abs(p.lr - level(p.fam, i, k, b) - b * (p.lt - lt0));
      });
      return { k: k, err: e0 / peers.length, err_size: e1 / peers.length };
    });
    var best = { k: 0, size: false, err: Infinity };
    trials.forEach(function (t) {
      if (t.err < best.err - 1e-12) best = { k: t.k, size: false, err: t.err };
      if (t.err_size < best.err - 1e-12) best = { k: t.k, size: true, err: t.err_size };
    });
    var b = best.size ? slope(-1) : 0, fams = {};
    Object.keys(FAMILIES).forEach(function (f) {
      var n = peers.filter(function (p) { return p.fam === f; }).length;
      fams[f] = { label: FAMILIES[f][0], n: n, lr: level(f, -1, best.k, b) };
      fams[f].multiple = Math.exp(fams[f].lr);
    });
    return {
      n: peers.length, global: Math.exp(median(peers.map(function (p) { return p.lr; }))), k: best.k, b: b, ref_tvl: Math.exp(lt0),
      best_err: best.err, trials: trials, families: fams,
      multiple: function (fam, tvl) { return Math.exp(fams[fam].lr + b * (Math.log(tvl) - lt0)); },
    };
  }

  /** Launch curve: the share of protocols that already trade a token, by tokenless-or-not age, made
      non-decreasing (pooled adjacent violators). A tokenless protocol's 12-month launch odds are the
      share of the not-yet-launched peers that launched over the next 365 days of age. */
  function fitLaunchCurve(protocols, asOf) {
    var bins = ASSUME.age_bins, pts = [], known = 0, undated = 0, undatedTok = 0;
    for (var i = 0; i + 1 < bins.length; i++) pts.push({ lo: bins[i], hi: bins[i + 1], n: 0, tok: 0, sumAge: 0 });
    protocols.forEach(function (p) {
      if (p.category === 'CEX') return;
      var a = ageDays(asOf, p.listed_at), t = isPreToken(p) ? 0 : 1;
      if (a === null) { undated++; undatedTok += t; return; }
      known++;
      var b = pts.filter(function (x) { return a >= x.lo && a < x.hi; })[0];
      b.n++; b.tok += t; b.sumAge += a;
    });
    pts = pts.filter(function (b) { return b.n > 0; }).map(function (b) { return { age: b.sumAge / b.n, n: b.n, raw: b.tok / b.n, share: b.tok / b.n }; });
    // pool adjacent violators, weighted by n
    var blocks = [];
    pts.forEach(function (p, i) {
      blocks.push({ from: i, to: i, n: p.n, v: p.raw });
      while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) {
        var b = blocks.pop(), a = blocks.pop();
        blocks.push({ from: a.from, to: b.to, n: a.n + b.n, v: (a.v * a.n + b.v * b.n) / (a.n + b.n) });
      }
    });
    // one knot per pooled block, at its n-weighted mean age, so the curve rises smoothly between them
    var knots = blocks.map(function (b) {
      var n = 0, s = 0;
      for (var j = b.from; j <= b.to; j++) { pts[j].share = b.v; n += pts[j].n; s += pts[j].age * pts[j].n; }
      return { age: s / n, share: b.v, n: n };
    });
    var oldest = pts[pts.length - 1].age;
    function share(a) {
      if (a <= knots[0].age) return knots[0].share;
      for (var j = 1; j < knots.length; j++) {
        if (a <= knots[j].age) { var t = (a - knots[j - 1].age) / (knots[j].age - knots[j - 1].age); return knots[j - 1].share + t * (knots[j].share - knots[j - 1].share); }
      }
      return knots[knots.length - 1].share;
    }
    function odds(age) {
      var a = age === null ? oldest : age, f0 = share(a), f1 = share(a + ASSUME.odds_horizon_days);
      return Math.max(ASSUME.odds_floor, f0 >= 1 ? 0 : (f1 - f0) / (1 - f0));
    }
    return { points: pts, knots: knots, known: known, undated: undated, undated_tokened: undatedTok, oldest: oldest, share: share, odds: odds };
  }

  function growthFactor(ch7) {
    if (ch7 === null) return 1;
    var g = clamp(ch7, ASSUME.growth_clamp[0], ASSUME.growth_clamp[1]) / 100, e = 0;
    for (var w = 0; w < ASSUME.growth_weeks; w++) e += Math.pow(ASSUME.growth_decay, w);
    return Math.pow(1 + g, e);
  }
  function riskRate(age) {
    var a = age === null ? Infinity : age;
    for (var i = 0; i < ASSUME.risk_per_year.length; i++) if (a < ASSUME.risk_per_year[i][0]) return ASSUME.risk_per_year[i][1];
    return ASSUME.risk_per_year[ASSUME.risk_per_year.length - 1][1];
  }

  function usd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e4) return '$' + Math.round(n / 1e3) + 'K';
    if (n >= 100) return '$' + Math.round(n).toLocaleString('en-US');
    if (n >= 1) return '$' + n.toFixed(2).replace(/\.00$/, '');
    return n >= 0.1 ? '$' + n.toFixed(2) : '$' + n.toFixed(3).replace(/0$/, '');
  }

  /** The one action that qualifies a wallet, chosen by category. */
  function actionFor(r, T) {
    var c = r.category || '', n = r.name, ch = r.chain, t = usd(T);
    if (r.family === 'lend') return ['Supply ' + t + ' of USDC to ' + n + ' on ' + ch + ', then borrow ' + usd(T * 0.2) + ' of another asset against it and keep the loan under 40% LTV: lending points usually weight borrowing.', t + ' at work, ~' + usd(r.gas * 3) + ' gas, ~' + usd(T * 0.2 * 0.06 * r.hold / 365) + ' borrow interest over the hold', '20 min'];
    if (/Derivatives|Options|Synthetics|Prediction/.test(c)) return ['Deposit ' + usd(T / 2) + ' of USDC as margin on ' + n + ' (' + ch + ') and trade ' + usd(T * 5) + ' of volume a week at 1-2x in its most liquid market, closing each position the same day.', usd(T / 2) + ' margin, ~' + usd(T * 5 * 0.0005) + ' fees a week at 0.05%, ~' + usd(r.gas * 2) + ' gas', '15 min a week'];
    if (r.family === 'trade') return ['Add ' + t + ' to ' + n + "'s deepest stablecoin or major-pair pool on " + ch + ' with a wide range, so it earns fees without weekly rebalancing.', t + ' at work, ~' + usd(r.gas * 3) + ' gas, impermanent loss on volatile pairs', '20 min'];
    if (r.family === 'rwa') return ['Mint or subscribe ' + t + ' of ' + n + "'s yield token on " + ch + ' through its own app; issuers of real-world assets often require KYC before the first mint.', t + ' at work, ~' + usd(r.gas * 2) + ' gas, any mint fee the issuer lists', '1-3 days of onboarding, 10 min to mint'];
    if (r.family === 'stake') return ['Stake ' + t + ' of the asset ' + n + ' accepts on ' + ch + ' and keep the receipt token in the same wallet: moving it can drop your points.', t + ' at work, ~' + usd(r.gas * 2) + ' gas', '15 min, plus any unbonding wait at exit'];
    if (r.family === 'vault') return ['Deposit ' + t + ' of USDC into ' + n + "'s largest vault on " + ch + ' (its top-TVL strategy), opened from the app reached through DefiLlama, never from an ad or a DM.', t + ' at work, ~' + usd(r.gas * 2) + ' gas for approve and deposit', '15 min'];
    if (c === 'Chain') return ['Bridge ' + t + ' onto ' + n + ' through its official bridge and make five transactions across its two largest apps in the first week.', '~' + usd(r.gas * 7 + 3) + ' in bridge and network fees', '45 min in the first week'];
    if (c === 'Insurance') return ['Underwrite ' + t + ' in one of ' + n + "'s cover pools on " + ch + ', or buy cover on a position you already hold.', t + ' at risk as cover capital, ~' + usd(r.gas * 2) + ' gas', '20 min'];
    return ['Use ' + n + "'s core product on " + ch + ' with ' + t + ': fund it, make one real transaction and keep a balance in it.', t + ' at work, ~' + usd(r.gas * 3) + ' gas', '20 min'];
  }

  /** A row's farm plan: steps with what they cost and how long they take, then the costed verdict. */
  function farmPlan(r) {
    var T = ASSUME.ticket_usd, weeks = Math.round(r.hold / 7), act = actionFor(r, T);
    var gasAll = r.gas * (3 + weeks + 2) + (r.category === 'Chain' ? 3 : 0);
    var risk = T * riskRate(r.age) * r.hold / 365;
    var expected = T * r.multiple * r.growth * r.odds * ASSUME.community_share;
    var cost = gasAll + risk, ratio = expected / cost;
    var steps = [
      ['Fund a fresh wallet on ' + r.chain + ' (the cheapest of ' + r.name + "'s main chains, ~" + usd(r.gas) + ' a transaction) with the ' + usd(T) + ' ticket plus ' + usd(Math.max(1, gasAll)) + ' for gas; keep its seed offline and use it for nothing else.', usd(Math.max(1, gasAll)) + ' gas budget', '10 min'],
      act,
      ['Once a week open ' + r.name + "'s points or rewards page from its own app, keep the position above any minimum and make one qualifying action (top-up, claim or roll).", '~' + usd(r.gas) + ' gas a week', '5 min a week'],
      ['Hold ' + r.hold + ' days (' + weeks + ' weekly snapshots, a typical points season). The peers give it ' + Math.round(r.odds * 100) + '% odds of a token within 12 months.', '~' + usd(risk) + ' expected smart-contract loss at ' + riskRate(r.age) * 100 + '%/yr', r.hold + ' days'],
      ['Exit early if ' + r.name + "'s TVL falls 25% in a week, its contracts are paused, or a claim page appears anywhere but its own domain.", '~' + usd(r.gas * 2) + ' gas to withdraw', '10 min'],
      ['If a token is announced, claim only from the domain you farmed on, then compare its fully diluted value with this board\'s ' + usd(r.value_if_launched) + ' value-if-launched to judge whether the launch is rich or cheap.', 'claiming is free; ~' + usd(r.gas) + ' gas', '15 min on launch day'],
    ];
    var verdict = ratio >= 1.5 ? 'Farm' : ratio >= 0.75 ? 'Probe' : 'Watch';
    return { steps: steps, expected: expected, gas: gasAll, risk: risk, cost: cost, ratio: ratio, verdict: verdict };
  }

  /** The whole radar from one snapshot: peers fitted, every pre-token protocol scored, ranked. */
  function scoreSnapshot(snap) {
    var asOf = snap.as_of, watch = {};
    snap.watchlist.forEach(function (s) { watch[s] = true; });
    var live = snap.protocols.filter(function (p) { return !isPreToken(p) && p.category !== 'CEX'; });
    var peers = live.filter(function (p) { return p.mcap_usd > 0 && p.tvl_usd > 0; })
      .map(function (p) { return { slug: p.slug, name: p.name, fam: familyOf(p.category), category: p.category, tvl: p.tvl_usd, mcap: p.mcap_usd, lr: Math.log(p.mcap_usd / p.tvl_usd), lt: Math.log(p.tvl_usd) }; });
    var fit = fitMultiples(peers), curve = fitLaunchCurve(snap.protocols, asOf);
    var setAside = 0, rows = [];
    snap.protocols.forEach(function (p) {
      if (!isPreToken(p)) return;
      var list = watch[p.slug] ? 'watch' : !passesHouseRule(p) ? null : p.tvl_usd < snap.floor_usd ? 'early' : 'offlist';
      if (!list) { setAside++; return; }
      var age = ageDays(asOf, p.listed_at), fam = familyOf(p.category);
      // farm on the cheapest of the first three chains DefiLlama lists (its largest), never a stray one
      var chain = (p.chains.length ? p.chains : ['Ethereum']).slice(0, 3).sort(function (a, b) { return gasOf(a) - gasOf(b); })[0];
      var r = { slug: p.slug, name: p.name, category: p.category, family: fam, chains: p.chains, chain: chain, gas: gasOf(chain), list: list,
        tvl: p.tvl_usd, ch7: p.change_7d, listed: p.listed_at, age: age, multiple: fit.multiple(fam, p.tvl_usd), growth: growthFactor(p.change_7d),
        odds: curve.odds(age), hold: age !== null && age < 180 ? 120 : 90 };
      r.value_if_launched = Math.round(r.tvl * r.multiple * r.growth);
      r.implied = Math.max(1, Math.round(r.tvl * r.multiple * r.growth * r.odds));
      r.plan = farmPlan(r);
      rows.push(r);
    });
    rows.sort(function (a, b) { return b.implied - a.implied || (a.slug < b.slug ? -1 : 1); });
    rows.forEach(function (r, i) { r.rank = i + 1; });
    return { as_of: asOf, source: snap.source, floor: snap.floor_usd, assume: ASSUME, fit: fit, curve: curve, peers: peers, rows: rows,
      counts: { protocols: snap.protocols.length, watchlist: snap.watchlist.length, live: live.length, set_aside: setAside } };
  }

  return { scoreSnapshot: scoreSnapshot, farmPlan: farmPlan, familyOf: familyOf, FAMILIES: FAMILIES, ASSUME: ASSUME, usd: usd, isPreToken: isPreToken };
});
