/* Launch Radar v2 model: the one file main.ts runs to write board.json and the page runs to show its
   work, so the board and the screen are the same arithmetic. No protocol is scored by its name.

   implied value = TVL x peer multiple x launch odds(12 months | tokenless age)
   peer multiple = family level x size term x growth term, each term fitted on the snapshot's traded tokens
   and kept only if it lowers the error on BOTH held-out tests (selectTerms): (A) leave-one-out and
   (B) five listing-date blocks, each predicted by a fit on the other four. A dropped term counts as x1. */
(function (root, make) {
  var api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RadarModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** What the snapshot cannot fit, stated once; the Model tab prints it. */
  var ASSUME = {
    date_blocks: 5, // test B: items sorted by listing date (undated first), cut into 5 blocks
    growth_tail: 0.05, // the growth term clips a week's change at the training peers' 5th/95th percentiles
    age_bins: [0, 90, 180, 365, 540, 730, 1095, 1460, 99999], // launch-curve cohorts, in days listed
    odds_horizon_days: 365, // launch odds are for the next twelve months
    odds_floor: 0.03, // no cohort's odds go below 3%: the oldest show no further launches, not proof of none
    community_share: 0.1, // share of a launch's value paid to depositors, pro rata to TVL
    ticket_usd: 5000, // the farm plan's position: gas is noise at this size, and it exits any pool on the board
    hourly_bar_usd: 25, // Farm when net value per hands-on hour clears this; Probe when net is merely positive
    withdraw_fee_usd: 1, // exchange withdrawal fee to fund the farming wallet
    risk_per_year: [[365, 0.05], [1095, 0.03], [Infinity, 0.015]], // smart-contract loss rate by age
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

  function isPreToken(p) { return p.mcap_usd === null && p.gecko_id === null && p.symbol === null; }
  function median(xs) {
    var s = xs.slice().sort(function (a, b) { return a - b; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function mean(xs) { return xs.reduce(function (s, x) { return s + x; }, 0) / xs.length; }
  function sum(xs, key) { return xs.reduce(function (s, x) { return s + x[key]; }, 0); }
  function quantile(xs, q) {
    var s = xs.slice().sort(function (a, b) { return a - b; }), i = q * (s.length - 1), lo = Math.floor(i);
    return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
  }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function ageDays(asOf, listed) {
    if (!listed) return null;
    return Math.max(0, Math.floor((Date.parse(asOf + 'T00:00:00Z') - Date.parse(listed + 'T00:00:00Z')) / 864e5));
  }

  // ------------------------------------------------------------------ ledger: every protocol, once
  /** Buckets in the order they are tried; the first that applies wins, so they are disjoint. The house's
      watchlist rule (RULES, "The snapshot") only sorts protocols into buckets: it never scores one. */
  var LEDGER = [
    ['watch', 'board', 'Watchlist'], ['early', 'board', 'Early, under floor'], ['offlist', 'board', 'Off-list, over floor'],
    ['peer', 'live', 'Priced peers'], ['token', 'live', 'No market cap'],
    ['cex', 'aside', 'CEX'], ['bridge', 'aside', 'Bridge'], ['staked', 'aside', 'Liquid staking'], ['name', 'aside', 'Wrapped/staked/vN name'],
  ];
  var NAME_RULE = /\s(v\d+(\.\d+)?|\d+\.\d+)$|\b(wrapped|staked|staking)\b|^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
  function bucketOf(p, onWatch, floor) {
    var c = p.category || '';
    if (onWatch) return 'watch';
    if (c === 'CEX') return 'cex';
    if (!isPreToken(p)) return p.mcap_usd > 0 ? 'peer' : 'token';
    if (/^(Canonical )?Bridge$/.test(c)) return 'bridge';
    if (/^(Liquid Staking|Liquid Restaking|Restaked BTC)$/.test(c)) return 'staked';
    if (NAME_RULE.test(p.name)) return 'name';
    return p.tvl_usd < floor ? 'early' : 'offlist';
  }
  /** Places every protocol and throws unless the buckets sum to the snapshot exactly, each slug once. */
  function buildLedger(snap, watch) {
    var n = {}, of = {};
    LEDGER.forEach(function (b) { n[b[0]] = 0; });
    snap.protocols.forEach(function (p) {
      if (of[p.slug]) throw new Error('ledger: ' + p.slug + ' twice');
      of[p.slug] = bucketOf(p, watch[p.slug], snap.floor_usd);
      n[of[p.slug]]++;
    });
    var buckets = LEDGER.map(function (b) { return { key: b[0], group: b[1], label: b[2], n: n[b[0]] }; });
    var total = sum(buckets, 'n');
    if (total !== snap.protocols.length) throw new Error('ledger: ' + total + ' placed of ' + snap.protocols.length);
    return { total: total, of: of, buckets: buckets };
  }

  // ------------------------------------------------------------------ peer multiple
  /** Least-squares slopes of y on the columns of X; centring absorbs the intercept. */
  function olsSlopes(X, y) {
    var k = X.length ? X[0].length : 0, my = mean(y), mx = [], A = [], i, j, c;
    for (j = 0; j < k; j++) { mx[j] = mean(X.map(function (r) { return r[j]; })); A[j] = []; for (c = 0; c <= k; c++) A[j][c] = 0; }
    X.forEach(function (r, n) {
      for (i = 0; i < k; i++) {
        for (j = 0; j < k; j++) A[i][j] += (r[i] - mx[i]) * (r[j] - mx[j]);
        A[i][k] += (r[i] - mx[i]) * (y[n] - my);
      }
    });
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) if (j !== i) { var f = A[j][i] / A[i][i]; for (c = i; c <= k; c++) A[j][c] -= f * A[i][c]; }
    return A.map(function (r, i) { return r[k] / r[i]; });
  }

  /** ln(mcap / TVL) = family level + b x (ln TVL - mean ln TVL) + c x ln(1 + 7-day change, clipped).
      b and c are least squares over the training peers; a family's level is its median after them, shrunk
      toward the all-peer median with weight n / (n + k), where k = (within-family spread / between-family
      spread)^2, both median absolute deviations. `on` names the terms in use; one left out stays at 0. */
  function fitMultiple(train, on) {
    var g7 = train.map(function (q) { return q.ch7 === null ? 0 : q.ch7; });
    var f = { on: on, lt0: mean(train.map(function (q) { return q.lt; })), lo: quantile(g7, ASSUME.growth_tail), hi: quantile(g7, 1 - ASSUME.growth_tail), b: 0, c: 0, k: 0, levels: {} };
    function growthX(ch7) { return Math.log(1 + clamp(ch7 === null ? 0 : ch7, f.lo, f.hi) / 100); }
    var cols = ['size', 'growth'].filter(function (t) { return on[t]; });
    var beta = olsSlopes(train.map(function (q) { return cols.map(function (t) { return t === 'size' ? q.lt - f.lt0 : growthX(q.ch7); }); }), train.map(function (q) { return q.lr; }));
    cols.forEach(function (t, i) { f[t === 'size' ? 'b' : 'c'] = beta[i]; });
    f.sizeLn = function (tvl) { return f.b * (Math.log(tvl) - f.lt0); };
    f.growthLn = function (ch7) { return f.c ? f.c * growthX(ch7) : 0; };
    var rest = train.map(function (q) { return q.lr - f.sizeLn(q.tvl) - f.growthLn(q.ch7); });
    f.global = median(rest);
    if (on.family) {
      var by = {};
      train.forEach(function (q, i) { (by[q.fam] = by[q.fam] || []).push(rest[i]); });
      var fams = Object.keys(by), meds = fams.map(function (k) { return median(by[k]); }), mid = median(meds);
      var within = median([].concat.apply([], fams.map(function (k, i) { return by[k].map(function (x) { return Math.abs(x - meds[i]); }); })));
      var between = median(meds.map(function (m) { return Math.abs(m - mid); }));
      f.k = Math.pow(within / Math.max(between, 1e-6), 2);
      fams.forEach(function (k, i) { var w = by[k].length / (by[k].length + f.k); f.levels[k] = w * meds[i] + (1 - w) * f.global; });
    }
    f.levelLn = function (fam) { return f.levels[fam] === undefined ? f.global : f.levels[fam]; };
    f.lnMultiple = function (q) { return f.levelLn(q.fam) + f.sizeLn(q.tvl) + f.growthLn(q.ch7); };
    return f;
  }

  // ------------------------------------------------------------------ launch odds
  /** Launch curve: the share of protocols that trade a token, by age since DefiLlama listed them, made
      non-decreasing (pooled adjacent violators), one knot per pooled block. A tokenless protocol's
      12-month odds are the share of its still-tokenless cohort that launches over the next 365 days. */
  function fitLaunchCurve(items) {
    var bins = ASSUME.age_bins, pts = [], blocks = [];
    for (var i = 0; i + 1 < bins.length; i++) {
      var inBin = items.filter(function (d) { return d.age >= bins[i] && d.age < bins[i + 1]; });
      if (inBin.length) pts.push({ n: inBin.length, raw: sum(inBin, 'tok') / inBin.length, age: sum(inBin, 'age') / inBin.length });
    }
    pts.forEach(function (p, i) {
      blocks.push({ from: i, to: i, n: p.n, v: p.raw });
      while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) {
        var b = blocks.pop(), a = blocks.pop();
        blocks.push({ from: a.from, to: b.to, n: a.n + b.n, v: (a.v * a.n + b.v * b.n) / (a.n + b.n) });
      }
    });
    var knots = blocks.map(function (b) {
      var ageSum = 0;
      pts.slice(b.from, b.to + 1).forEach(function (p) { p.share = b.v; ageSum += p.age * p.n; });
      return { age: ageSum / b.n, share: b.v, n: b.n };
    });
    var oldest = pts[pts.length - 1].age;
    function share(a) {
      if (a <= knots[0].age) return knots[0].share;
      for (var j = 1; j < knots.length; j++) {
        if (a <= knots[j].age) return knots[j - 1].share + (a - knots[j - 1].age) / (knots[j].age - knots[j - 1].age) * (knots[j].share - knots[j - 1].share);
      }
      return knots[knots.length - 1].share;
    }
    function odds(age) {
      var a = age === null ? oldest : age, f0 = share(a), f1 = share(a + ASSUME.odds_horizon_days);
      return Math.max(ASSUME.odds_floor, f0 >= 1 ? 0 : (f1 - f0) / (1 - f0));
    }
    return { points: pts, knots: knots, oldest: oldest, share: share, odds: odds };
  }
  function fitConstantShare(items) { var s = sum(items, 'tok') / items.length; return { share: function () { return s; } }; }

  // ------------------------------------------------------------------ two held-out tests, term by term
  function byListing(x, y) {
    var a = x.listed || '', b = y.listed || '';
    return a < b ? -1 : a > b ? 1 : x.slug < y.slug ? -1 : 1;
  }
  /** Mean held-out loss of a fitting rule: [A] leave-one-out; [B] items sorted by listing date (undated
      first), cut into five blocks, each predicted by a fit on the other four: older eras predict newer. */
  function heldOut(items, fit, loss) {
    var n = items.length, K = ASSUME.date_blocks, a = 0, b = 0, order = items.slice().sort(byListing);
    items.forEach(function (q, i) { a += loss(fit(items.filter(function (_, j) { return j !== i; })), q); });
    for (var blk = 0; blk < K; blk++) {
      var inBlk = function (_, r) { return Math.floor(r * K / n) === blk; };
      var model = fit(order.filter(function (q, r) { return !inBlk(q, r); }));
      order.filter(inBlk).forEach(function (q) { b += loss(model, q); });
    }
    return [a / n, b / n];
  }
  function lnError(f, q) { return Math.abs(q.lr - f.lnMultiple(q)); }
  function logLoss(f, d) { var p = clamp(f.share(d.age), 1e-3, 1 - 1e-3); return -Math.log(d.tok ? p : 1 - p); }

  var CANDIDATES = [
    ['family', 'Family level', function (f) { return 'k = ' + f.k.toFixed(1) + ', ' + Object.keys(f.levels).length + ' family medians'; }],
    ['size', 'Size elasticity', function (f) { return 'b = ' + f.b.toFixed(3) + ': mcap grows as TVL^' + (1 + f.b).toFixed(2); }],
    ['growth', '7-day growth', function (f) { return 'c = ' + f.c.toFixed(2) + ' on 7d clipped to ' + f.lo.toFixed(0) + '%..+' + f.hi.toFixed(1) + '%'; }],
  ];
  /** Forward selection: each candidate joins the multiple only if it lowers the held-out error on both
      tests against the terms kept before it; then the age curve is tested against one constant share. */
  function selectTerms(peers, dated) {
    var on = {}, card = [];
    CANDIDATES.forEach(function (t) {
      var was = on, now = Object.assign({}, on);
      now[t[0]] = true;
      var e0 = heldOut(peers, function (tr) { return fitMultiple(tr, was); }, lnError);
      var e1 = heldOut(peers, function (tr) { return fitMultiple(tr, now); }, lnError);
      var kept = e1[0] < e0[0] && e1[1] < e0[1];
      card.push({ key: t[0], term: t[1], part: 'peer multiple', param: t[2](fitMultiple(peers, now)), metric: 'mean |ln error| of mcap', n: peers.length, loo: [e0[0], e1[0]], blocks: [e0[1], e1[1]], kept: kept });
      if (kept) on = now;
    });
    var final = fitMultiple(peers, on); // a kept term shows its parameter in the final fit, a dropped one in its trial
    CANDIDATES.forEach(function (t, i) { if (card[i].kept) card[i].param = t[2](final); });
    var c0 = heldOut(dated, fitConstantShare, logLoss), c1 = heldOut(dated, fitLaunchCurve, logLoss), curve = fitLaunchCurve(dated), ks = curve.knots;
    var rise = Math.round(ks[0].share * 100) + '% → ' + Math.round(ks[ks.length - 1].share * 100) + '% with a token';
    card.push({ key: 'age', term: 'Tokenless age', part: 'launch odds', param: rise + ', ' + ks.length + ' pooled knots over ' + curve.points.length + ' age cohorts', metric: 'log loss of token or not', n: dated.length,
      loo: [c0[0], c1[0]], blocks: [c0[1], c1[1]], kept: c1[0] < c0[0] && c1[1] < c0[1] });
    on.age = card[card.length - 1].kept;
    return { on: on, card: card };
  }

  // ------------------------------------------------------------------ farm plan
  function usd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e4) return '$' + Math.round(n / 1e3) + 'K';
    if (n >= 100) return '$' + Math.round(n).toLocaleString('en-US');
    if (n >= 1) return '$' + n.toFixed(2).replace(/\.00$/, '');
    return n >= 0.1 ? '$' + n.toFixed(2) : '$' + n.toFixed(3).replace(/0$/, '');
  }
  function riskRate(age) {
    var a = age === null ? Infinity : age;
    for (var i = 0; i < ASSUME.risk_per_year.length; i++) if (a < ASSUME.risk_per_year[i][0]) return ASSUME.risk_per_year[i][1];
    return ASSUME.risk_per_year[ASSUME.risk_per_year.length - 1][1];
  }

  /** The one action that qualifies a wallet, by category: [step, cost $, what the cost is, hands-on min, elapsed]. */
  function actionFor(r, T, weeks) {
    var c = r.category || '', n = r.name, ch = r.chain, g = r.gas, t = usd(T);
    if (r.family === 'lend') return ['Supply ' + t + ' of USDC to ' + n + ' on ' + ch + ', then borrow ' + usd(T * 0.2) + ' of another asset against it and keep the loan under 40% LTV: lending points usually weight borrowing.', g * 3 + T * 0.2 * 0.06 * r.hold / 365, '3 transactions + 6%/yr on the ' + usd(T * 0.2) + ' loan', 20];
    if (/Derivatives|Options|Synthetics|Prediction/.test(c)) return ['Deposit ' + usd(T / 2) + ' of USDC as margin on ' + n + ' (' + ch + ') and trade ' + usd(T * 5) + ' of volume a week at 1-2x in its most liquid market, closing each position the same day.', g * 2 + T * 5 * 0.0005 * weeks, '0.05% fees on ' + usd(T * 5) + ' a week + 2 transactions', 15 * weeks, '15 min a week'];
    if (r.family === 'trade') return ['Add ' + t + ' to ' + n + "'s deepest stablecoin or major-pair pool on " + ch + ' with a wide range, so it earns fees without weekly rebalancing.', g * 3, '3 transactions; fees earned offset any drift', 20];
    if (r.family === 'rwa') return ['Pass ' + n + "'s KYC, then mint or subscribe " + t + ' of its yield token on ' + ch + ' through its own app.', g * 2, '2 transactions; check any mint fee the issuer lists', 40, '1-3 days to clear KYC'];
    if (r.family === 'stake') return ['Stake ' + t + ' of the asset ' + n + ' accepts on ' + ch + ' and keep the receipt token in the same wallet: moving it can drop your points.', g * 2, '2 transactions', 15, 'unbonding wait at exit'];
    if (r.family === 'vault') return ['Deposit ' + t + ' of USDC into ' + n + "'s largest vault on " + ch + ' (its top-TVL strategy), opened from the app reached through DefiLlama, never from an ad or a DM.', g * 2, 'approve + deposit', 15];
    if (c === 'Chain') return ['Bridge ' + t + ' onto ' + n + ' through its official bridge and make five transactions across its two largest apps in the first week.', g * 7 + 3, 'bridge fee + 7 transactions', 45];
    return ['Use ' + n + "'s core product on " + ch + ' with ' + t + ': fund it, make one real transaction and keep a balance in it.', g * 3, '3 transactions', 20];
  }

  /** A row's farm plan: six steps, each with its cost in dollars and its hands-on minutes, then the sums:
      all-in cost, hours, expected airdrop, net value (airdrop - cost) and net per hour, which set the verdict. */
  function farmPlan(r) {
    var T = ASSUME.ticket_usd, weeks = Math.round(r.hold / 7), g = r.gas, risk = T * riskRate(r.age) * r.hold / 365;
    var steps = [
      ['Fund a fresh wallet on ' + r.chain + ' (the cheapest of ' + r.name + "'s main chains, ~" + usd(g) + ' a transaction) with the ' + usd(T) + ' ticket; keep its seed offline and use it for nothing else.', ASSUME.withdraw_fee_usd + g, 'withdrawal fee + 1 transaction', 10],
      actionFor(r, T, weeks),
      ['Once a week open ' + r.name + "'s points page from its own app, keep the position above any minimum and make one qualifying action (top-up, claim or roll).", g * weeks, weeks + ' transactions', 5 * weeks, '5 min a week'],
      ['Hold ' + r.hold + ' days (' + weeks + ' weekly snapshots, a typical points season); the peers give it ' + Math.round(r.odds * 100) + '% odds of a token within 12 months.', risk, 'expected smart-contract loss at ' + riskRate(r.age) * 100 + '%/yr', 0, r.hold + ' days'],
      ['Withdraw at day ' + r.hold + ', or at once if TVL falls 25% in a week, the contracts pause, or a claim page appears off ' + r.name + "'s own domain.", g * 2, '2 transactions', 10],
      ['If a token is announced, claim only from the domain you farmed on, then set its fully diluted value against this board\'s ' + usd(r.value_if_launched) + ' value-if-launched.', g, '1 transaction', 15, 'launch day'],
    ].map(function (s) { return { text: s[0], usd: s[1], what: s[2], min: s[3], when: s[4] || '' }; });
    var cost = sum(steps, 'usd'), hours = sum(steps, 'min') / 60, expected = T * r.multiple * r.odds * ASSUME.community_share;
    var net = expected - cost, perHour = net / hours;
    var verdict = net <= 0 ? 'Watch' : perHour >= ASSUME.hourly_bar_usd ? 'Farm' : 'Probe';
    return { steps: steps, cost: cost, risk: risk, hours: hours, expected: expected, net: net, per_hour: perHour, verdict: verdict };
  }

  // ------------------------------------------------------------------ the radar
  /** The whole radar from one snapshot: ledger, terms selected, peers fitted, every board row scored, ranked. */
  function scoreSnapshot(snap) {
    var asOf = snap.as_of, watch = {}, peers = [], dated = [], rows = [];
    snap.watchlist.forEach(function (s) { watch[s] = true; });
    var ledger = buildLedger(snap, watch);
    snap.protocols.forEach(function (p) {
      var k = ledger.of[p.slug], age = ageDays(asOf, p.listed_at);
      if (k === 'peer') peers.push({ slug: p.slug, name: p.name, fam: familyOf(p.category), category: p.category, tvl: p.tvl_usd, mcap: p.mcap_usd, ch7: p.change_7d, listed: p.listed_at, lr: Math.log(p.mcap_usd / p.tvl_usd), lt: Math.log(p.tvl_usd) });
      if (k !== 'cex' && age !== null) dated.push({ slug: p.slug, listed: p.listed_at, age: age, tok: isPreToken(p) ? 0 : 1 });
    });
    var sel = selectTerms(peers, dated), fit = fitMultiple(peers, sel.on), curve = fitLaunchCurve(dated);
    var flatOdds = median(dated.filter(function (d) { return !d.tok; }).map(function (d) { return curve.odds(d.age); }));
    snap.protocols.forEach(function (p) {
      var list = ledger.of[p.slug];
      if (list !== 'watch' && list !== 'early' && list !== 'offlist') return;
      var age = ageDays(asOf, p.listed_at), fam = familyOf(p.category);
      // farm on the cheapest of the first three chains DefiLlama lists (its largest), never a stray one
      var chain = (p.chains.length ? p.chains : ['Ethereum']).slice(0, 3).sort(function (a, b) { return gasOf(a) - gasOf(b); })[0];
      var r = { slug: p.slug, name: p.name, category: p.category, family: fam, chains: p.chains, chain: chain, gas: gasOf(chain), list: list,
        tvl: p.tvl_usd, ch7: p.change_7d, listed: p.listed_at, age: age, hold: age !== null && age < 180 ? 120 : 90,
        terms: { family: Math.exp(fit.levelLn(fam)), size: Math.exp(fit.sizeLn(p.tvl_usd)), growth: Math.exp(fit.growthLn(p.change_7d)) } };
      r.multiple = r.terms.family * r.terms.size * r.terms.growth;
      r.odds = sel.on.age ? curve.odds(age) : flatOdds;
      r.value_if_launched = Math.round(r.tvl * r.multiple);
      r.implied = Math.max(1, Math.round(r.tvl * r.multiple * r.odds));
      r.plan = farmPlan(r);
      rows.push(r);
    });
    rows.sort(function (a, b) { return b.implied - a.implied || (a.slug < b.slug ? -1 : 1); });
    rows.forEach(function (r, i) { r.rank = i + 1; });
    var live = ledger.buckets.filter(function (b) { return b.group === 'live'; });
    return { as_of: asOf, source: snap.source, floor: snap.floor_usd, assume: ASSUME, ledger: ledger, card: sel.card, on: sel.on, fit: fit, curve: curve, peers: peers, rows: rows,
      counts: { protocols: snap.protocols.length, watchlist: snap.watchlist.length, live: sum(live, 'n'), peers: peers.length, dated: dated.length } };
  }

  return { scoreSnapshot: scoreSnapshot, familyOf: familyOf, FAMILIES: FAMILIES, ASSUME: ASSUME, usd: usd, isPreToken: isPreToken };
});
