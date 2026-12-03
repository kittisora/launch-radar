/* Launch Radar v5 model, run by main.ts and again by the page; no protocol is scored by name. implied value
   = TVL × peer multiple (fitMultiple) × 12-month launch odds (fitOdds); bookFor plans a capital budget. */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RadarModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /** What the snapshot cannot fit, stated once. */
  const ASSUME = {
    walk_blocks: 5, // test B: listing-date blocks
    growth_tail: 0.05, // 7d clipped at the 5th/95th percentiles
    cat_prior: 10, // weight of the prior in a category's token share
    bootstrap: 200,
    seed: 20261114,
    odds_floor: 0.03,
    drop_share: 0.1, // of a launch's value, paid to depositors pro rata
    ticket_usd: 5000,
    book_usd: 25000, // a farming book's capital
    hourly_bar_usd: 25, // Farm at this net per hands-on hour; Probe while net > 0
    withdraw_fee_usd: 1,
    tbill_per_year: 0.04, // yield the ticket forgoes
    risk_per_year: [[365, 0.05], [1095, 0.03], [Infinity, 0.015]], // contract loss by age in days
  };

  /** Category -> family: the peer group whose traded tokens price a pre-token protocol. */
  const FAMILIES = {
    lend: ['Lending & CDP', 'Lending|CDP|CDP Manager|Uncollateralized Lending|Collateral Markets|Collateral Management|Interest Rate Derivatives'],
    trade: ['Trading', 'Dexs|Liquidity Manager|Derivatives|Options|Synthetics|Prediction Market|OTC Marketplace|NFT Marketplace|Launchpad'],
    vault: ['Vaults & yield', 'Risk Curators|Onchain Capital Allocator|Yield|Yield Aggregator|Basis Trading|Leveraged Farming|Farm|Indexes|Options Vault|CeDeFi|Governance Incentives|Token Locker'],
    rwa: ['RWA & stables', 'RWA|Stablecoin Wrapper|Dual-Token Stablecoin|Stablecoin Issuer|Algo-Stables|Reserve Currency'],
    stake: ['Staking', 'Liquid Staking|Staking Pool|Restaking|Liquid Restaking|Restaked BTC|Anchor BTC|Decentralized BTC'],
    infra: ['Networks & other', ''],
  };
  const CAT_FAMILY = {};
  for (const f in FAMILIES) FAMILIES[f][1].split('|').forEach((c) => { if (c) CAT_FAMILY[c] = f; });
  const familyOf = (category) => CAT_FAMILY[category] || 'infra';

  /** One DeFi transaction's typical cost per chain, USD (Nov 2026 fees); any other chain $0.25. */
  const GAS = {};
  [[2.5, 'Ethereum'], [2, 'Bitcoin'], [1.2, 'Tron'], [0.05, 'Binance|Avalanche|Arbitrum|Linea|Scroll|zkSync Era|Starknet|Hemi'],
    [0.03, 'Base|Optimism|Mantle|Blast|Ink|Unichain|Katana|Robinhood Chain|World Chain|Plume Mainnet|Berachain|CORE'],
    [0.02, 'Polygon|Hyperliquid L1|Monad|Sonic|Arc|Flare|Kava|Noble'], [0.01, 'Solana|Sui|Aptos|Sei|Plasma|Stable|Tempo|Celo'],
    [0.001, 'Ripple|Stellar|Algorand']].forEach(([usd, chains]) => chains.split('|').forEach((c) => { GAS[c] = usd; }));
  const gasOf = (chain) => (GAS[chain] === undefined ? 0.25 : GAS[chain]);

  const isPreToken = (p) => p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const sum = (xs, key) => xs.reduce((s, x) => s + x[key], 0);
  function quantile(xs, q) {
    const s = xs.slice().sort((a, b) => a - b), i = q * (s.length - 1), lo = Math.floor(i);
    return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
  }
  const median = (xs) => quantile(xs, 0.5);
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const sigmoid = (z) => 1 / (1 + Math.exp(-z));
  const without = (xs, i) => xs.filter((_, j) => j !== i);
  const ageDays = (asOf, listed) => (listed ? Math.max(0, Math.floor((Date.parse(asOf) - Date.parse(listed)) / 864e5)) : null);
  /** A noise control: an FNV-1a hash of the slug under a seed, in [-0.5, 0.5); it carries no information. */
  function noiseOf(slug, seed) {
    let h = 2166136261 ^ Math.imul(seed, 0x9e3779b1);
    for (let i = 0; i < slug.length; i++) { h ^= slug.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) / 4294967296 - 0.5;
  }
  /** Seeded mulberry32: every run draws the same bootstrap samples. */
  function rng(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** Solves A x = b by Gauss-Jordan; A is small and positive definite. */
  function solve(A, b) {
    const k = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let c = i; c <= k; c++) M[j][c] -= f * M[i][c]; }
    return M.map((r, i) => r[k] / r[i]);
  }

  // --- ledger: every protocol, once
  /** Buckets in the order tried; the first that applies wins. */
  const LEDGER = [
    ['watch', 'board', 'Watchlist'], ['early', 'board', 'Early, under floor'], ['offlist', 'board', 'Off-list, over floor'],
    ['peer', 'live', 'Priced peers'], ['token', 'live', 'No market cap'],
    ['cex', 'aside', 'CEX'], ['bridge', 'aside', 'Bridge'], ['staked', 'aside', 'Liquid staking'], ['name', 'aside', 'Wrapped/staked/vN name'], ['kin', 'aside', 'Kin of a traded token'],
  ];
  const NAME_RULE = /\s(v\d+(\.\d+)?|\d+\.\d+)$|\b(wrapped|staked|staking)\b|^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
  const ASIDE_CAT = /^(CEX|Bridge|Canonical Bridge|Liquid Staking|Liquid Restaking|Restaked BTC)$/;
  /** The house rule's category and name exclusions, applied alike to tokened and tokenless protocols. */
  const comparable = (p) => !ASIDE_CAT.test(p.category || '') && !NAME_RULE.test(p.name);
  const stem = (name) => (name.toLowerCase().match(/^[a-z0-9]{3,}/) || [null])[0];
  /** Kin: no token, but its name's first word is a traded protocol's ("GMX Solana"): it would pay in that token. */
  function kinOf(protocols) {
    const traded = {}, kin = {};
    for (const p of protocols) if (stem(p.name) && !isPreToken(p)) traded[stem(p.name)] = traded[stem(p.name)] || p.name;
    for (const p of protocols) if (isPreToken(p) && traded[stem(p.name)]) kin[p.slug] = traded[stem(p.name)];
    return kin;
  }
  function bucketOf(p, onWatch, kin, floor) {
    const c = p.category || '';
    if (onWatch) return 'watch';
    if (c === 'CEX') return 'cex';
    if (!isPreToken(p)) return p.mcap_usd > 0 ? 'peer' : 'token';
    if (/^(Canonical )?Bridge$/.test(c)) return 'bridge';
    if (ASIDE_CAT.test(c)) return 'staked';
    if (NAME_RULE.test(p.name)) return 'name';
    if (kin[p.slug]) return 'kin';
    return p.tvl_usd < floor ? 'early' : 'offlist';
  }
  /** Places every protocol, throwing unless the buckets sum to the snapshot. */
  function buildLedger(snap, watch) {
    const n = {}, of = {}, group = {}, kin = kinOf(snap.protocols);
    LEDGER.forEach(([key, g]) => { n[key] = 0; group[key] = g; });
    for (const p of snap.protocols) {
      if (of[p.slug]) throw new Error('ledger: ' + p.slug + ' twice');
      n[(of[p.slug] = bucketOf(p, watch[p.slug], kin, snap.floor_usd))]++;
    }
    const buckets = LEDGER.map(([key, g, label]) => ({ key, group: g, label, n: n[key] })), total = sum(buckets, 'n');
    if (total !== snap.protocols.length) throw new Error('ledger: ' + total + ' placed of ' + snap.protocols.length);
    const big = snap.protocols.filter((p) => isPreToken(p) && group[of[p.slug]] === 'aside').sort((a, b) => b.tvl_usd - a.tvl_usd).slice(0, 6);
    return { total, of, kin, buckets, big };
  }

  // --- candidate terms
  /** A training set's centre: mean ln TVL, the 7-day clip, median age, and per category [tokens, protocols]. */
  function centre(train) {
    const g = train.map((q) => q.ch7 || 0), ages = train.filter((q) => q.age !== null).map((q) => q.age), cat = {};
    for (const q of train) { const c = (cat[q.category] = cat[q.category] || [0, 0]); c[0] += q.tok; c[1]++; }
    return { lt0: mean(train.map((q) => q.lt)), lo: quantile(g, ASSUME.growth_tail), hi: quantile(g, 1 - ASSUME.growth_tail), amed: ages.length ? median(ages) : 365,
      cat, base: mean(train.map((q) => q.tok)), own: new Set(train.map((q) => q.slug)) };
  }
  const TERMS = ['size', 'growth', 'age', 'cat', 'control1', 'control2', 'control3'];
  /** Term t for q at age a days: size = centred ln TVL; growth = ln(1 + clipped 7d); age = years listed; cat =
      logit of its category's shrunk token share, counted without q itself. */
  function column(t, f, q, a) {
    if (t === 'size') return q.lt - f.lt0;
    if (t === 'growth') return Math.log(1 + clamp(q.ch7 || 0, f.lo, f.hi) / 100);
    if (t === 'age') return (a === null ? f.amed : a) / 365;
    if (t === 'cat') {
      const [tok, n] = f.cat[q.category] || [0, 0], self = f.own.has(q.slug) ? 1 : 0, s = (tok - self * q.tok + ASSUME.cat_prior * f.base) / (n - self + ASSUME.cat_prior);
      return Math.log(s / (1 - s));
    }
    return noiseOf(q.slug, +t.slice(7));
  }

  // --- peer multiple
  /** Least-squares slopes of y on the columns of X; centring absorbs the intercept. */
  function olsSlopes(X, y) {
    const k = X.length ? X[0].length : 0, my = mean(y), mx = [], A = [], b = [];
    for (let j = 0; j < k; j++) { mx[j] = mean(X.map((r) => r[j])); A[j] = new Array(k).fill(0); b[j] = 0; }
    X.forEach((r, n) => {
      for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) A[i][j] += (r[i] - mx[i]) * (r[j] - mx[j]); b[i] += (r[i] - mx[i]) * (y[n] - my); }
    });
    return solve(A, b);
  }
  /** ln(mcap / TVL) = family level + least-squares slopes of the terms in use. A family's level is its median
      after the slopes, shrunk to the all-peer median by n / (n + k), k = (within / between spread)^2. */
  function fitMultiple(train, on) {
    const f = centre(train), cols = TERMS.filter((t) => on[t]);
    const b = olsSlopes(train.map((q) => cols.map((t) => column(t, f, q, q.age))), train.map((q) => q.lr));
    Object.assign(f, { beta: {}, levels: {}, k: 0 });
    cols.forEach((t, i) => { f.beta[t] = b[i]; });
    f.termLn = (t, q) => (f.beta[t] ? f.beta[t] * column(t, f, q, q.age) : 0);
    const slopes = (q) => cols.reduce((s, t) => s + f.termLn(t, q), 0), rest = train.map((q) => q.lr - slopes(q));
    f.global = median(rest);
    if (on.family) {
      const by = {};
      train.forEach((q, i) => { (by[q.family] = by[q.family] || []).push(rest[i]); });
      const fams = Object.keys(by), meds = fams.map((k) => median(by[k])), mid = median(meds);
      const within = median(fams.flatMap((k, i) => by[k].map((x) => Math.abs(x - meds[i]))));
      f.k = (within / Math.max(median(meds.map((m) => Math.abs(m - mid))), 1e-6)) ** 2;
      fams.forEach((k, i) => { const w = by[k].length / (by[k].length + f.k); f.levels[k] = w * meds[i] + (1 - w) * f.global; });
    }
    f.levelLn = (fam) => (f.levels[fam] === undefined ? f.global : f.levels[fam]);
    f.lnMultiple = (q) => f.levelLn(q.family) + slopes(q);
    return f;
  }

  // --- launch odds
  /** P(token on record) = logistic(intercept + Σ δ × term) by Newton-Raphson (no term: the base rate). A
      tokenless protocol's 12-month odds are (P(age + 1y) − P(age)) ÷ (1 − P(age)), floor 3%. */
  function fitOdds(train, on) {
    const f = centre(train), cols = TERMS.filter((t) => on[t]), k = cols.length + 1;
    const xs = (q, a) => [1, ...cols.map((t) => column(t, f, q, a))], X = train.map((q) => xs(q, q.age));
    let d = new Array(k).fill(0);
    for (let it = 0; it < 40; it++) {
      const g = new Array(k).fill(0), H = d.map((_, i) => d.map((_, j) => (i === j ? 1e-4 : 0)));
      X.forEach((x, n) => {
        const p = sigmoid(x.reduce((z, v, i) => z + d[i] * v, 0)), w = p * (1 - p);
        for (let i = 0; i < k; i++) { g[i] += (p - train[n].tok) * x[i]; for (let j = 0; j < k; j++) H[i][j] += w * x[i] * x[j]; }
      });
      const step = solve(H, g);
      d = d.map((v, i) => v - step[i]);
      if (Math.max(...step.map(Math.abs)) < 1e-9) break;
    }
    Object.assign(f, { delta: {}, b0: d[0] });
    cols.forEach((t, i) => { f.delta[t] = d[i + 1]; });
    f.p = (q, a) => sigmoid(xs(q, a).reduce((z, v, i) => z + d[i] * v, 0));
    f.share = (q) => f.p(q, q.age);
    // P(token within `days`)
    f.within = (q, days) => {
      const a = q.age === null ? f.amed : q.age, p0 = f.p(q, a);
      return (f.p(q, a + days) - p0) / (1 - p0);
    };
    f.odds = (q) => Math.max(ASSUME.odds_floor, f.within(q, 365));
    return f;
  }

  // --- two held-out tests, term by term
  const byListing = (x, y) => ((x.listed || '0000-00-00') + x.slug < (y.listed || '0000-00-00') + y.slug ? -1 : 1);
  /** Walk-forward folds: by listing date (undated first) in ASSUME.walk_blocks blocks; each block from the
      second on is predicted by a fit on the older blocks only. */
  function walk(items) {
    const order = items.slice().sort(byListing), cut = (b) => Math.floor((b * items.length) / ASSUME.walk_blocks), folds = [];
    for (let b = 1; b < ASSUME.walk_blocks; b++) folds.push({ train: order.slice(0, cut(b)), test: order.slice(cut(b), cut(b + 1)) });
    return folds;
  }
  /** Mean held-out loss: [A] leave-one-out, [B] walk-forward; every parameter is refitted per training set. */
  function heldOut(items, fit, loss) {
    let a = 0, b = 0, nb = 0;
    items.forEach((q, i) => { a += loss(fit(without(items, i)), q); });
    for (const fold of walk(items)) { const m = fit(fold.train); for (const q of fold.test) { b += loss(m, q); nb++; } }
    return [a / items.length, b / nb];
  }
  const lnError = (f, q) => Math.abs(q.lr - f.lnMultiple(q));
  const logLoss = (f, q) => { const p = clamp(f.share(q), 1e-3, 1 - 1e-3); return -Math.log(q.tok ? p : 1 - p); };

  /** Tried in one fixed order, the bounty's terms first and three noise controls last. */
  const CONTROLS = [1, 2, 3].map((i) => ['control' + i, 'Control ' + i + ': slug hash']);
  const CANDIDATES = {
    multiple: [['family', 'Family level'], ['growth', '7-day growth'], ['size', 'Size, ln TVL'], ['age', 'Years listed'], ...CONTROLS],
    odds: [['age', 'Tokenless age'], ['growth', '7-day growth'], ['size', 'Size, ln TVL'], ['cat', 'Category token share'], ...CONTROLS],
  };
  /** One fitted term in words. */
  function paramOf(part, key, f) {
    if (key === 'family') return 'k = ' + f.k.toFixed(1) + ', ' + Object.keys(f.levels).length + ' family medians';
    const v = part === 'odds' ? f.delta[key] : f.beta[key], clip = key === 'growth' ? ', 7d clipped ' + f.lo.toFixed(0) + '%…+' + f.hi.toFixed(1) + '%' : '';
    if (part === 'odds') return 'δ = ' + v.toFixed(2) + ' on the logit' + clip;
    return key === 'size' ? 'b = ' + v.toFixed(3) + ': mcap grows as TVL^' + (1 + v).toFixed(2) : 'slope ' + v.toFixed(2) + clip;
  }
  /** Forward selection: a candidate joins only if it lowers both held-out errors of the terms kept before it.
      The first error has no term: one flat multiple, or the base rate. */
  function selectTerms(part, items, fit, loss) {
    let on = {}, was = heldOut(items, (tr) => fit(tr, on), loss);
    const card = [], flat = was;
    for (const [key, term] of CANDIDATES[part]) {
      const now = { ...on, [key]: true }, e = heldOut(items, (tr) => fit(tr, now), loss), kept = e[0] < was[0] && e[1] < was[1];
      card.push({ part, key, term, n: items.length, loo: [was[0], e[0]], walk: [was[1], e[1]], kept, trial: fit(items, now) });
      if (kept) { on = now; was = e; }
    }
    const final = fit(items, on);
    for (const c of card) { c.param = paramOf(part, c.key, c.kept ? final : c.trial); delete c.trial; }
    return { on, card, flat, err: was, fit: final };
  }

  // --- the printed range, and the yardsticks it is read against
  /** Signed held-out misses of ln(mcap ÷ TVL): [A] leave-one-out; [B] each newer block by the older blocks. */
  function misses(peers, on) {
    const B = [];
    for (const fold of walk(peers)) { const f = fitMultiple(fold.train, on); for (const q of fold.test) B.push(q.lr - f.lnMultiple(q)); }
    return [peers.map((q, i) => q.lr - fitMultiple(without(peers, i), on).lnMultiple(q)), B];
  }
  const typical = (ms) => Math.exp(median(ms.map(Math.abs)));
  /** The kit starter's fixed formula read as a multiple, scored on the same caps; it fits nothing. */
  function starterLn(q) {
    const g = clamp(q.ch7 || 0, -60, 120), a = q.age === null ? 365 : Math.min(q.age, 1095);
    return Math.log(0.25 * (1 + g / 200) * (0.6 + (0.4 * a) / 1095));
  }
  const BANDS = [[0.25, 0.75], [0.1, 0.9]];
  /** Does the printed range hold on caps it never saw? Each peer's miss against the band of the others'. */
  const rangeHolds = (miss) => BANDS.map(([lo, hi]) => miss.filter((e, i) => e >= quantile(without(miss, i), lo) && e <= quantile(without(miss, i), hi)).length / miss.length);
  /** By years listed: the share of comparable protocols with a token, and their mean leave-one-out odds. */
  function calibration(dated, on) {
    const p = dated.map((q, i) => fitOdds(without(dated, i), on).share(q));
    return [[0, 0.5], [0.5, 1], [1, 2], [2, 3], [3, 99]].map(([from, to]) => {
      const ix = dated.map((q, i) => i).filter((i) => dated[i].age >= from * 365 && dated[i].age < to * 365);
      return { from, to, n: ix.length, share: mean(ix.map((i) => dated[i].tok)), p: mean(ix.map((i) => p[i])) };
    });
  }
  /** Refits on resampled data: each kept term's s.e. and sign, and each row's P5–P95 rank. */
  function bootstrap(peers, dated, on, rows, full) {
    const draw = rng(ASSUME.seed), ranks = rows.map(() => []), draws = {}, stats = {};
    const pick = (xs) => xs.map(() => xs[Math.floor(draw() * xs.length)]);
    const note = (part, coef) => { for (const t in coef) (draws[part + '.' + t] = draws[part + '.' + t] || []).push(coef[t]); };
    for (let b = 0; b < ASSUME.bootstrap; b++) {
      const fm = fitMultiple(pick(peers), on.multiple), fo = fitOdds(pick(dated), on.odds);
      note('multiple', fm.beta);
      note('odds', fo.delta);
      rows.map((r, i) => ({ i, v: r.tvl * Math.exp(fm.lnMultiple(r)) * fo.odds(r) })).sort((x, y) => y.v - x.v).forEach((x, k) => ranks[x.i].push(k + 1));
    }
    for (const k in draws) {
      const xs = draws[k], m = mean(xs);
      stats[k] = { se: Math.sqrt(mean(xs.map((x) => (x - m) ** 2))), holds: xs.filter((x) => x * full[k] > 0).length / xs.length };
    }
    rows.forEach((r, i) => { r.rank_range = [0.05, 0.95].map((p) => Math.round(quantile(ranks[i], p))); });
    return { n: ASSUME.bootstrap, stats };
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
  const riskRate = (age) => ASSUME.risk_per_year.find(([days]) => (age === null ? Infinity : age) < days)?.[1] ?? 0.015;

  /** The one action that qualifies a wallet, by category: [step, cost $, what it pays for, hands-on min, when]. */
  function actionFor(r, T, weeks) {
    const c = r.category || '', n = r.name, ch = r.chain, g = r.gas, t = usd(T);
    if (r.family === 'lend') return [`Supply ${t} of USDC to ${n} on ${ch}, borrow ${usd(T * 0.2)} against it and keep the loan under 40% LTV: lending points weight borrowing.`, g * 3 + (T * 0.2 * 0.06 * r.hold) / 365, `3 transactions + 6%/yr on the loan`, 20, 'day 0'];
    if (/Derivatives|Options|Synthetics|Prediction/.test(c)) return [`Deposit ${usd(T / 2)} of USDC as margin on ${n} (${ch}) and trade ${usd(T * 5)} a week at 1-2x in its most liquid market, closing each position the same day.`, g * 2 + T * 5 * 0.0005 * weeks, `0.05% fees on ${usd(T * 5)} a week`, 15 * weeks, 'weekly, 15 min'];
    if (r.family === 'trade') return [`Add ${t} to ${n}'s deepest stablecoin or major-pair pool on ${ch} with a wide range, so it earns fees without rebalancing.`, g * 3, '3 transactions; fees offset drift', 20, 'day 0'];
    if (r.family === 'rwa') return [`Pass ${n}'s KYC, then mint or subscribe ${t} of its yield token on ${ch} in its own app.`, g * 2, '2 transactions; check the mint fee', 40, 'day 0-3, KYC'];
    if (r.family === 'stake') return [`Stake ${t} of the asset ${n} accepts on ${ch}; keep the receipt token in this wallet, as moving it can drop points.`, g * 2, '2 transactions', 15, 'day 0'];
    if (r.family === 'vault') return [`Deposit ${t} of USDC into ${n}'s largest vault on ${ch}, opened from the app DefiLlama links, never an ad or a DM.`, g * 2, 'approve + deposit', 15, 'day 0'];
    if (c === 'Chain') return [`Bridge ${t} onto ${n} by its official bridge and make five transactions across its two largest apps.`, g * 7 + 3, 'bridge fee + 7 transactions', 45, 'week 1'];
    return [`Use ${n}'s core product on ${ch} with ${t}: fund it, make one real transaction and keep a balance.`, g * 3, '3 transactions', 20, 'day 0'];
  }
  /** A row's six steps for a ticket of T dollars, each costed in dollars and hands-on minutes. */
  function stepsFor(r, T) {
    const weeks = Math.round(r.hold / 7), g = r.gas, risk = riskRate(r.age);
    return [
      [`Fund a fresh wallet on ${r.chain} (${r.name}'s cheapest main chain, ~${usd(g)} a transaction) with the ${usd(T)} ticket; keep its seed offline.`, ASSUME.withdraw_fee_usd + g, 'withdrawal fee + 1 transaction', 10, 'day 0'],
      actionFor(r, T, weeks),
      [`Once a week open ${r.name}'s points page from its own app, keep the position above any minimum and make one qualifying action.`, g * weeks, weeks + ' transactions', 5 * weeks, 'weekly, 5 min'],
      [`Hold ${r.hold} days (${weeks} weekly snapshots, a typical points season); the model gives ${Math.round(r.odds * 100)}% odds of a token within 12 months.`, (T * (risk + ASSUME.tbill_per_year) * r.hold) / 365, `contract loss at ${risk * 100}%/yr + T-bill yield forgone at ${ASSUME.tbill_per_year * 100}%/yr`, 0, 'day 1-' + r.hold],
      [`Withdraw at day ${r.hold}, or at once if TVL falls 25% in a week, the contracts pause, or a claim page appears off ${r.name}'s domain.`, g * 2, '2 transactions', 10, 'day ' + r.hold],
      [`If a token is announced, claim only on the domain you farmed, then set its fully diluted value against this board's ${usd(r.value_if_launched)} value if launched.`, g, '1 transaction', 15, 'launch day'],
    ].map(([text, cost, what, min, when]) => ({ text, usd: cost, what, min, when }));
  }
  /** A row's costed verdict at ticket T and drop share s: airdrop = T × multiple × odds × s, net value and net per
      hands-on hour set the verdict. Costs are a + b·T, so the plan pays from a ticket of a ÷ (multiple × odds ×
      s − b), and at T it breaks even at odds of cost ÷ (T × multiple × s). */
  function farmPlan(r, T, s = ASSUME.drop_share) {
    const steps = stepsFor(r, T), cost = sum(steps, 'usd'), fixed = sum(stepsFor(r, 0), 'usd'), hours = sum(steps, 'min') / 60;
    const expected = T * r.multiple * r.odds * s, net = expected - cost, edge = r.multiple * r.odds * s - (cost - fixed) / T, yr = r.hold / 365;
    return { ticket: T, share: s, steps, cost, hours, expected, net, per_hour: net / hours, risk: T * riskRate(r.age) * yr, tbill: T * ASSUME.tbill_per_year * yr,
      verdict: net <= 0 ? 'Watch' : net / hours >= ASSUME.hourly_bar_usd ? 'Farm' : 'Probe', min_ticket: edge > 0 ? fixed / edge : null, breakeven_odds: cost / (T * r.multiple * s) };
  }

  // --- a farming book
  const phaseOf = (s, hold) => (/weekly/.test(s.when) ? 'weekly' : s.when === 'launch day' ? 'claim' : s.when === 'day ' + hold ? 'exit' : s.min ? 'start' : 'carry');
  /** Plans that pay, best net per hour first, while the capital lasts; a launch pays ticket × multiple × drop
      share, and the payoff is read over all 2^n outcomes [value, chance, launches], launches independent. */
  function bookFor(rows, capital) {
    const picks = [], phase = Object.fromEntries(['start', 'weekly', 'carry', 'exit', 'claim'].map((k) => [k, { usd: 0, min: 0, n: 0 }]));
    let used = 0, outcomes = [[0, 1, 0]];
    for (const r of rows.slice().sort((a, b) => b.plan.per_hour - a.plan.per_hour)) {
      if (r.plan.net > 0 && used + r.plan.ticket <= capital) { picks.push(r); used += r.plan.ticket; }
    }
    for (const r of picks) {
      for (const s of r.plan.steps) {
        const ph = phase[phaseOf(s, r.hold)];
        ph.usd += s.usd;
        ph.n++;
        ph.min += /weekly/.test(s.when) ? s.min / Math.round(r.hold / 7) : s.min;
      }
      const win = r.plan.ticket * r.multiple * r.plan.share;
      outcomes = outcomes.flatMap(([v, p, k]) => [[v, p * (1 - r.odds), k], [v + win, p * r.odds, k + 1]]);
    }
    const cost = sum(picks.map((r) => r.plan), 'cost'), expected = sum(picks.map((r) => r.plan), 'expected');
    // by how many of the picks launch: its chance and the mean net
    const launched = [0, ...picks].map(() => ({ p: 0, v: 0 }));
    for (const [v, p, k] of outcomes) { launched[k].p += p; launched[k].v += p * v; }
    outcomes.sort((a, b) => a[0] - b[0]);
    const at = (q) => { let c = 0; for (const [v, p] of outcomes) if ((c += p) >= q - 1e-12) return v - cost; return 0; };
    return { capital: used, picks, cost, expected, net: expected - cost, hours: sum(picks.map((r) => r.plan), 'hours'), phase,
      launched: launched.map((l) => ({ p: l.p, net: l.v / l.p - cost })), p10: at(0.1), median: at(0.5), p90: at(0.9), lose: outcomes.filter(([v]) => v < cost).reduce((s, [, p]) => s + p, 0), none: outcomes[0][1] };
  }

  // --- the radar
  function itemOf(p, asOf, list) {
    return { slug: p.slug, name: p.name, category: p.category, family: familyOf(p.category), chains: p.chains, list, tvl: p.tvl_usd, lt: Math.log(p.tvl_usd),
      ch7: p.change_7d, listed: p.listed_at, age: ageDays(asOf, p.listed_at), mcap: p.mcap_usd, lr: p.mcap_usd > 0 ? Math.log(p.mcap_usd / p.tvl_usd) : null, tok: isPreToken(p) ? 0 : 1 };
  }
  /** The whole radar from one snapshot: ledger, terms, yardsticks, every pre-token row ranked, bootstrap. */
  function scoreSnapshot(snap) {
    const watch = Object.fromEntries(snap.watchlist.map((s) => [s, true])), ledger = buildLedger(snap, watch), peers = [], dated = [], rows = [];
    const items = snap.protocols.map((p) => {
      const q = itemOf(p, snap.as_of, ledger.of[p.slug]);
      if (q.list === 'peer') peers.push(q);
      if (q.age !== null && comparable(p)) dated.push(q);
      return q;
    });
    const mult = selectTerms('multiple', peers, fitMultiple, lnError), odd = selectTerms('odds', dated, fitOdds, logLoss), fit = mult.fit;
    const miss = misses(peers, mult.on), flat = misses(peers, {});
    const range = { q: [0.1, 0.25, 0.75, 0.9].map((p) => quantile(miss[0], p)), typical: miss.map(typical), flat: flat.map(typical),
      starter: typical(peers.map((q) => q.lr - starterLn(q))), holds: rangeHolds(miss[0]),
      points: peers.map((q, i) => ({ name: q.name, mcap: q.mcap, fit: q.mcap / Math.exp(miss[0][i]) })) };
    const scores = { calibration: calibration(dated, odd.on) };
    for (const q of items) {
      if (!['watch', 'early', 'offlist'].includes(q.list)) continue;
      // farm on the cheapest of the three chains DefiLlama lists first, its largest
      const chain = (q.chains.length ? q.chains : ['Ethereum']).slice(0, 3).sort((a, b) => gasOf(a) - gasOf(b))[0], terms = {};
      for (const t of ['family', 'growth', 'size', 'age']) terms[t] = Math.exp(t === 'family' ? fit.levelLn(q.family) : fit.termLn(t, q));
      const r = { ...q, chain, gas: gasOf(chain), hold: q.age !== null && q.age < 180 ? 120 : 90, kin: ledger.kin[q.slug] || null, terms, multiple: Math.exp(fit.lnMultiple(q)) };
      r.odds = odd.fit.odds(q);
      r.value_if_launched = Math.round(r.tvl * r.multiple);
      r.implied = Math.max(1, Math.round(r.tvl * r.multiple * r.odds));
      r.range = [1, 2].map((i) => Math.round(r.implied * Math.exp(range.q[i])));
      r.plan = farmPlan(r, ASSUME.ticket_usd);
      rows.push(r);
    }
    rows.sort((a, b) => b.implied - a.implied || (a.slug < b.slug ? -1 : 1)).forEach((r, i) => { r.rank = i + 1; });
    const full = {};
    for (const t in fit.beta) full['multiple.' + t] = fit.beta[t];
    for (const t in odd.fit.delta) full['odds.' + t] = odd.fit.delta[t];
    const boot = bootstrap(peers, dated, { multiple: mult.on, odds: odd.on }, rows, full);
    return { as_of: snap.as_of, source: snap.source, floor: snap.floor_usd, ledger, card: [...mult.card, ...odd.card], err: { multiple: [mult.flat, mult.err], odds: [odd.flat, odd.err] },
      fit, odds: odd.fit, range, scores, boot, peers, rows,
      counts: { protocols: snap.protocols.length, watchlist: snap.watchlist.length, peers: peers.length, dated: dated.length } };
  }

  return { scoreSnapshot, farmPlan, bookFor, FAMILIES, ASSUME, usd, isPreToken };
});
