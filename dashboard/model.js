/* Launch Radar v3 model. main.ts runs this file to write board.json and the page runs it again, so the board
   and the screen are one arithmetic. No protocol is scored by its name.
     implied value = TVL × peer multiple (fitMultiple) × 12-month launch odds (fitOdds)
   selectTerms keeps a term only if it lowers the held-out error on BOTH tests (heldOut); a dropped term is ×1. */
(function (root, make) {
  var api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RadarModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** What the snapshot cannot fit, stated once. */
  var ASSUME = {
    date_blocks: 5, // test B: items sorted by listing date (undated first), cut into 5 blocks
    growth_tail: 0.05, // a week's change is clipped at the training items' 5th and 95th percentiles
    age_bins: [0, 90, 180, 365, 540, 730, 1095, 1460, 99999], // launch-curve cohorts, in days listed
    odds_horizon_days: 365, // launch odds are for the next twelve months
    odds_floor: 0.03, // no protocol's odds go below 3%: the oldest show no further launches, not proof of none
    community_share: 0.1, // share of a launch's value paid to depositors, pro rata to TVL
    ticket_usd: 5000, // the plan's default position; the page also prices $1K and $25K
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
  var GAS = { Ethereum: 2.5, Bitcoin: 2, Tron: 1.2, Binance: 0.05, Avalanche: 0.05, Polygon: 0.02, Arbitrum: 0.05, Base: 0.03, Optimism: 0.03,
    Linea: 0.05, Scroll: 0.05, 'zkSync Era': 0.05, Starknet: 0.05, Mantle: 0.03, Blast: 0.03, Ink: 0.03, Unichain: 0.03, Katana: 0.03,
    'Robinhood Chain': 0.03, 'World Chain': 0.03, 'Plume Mainnet': 0.03, Berachain: 0.03, CORE: 0.03, Hemi: 0.05, Solana: 0.01, Sui: 0.01,
    Aptos: 0.01, Sei: 0.01, Plasma: 0.01, Stable: 0.01, Tempo: 0.01, Celo: 0.01, 'Hyperliquid L1': 0.02, Monad: 0.02, Sonic: 0.02, Arc: 0.02,
    Flare: 0.02, Kava: 0.02, Noble: 0.02, Ripple: 0.001, Stellar: 0.001, Algorand: 0.001 };
  function gasOf(chain) { return GAS[chain] === undefined ? 0.25 : GAS[chain]; }

  function isPreToken(p) { return p.mcap_usd === null && p.gecko_id === null && p.symbol === null; }
  function mean(xs) { return xs.reduce(function (s, x) { return s + x; }, 0) / xs.length; }
  function sum(xs, key) { return xs.reduce(function (s, x) { return s + x[key]; }, 0); }
  function quantile(xs, q) {
    var s = xs.slice().sort(function (a, b) { return a - b; }), i = q * (s.length - 1), lo = Math.floor(i);
    return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
  }
  function median(xs) { return quantile(xs, 0.5); }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function sigmoid(z) { return 1 / (1 + Math.exp(-z)); }
  function ageDays(asOf, listed) {
    if (!listed) return null;
    return Math.max(0, Math.floor((Date.parse(asOf + 'T00:00:00Z') - Date.parse(listed + 'T00:00:00Z')) / 864e5));
  }
  /** The control term: an FNV-1a hash of the slug, in [-0.5, 0.5). It carries no information about a protocol. */
  function noiseOf(slug) {
    var h = 2166136261;
    for (var i = 0; i < slug.length; i++) { h ^= slug.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) / 4294967296 - 0.5;
  }
  /** Solves A x = b by Gauss-Jordan elimination; A is small and symmetric positive definite here. */
  function solve(A, b) {
    var k = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); }), i, j, c, f;
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) if (j !== i) { f = M[j][i] / M[i][i]; for (c = i; c <= k; c++) M[j][c] -= f * M[i][c]; }
    return M.map(function (r, i) { return r[k] / r[i]; });
  }

  // --- ledger: every protocol, once
  /** Buckets in the order tried; the first that applies wins. The house's rule sorts protocols, never scores one. */
  var LEDGER = [
    ['watch', 'board', 'Watchlist'], ['early', 'board', 'Early, under floor'], ['offlist', 'board', 'Off-list, over floor'],
    ['peer', 'live', 'Priced peers'], ['token', 'live', 'No market cap'],
    ['cex', 'aside', 'CEX'], ['bridge', 'aside', 'Bridge'], ['staked', 'aside', 'Liquid staking'], ['name', 'aside', 'Wrapped/staked/vN name'],
  ];
  var NAME_RULE = /\s(v\d+(\.\d+)?|\d+\.\d+)$|\b(wrapped|staked|staking)\b|^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
  var ASIDE_CAT = /^(CEX|Bridge|Canonical Bridge|Liquid Staking|Liquid Restaking|Restaked BTC)$/;
  /** The house rule's exclusions by category and name, applied alike to tokened and tokenless protocols. */
  function comparable(p) { return !ASIDE_CAT.test(p.category || '') && !NAME_RULE.test(p.name); }
  function bucketOf(p, onWatch, floor) {
    var c = p.category || '';
    if (onWatch) return 'watch';
    if (c === 'CEX') return 'cex';
    if (!isPreToken(p)) return p.mcap_usd > 0 ? 'peer' : 'token';
    if (/^(Canonical )?Bridge$/.test(c)) return 'bridge';
    if (ASIDE_CAT.test(c)) return 'staked';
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

  // --- candidate terms
  /** A training set's centre: mean ln TVL, and the clip for a week's change (its 5th..95th percentiles). */
  function centre(train) {
    var g = train.map(function (q) { return q.ch7 === null ? 0 : q.ch7; });
    return { lt0: mean(train.map(function (q) { return q.lt; })), lo: quantile(g, ASSUME.growth_tail), hi: quantile(g, 1 - ASSUME.growth_tail) };
  }
  var TERMS = ['size', 'growth', 'control'];
  /** A candidate term for one protocol: size is ln TVL about the centre, growth ln(1 + clipped 7d), control the hash. */
  function column(t, f, q) {
    if (t === 'size') return q.lt - f.lt0;
    if (t === 'growth') return Math.log(1 + clamp(q.ch7 === null ? 0 : q.ch7, f.lo, f.hi) / 100);
    return noiseOf(q.slug);
  }

  // --- peer multiple
  /** Least-squares slopes of y on the columns of X; centring absorbs the intercept. */
  function olsSlopes(X, y) {
    var k = X.length ? X[0].length : 0, my = mean(y), mx = [], A = [], b = [], i, j;
    for (j = 0; j < k; j++) { mx[j] = mean(X.map(function (r) { return r[j]; })); A[j] = new Array(k).fill(0); b[j] = 0; }
    X.forEach(function (r, n) {
      for (i = 0; i < k; i++) { for (j = 0; j < k; j++) A[i][j] += (r[i] - mx[i]) * (r[j] - mx[j]); b[i] += (r[i] - mx[i]) * (y[n] - my); }
    });
    return solve(A, b);
  }
  /** ln(mcap / TVL) = family level + the slopes of the terms in use. The slopes are least squares over the
      training peers; a family's level is its median after them, shrunk toward the all-peer median with weight
      n / (n + k), k = (within-family spread / between-family spread)^2, both median absolute deviations. */
  function fitMultiple(train, on) {
    var f = centre(train), cols = TERMS.filter(function (t) { return on[t]; });
    var b = olsSlopes(train.map(function (q) { return cols.map(function (t) { return column(t, f, q); }); }), train.map(function (q) { return q.lr; }));
    f.on = on; f.beta = {}; f.levels = {}; f.k = 0;
    cols.forEach(function (t, i) { f.beta[t] = b[i]; });
    f.termLn = function (t, q) { return f.beta[t] ? f.beta[t] * column(t, f, q) : 0; };
    function slopes(q) { return f.termLn('size', q) + f.termLn('growth', q) + f.termLn('control', q); }
    var rest = train.map(function (q) { return q.lr - slopes(q); });
    f.global = median(rest);
    if (on.family) {
      var by = {};
      train.forEach(function (q, i) { (by[q.family] = by[q.family] || []).push(rest[i]); });
      var fams = Object.keys(by), meds = fams.map(function (k) { return median(by[k]); }), mid = median(meds);
      var within = median([].concat.apply([], fams.map(function (k, i) { return by[k].map(function (x) { return Math.abs(x - meds[i]); }); })));
      var between = median(meds.map(function (m) { return Math.abs(m - mid); }));
      f.k = Math.pow(within / Math.max(between, 1e-6), 2);
      fams.forEach(function (k, i) { var w = by[k].length / (by[k].length + f.k); f.levels[k] = w * meds[i] + (1 - w) * f.global; });
    }
    f.levelLn = function (fam) { return f.levels[fam] === undefined ? f.global : f.levels[fam]; };
    f.lnMultiple = function (q) { return f.levelLn(q.family) + slopes(q); };
    return f;
  }

  // --- launch odds
  /** Launch curve: the share of protocols that trade a token, by age since DefiLlama listed them, made
      non-decreasing (pooled adjacent violators), one knot per pooled block, linear between knots. */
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
      pts.slice(b.from, b.to + 1).forEach(function (p) { ageSum += p.age * p.n; });
      return { age: ageSum / b.n, share: b.v, n: b.n };
    });
    function share(a) {
      if (a <= knots[0].age) return knots[0].share;
      for (var j = 1; j < knots.length; j++) {
        if (a <= knots[j].age) return knots[j - 1].share + (a - knots[j - 1].age) / (knots[j].age - knots[j - 1].age) * (knots[j].share - knots[j - 1].share);
      }
      return knots[knots.length - 1].share;
    }
    return { points: pts, knots: knots, oldest: pts[pts.length - 1].age, share: share };
  }
  /** P(token on record | age, terms) = logistic(logit(age-curve share) + Σ δ × term), the δ fitted by
      Newton-Raphson on log loss with the curve held fixed (a constant share when age is not in use). A tokenless
      protocol's 12-month odds are (P(age + 365) − P(age)) ÷ (1 − P(age)) at its own size and growth, floor 3%. */
  function fitOdds(train, on) {
    var f = centre(train), cols = TERMS.filter(function (t) { return on[t]; }), k = cols.length, d = cols.map(function () { return 0; });
    var tok = sum(train, 'tok') / train.length;
    var curve = on.age ? fitLaunchCurve(train) : { oldest: 0, share: function () { return tok; } };
    function base(a) { var s = clamp(curve.share(a), 0.02, 0.98); return Math.log(s / (1 - s)); }
    function xs(q) { return cols.map(function (t) { return column(t, f, q); }); }
    var X = train.map(xs), B = train.map(function (q) { return base(q.age); });
    for (var it = 0; it < 30 && k; it++) {
      var g = new Array(k).fill(0), H = cols.map(function (_, i) { var r = new Array(k).fill(0); r[i] = 1e-6; return r; });
      for (var n = 0; n < X.length; n++) {
        var z = B[n], x = X[n], i, j;
        for (i = 0; i < k; i++) z += d[i] * x[i];
        var p = sigmoid(z), w = p * (1 - p);
        for (i = 0; i < k; i++) { g[i] += (p - train[n].tok) * x[i]; for (j = 0; j < k; j++) H[i][j] += w * x[i] * x[j]; }
      }
      var step = solve(H, g);
      d = d.map(function (v, i) { return v - step[i]; });
      if (Math.max.apply(null, step.map(Math.abs)) < 1e-10) break;
    }
    f.on = on; f.curve = curve; f.delta = {};
    cols.forEach(function (t, i) { f.delta[t] = d[i]; });
    f.p = function (q, a) { var z = base(a); xs(q).forEach(function (v, i) { z += d[i] * v; }); return sigmoid(z); };
    f.share = function (q) { return f.p(q, q.age); };
    f.odds = function (q) {
      var a = q.age === null ? curve.oldest : q.age, p0 = f.p(q, a), p1 = f.p(q, a + ASSUME.odds_horizon_days);
      return Math.max(ASSUME.odds_floor, (p1 - p0) / (1 - p0));
    };
    return f;
  }

  // --- two held-out tests, term by term
  function byListing(x, y) {
    var a = x.listed || '', b = y.listed || '';
    return a < b ? -1 : a > b ? 1 : x.slug < y.slug ? -1 : 1;
  }
  /** Rows of a date block: items sorted by listing date (undated first) and cut into ASSUME.date_blocks. */
  function blocksOf(items) {
    var n = items.length, K = ASSUME.date_blocks, order = items.slice().sort(byListing);
    return Array.from({ length: K }, function (_, b) {
      return { test: order.filter(function (_, r) { return Math.floor(r * K / n) === b; }), train: order.filter(function (_, r) { return Math.floor(r * K / n) !== b; }) };
    });
  }
  /** Mean held-out loss of a fitting rule: [A] leave-one-out; [B] each date block predicted by a fit on the
      other four, so older eras predict newer ones. Every parameter is refitted inside each training set. */
  function heldOut(items, fit, loss) {
    var a = 0, b = 0;
    items.forEach(function (q, i) { a += loss(fit(items.filter(function (_, j) { return j !== i; })), q); });
    blocksOf(items).forEach(function (blk) { var m = fit(blk.train); blk.test.forEach(function (q) { b += loss(m, q); }); });
    return [a / items.length, b / items.length];
  }
  function lnError(f, q) { return Math.abs(q.lr - f.lnMultiple(q)); }
  function logLoss(f, q) { var p = clamp(f.share(q), 1e-3, 1 - 1e-3); return -Math.log(q.tok ? p : 1 - p); }

  /** Tried in one fixed order: the part's base term, then 7-day growth and size as the bounty names them,
      then the control, which must fail. */
  var CANDIDATES = {
    multiple: [['family', 'Family level'], ['growth', '7-day growth'], ['size', 'Size, ln TVL'], ['control', 'Control: slug hash']],
    odds: [['age', 'Tokenless age'], ['growth', '7-day growth'], ['size', 'Size, ln TVL'], ['control', 'Control: slug hash']],
  };
  /** One fitted term in words, for the model card and board.json. */
  function paramOf(part, key, f) {
    var ks = part === 'odds' && f.curve.knots, clip = key === 'growth' ? ', 7d clipped ' + f.lo.toFixed(0) + '%…+' + f.hi.toFixed(1) + '%' : '';
    if (key === 'age') return Math.round(ks[0].share * 100) + '% → ' + Math.round(ks[ks.length - 1].share * 100) + '% with a token, ' + ks.length + ' knots';
    if (key === 'family') return 'k = ' + f.k.toFixed(1) + ', ' + Object.keys(f.levels).length + ' family medians';
    if (part === 'odds') return 'δ = ' + f.delta[key].toFixed(2) + ' on the logit' + clip;
    return key === 'size' ? 'b = ' + f.beta.size.toFixed(3) + ': mcap grows as TVL^' + (1 + f.beta.size).toFixed(2) : 'slope ' + f.beta[key].toFixed(2) + clip;
  }
  /** Forward selection for one part: each candidate joins only if it lowers the held-out error on both tests
      against the terms kept before it. err[0] is the part with no term: one flat multiple, or the base rate. */
  function selectTerms(part, items, fit, loss) {
    var on = {}, was = heldOut(items, function (tr) { return fit(tr, on); }, loss), card = [], flat = was;
    CANDIDATES[part].forEach(function (t) {
      var now = Object.assign({}, on);
      now[t[0]] = true;
      var e = heldOut(items, function (tr) { return fit(tr, now); }, loss), kept = e[0] < was[0] && e[1] < was[1];
      card.push({ part: part, key: t[0], term: t[1], n: items.length, loo: [was[0], e[0]], blocks: [was[1], e[1]], kept: kept, trial: fit(items, now) });
      if (kept) { on = now; was = e; }
    });
    var final = fit(items, on);
    card.forEach(function (c) { c.param = paramOf(part, c.key, c.kept ? final : c.trial); delete c.trial; });
    return { on: on, card: card, flat: flat, err: was, fit: final };
  }

  // --- the printed range
  /** Signed held-out misses of ln(mcap ÷ TVL): each peer predicted by a fit made without it. */
  function looMiss(items, on) {
    return items.map(function (q, i) { return q.lr - fitMultiple(items.filter(function (_, j) { return j !== i; }), on).lnMultiple(q); });
  }
  var BANDS = [[0.25, 0.75], [0.1, 0.9]];
  /** Does the printed range hold on caps it never saw? [A] each peer against the band of the others' held-out
      misses; [B] each date block against the band from the other four. P25–P75 should hold ~50%, P10–P90 ~80%. */
  function rangeHolds(peers, on, miss) {
    function inside(e, ms, b) { return e >= quantile(ms, b[0]) && e <= quantile(ms, b[1]); }
    var A = BANDS.map(function (b) { return miss.filter(function (e, i) { return inside(e, miss.filter(function (_, j) { return j !== i; }), b); }).length / peers.length; });
    var hit = [0, 0];
    blocksOf(peers).forEach(function (blk) {
      var ms = looMiss(blk.train, on), f = fitMultiple(blk.train, on);
      blk.test.forEach(function (q) { BANDS.forEach(function (b, i) { if (inside(q.lr - f.lnMultiple(q), ms, b)) hit[i]++; }); });
    });
    return { loo: A, blocks: hit.map(function (h) { return h / peers.length; }) };
  }

  // --- farm plan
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

  /** A row's farm plan for a ticket of T dollars: six steps, each costed in dollars and hands-on minutes, then
      all-in cost, expected airdrop, net value and net per hour, which set the verdict. */
  function farmPlan(r, T) {
    var weeks = Math.round(r.hold / 7), g = r.gas, risk = T * riskRate(r.age) * r.hold / 365;
    var steps = [
      ['Fund a fresh wallet on ' + r.chain + ' (the cheapest of ' + r.name + "'s main chains, ~" + usd(g) + ' a transaction) with the ' + usd(T) + ' ticket; keep its seed offline and use it for nothing else.', ASSUME.withdraw_fee_usd + g, 'withdrawal fee + 1 transaction', 10],
      actionFor(r, T, weeks),
      ['Once a week open ' + r.name + "'s points page from its own app, keep the position above any minimum and make one qualifying action (top-up, claim or roll).", g * weeks, weeks + ' transactions', 5 * weeks, '5 min a week'],
      ['Hold ' + r.hold + ' days (' + weeks + ' weekly snapshots, a typical points season); the model gives it ' + Math.round(r.odds * 100) + '% odds of a token within 12 months.', risk, 'expected smart-contract loss at ' + riskRate(r.age) * 100 + '%/yr', 0, r.hold + ' days'],
      ['Withdraw at day ' + r.hold + ', or at once if TVL falls 25% in a week, the contracts pause, or a claim page appears off ' + r.name + "'s own domain.", g * 2, '2 transactions', 10],
      ['If a token is announced, claim only from the domain you farmed on, then set its fully diluted value against this board\'s ' + usd(r.value_if_launched) + ' value-if-launched.', g, '1 transaction', 15, 'launch day'],
    ].map(function (s) { return { text: s[0], usd: s[1], what: s[2], min: s[3], when: s[4] || '' }; });
    var cost = sum(steps, 'usd'), hours = sum(steps, 'min') / 60, expected = T * r.multiple * r.odds * ASSUME.community_share;
    var net = expected - cost, perHour = net / hours;
    var verdict = net <= 0 ? 'Watch' : perHour >= ASSUME.hourly_bar_usd ? 'Farm' : 'Probe';
    return { ticket: T, steps: steps, cost: cost, risk: risk, hours: hours, expected: expected, net: net, per_hour: perHour, verdict: verdict };
  }

  // --- the radar
  /** One protocol as the fits read it. */
  function itemOf(p, asOf, list) {
    return { slug: p.slug, name: p.name, category: p.category, family: familyOf(p.category), chains: p.chains, list: list, tvl: p.tvl_usd, lt: Math.log(p.tvl_usd),
      ch7: p.change_7d, listed: p.listed_at, age: ageDays(asOf, p.listed_at), mcap: p.mcap_usd, lr: p.mcap_usd > 0 ? Math.log(p.mcap_usd / p.tvl_usd) : null, tok: isPreToken(p) ? 0 : 1 };
  }
  /** The whole radar from one snapshot: ledger, terms selected, fits, the range check, every row scored, ranked. */
  function scoreSnapshot(snap) {
    var watch = {}, peers = [], dated = [], rows = [];
    snap.watchlist.forEach(function (s) { watch[s] = true; });
    var ledger = buildLedger(snap, watch);
    var items = snap.protocols.map(function (p) {
      var q = itemOf(p, snap.as_of, ledger.of[p.slug]);
      if (q.list === 'peer') peers.push(q);
      if (q.age !== null && comparable(p)) dated.push(q);
      return q;
    });
    var mult = selectTerms('multiple', peers, fitMultiple, lnError), odd = selectTerms('odds', dated, fitOdds, logLoss), fit = mult.fit;
    // the odds built up one kept term at a time, so the detail view can show what each one did
    var keys = odd.card.filter(function (c) { return c.kept; }).map(function (c) { return c.key; });
    var ladder = keys.map(function (k, i) { var on = {}; keys.slice(0, i + 1).forEach(function (x) { on[x] = true; }); return { key: k, fit: i === keys.length - 1 ? odd.fit : fitOdds(dated, on) }; });
    var miss = looMiss(peers, mult.on), flatMiss = looMiss(peers, {});
    var range = { q: [0.1, 0.25, 0.75, 0.9].map(function (p) { return quantile(miss, p); }), typical: Math.exp(median(miss.map(Math.abs))),
      flat: Math.exp(median(flatMiss.map(Math.abs))), holds: rangeHolds(peers, mult.on, miss) };
    items.forEach(function (q) {
      if (q.list !== 'watch' && q.list !== 'early' && q.list !== 'offlist') return;
      // farm on the cheapest of the first three chains DefiLlama lists (its largest), never a stray one
      var chain = (q.chains.length ? q.chains : ['Ethereum']).slice(0, 3).sort(function (a, b) { return gasOf(a) - gasOf(b); })[0];
      var r = Object.assign({}, q, { chain: chain, gas: gasOf(chain), hold: q.age !== null && q.age < 180 ? 120 : 90,
        terms: { family: Math.exp(fit.levelLn(q.family)), size: Math.exp(fit.termLn('size', q)), growth: Math.exp(fit.termLn('growth', q)) } });
      r.multiple = Math.exp(fit.lnMultiple(q));
      r.ladder = ladder.map(function (l) { return l.fit.odds(q); });
      r.odds = odd.fit.odds(q);
      r.value_if_launched = Math.round(r.tvl * r.multiple);
      r.implied = Math.max(1, Math.round(r.tvl * r.multiple * r.odds));
      r.range = [Math.round(r.implied * Math.exp(range.q[1])), Math.round(r.implied * Math.exp(range.q[2]))];
      r.plan = farmPlan(r, ASSUME.ticket_usd);
      rows.push(r);
    });
    rows.sort(function (a, b) { return b.implied - a.implied || (a.slug < b.slug ? -1 : 1); });
    rows.forEach(function (r, i) { r.rank = i + 1; });
    var live = ledger.buckets.filter(function (b) { return b.group === 'live'; });
    return { as_of: snap.as_of, source: snap.source, floor: snap.floor_usd, assume: ASSUME, ledger: ledger, card: mult.card.concat(odd.card),
      on: { multiple: mult.on, odds: odd.on }, err: { multiple: [mult.flat, mult.err], odds: [odd.flat, odd.err] }, fit: fit, odds: odd.fit, ladder: ladder,
      curve: odd.fit.curve, range: range, peers: peers, rows: rows,
      counts: { protocols: snap.protocols.length, watchlist: snap.watchlist.length, live: sum(live, 'n'), peers: peers.length, dated: dated.length } };
  }

  return { scoreSnapshot: scoreSnapshot, farmPlan: farmPlan, familyOf: familyOf, FAMILIES: FAMILIES, ASSUME: ASSUME, usd: usd, isPreToken: isPreToken };
});
