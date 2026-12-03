/* Launch Radar v5 page: reruns model.js on data.js, checks every row against board.json, then renders it. */
(() => {
  'use strict';
  const M = window.RadarModel, IN = window.RADAR_INPUT, BOARD = window.RADAR_BOARD || [], root = document.getElementById('app');
  if (!M || !IN) { root.textContent = 'data.js is missing: run main.ts first.'; return; }

  const R = M.scoreSnapshot(IN), rows = R.rows, usd = M.usd, A = M.ASSUME, FAM = M.FAMILIES, L = R.ledger, G = R.range;
  const bySlug = {}, card = {}, lists = { watch: 0, early: 0, offlist: 0 };
  rows.forEach((r) => { bySlug[r.slug] = r; lists[r.list]++; });
  R.card.forEach((c) => { card[c.part + '.' + c.key] = c; });
  const isControl = (c) => c.key.startsWith('control'), controls = R.card.filter(isControl), controlsKept = controls.filter((c) => c.kept).length;
  const terms = (part, keptOnly) => R.card.filter((c) => c.part === part && !isControl(c) && (c.kept || !keptOnly)).length;
  const signs = Math.min(...Object.values(R.boot.stats).map((s) => s.holds));
  // checked at the default ticket and drop share
  const matched = BOARD.filter(([slug, rank, implied, perHour]) => {
    const r = bySlug[slug];
    return r && r.rank === rank && r.implied === implied && Math.round(r.plan.per_hour * 100) / 100 === perHour;
  }).length;
  const total = rows.reduce((s, r) => s + r.implied, 0), boardTotal = BOARD.reduce((s, t) => s + t[2], 0);
  const watchCovered = IN.watchlist.filter((s) => bySlug[s]).length, tradedRanked = IN.protocols.filter((p) => bySlug[p.slug] && !M.isPreToken(p)).length;
  const monotone = rows.every((r, i) => !i || r.implied <= rows[i - 1].implied), ledgerSum = L.buckets.reduce((s, b) => s + b.n, 0);
  const LIST_NAME = { watch: 'Watchlist', early: 'Early', offlist: 'Off-list' };
  const GROUPS = { board: 'ranked on the board', live: 'trade a token, kept off', aside: 'set aside, never ranked' };

  const DEF = { q: '', list: 'all', fam: 'all', verdict: 'all', chain: 'all', ticket: '' + A.ticket_usd, share: '' + A.drop_share, cap: '' + A.book_usd, ev: '1', sort: 'rank', dir: 1, sel: '' };
  let S = { ...DEF }, priced = S.ticket + S.share;
  function readHash() {
    S = { ...DEF };
    new URLSearchParams(location.hash.slice(1)).forEach((v, k) => { if (k in S) S[k] = k === 'dir' ? +v || 1 : v; });
  }
  /** Reruns farmPlan on every row at the chosen ticket and drop share. */
  function reprice() {
    if (S.ticket + S.share !== priced) rows.forEach((r) => { r.plan = M.farmPlan(r, +S.ticket, +S.share); });
    priced = S.ticket + S.share;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';
  const chg = (x) => (x === null ? '<span class="sub">n/a</span>' : `<span class="${x >= 0 ? 'up' : 'down'}">${x > 0 ? '+' : ''}${x.toFixed(1)}%</span>`);
  const age = (d) => (d === null ? 'undated' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd');
  const signed = (n) => (n < 0 ? '−' : '') + usd(Math.abs(n));
  const hourly = (n) => (n < 0 ? '−$' : '$') + Math.abs(n).toFixed(Math.abs(n) < 9.95 ? 1 : 0) + '/h';
  const tag = (r) => `<span class="tag ${r.list}">${LIST_NAME[r.list]}</span>` + (r.kin ? `<span class="tag kin" title="${esc(r.kin)} records a token">kin</span>` : '');
  const pill = (v) => `<span class="pill ${v}">${v}</span>`;
  const keptTag = (c) => (c.kept ? '<span class="ok">Kept</span>' : `<span class="no">${isControl(c) ? 'Fails' : 'Dropped'}</span>`);
  const errs = ([was, now]) => `<b>${now.toFixed(3)}</b> <span class="${now < was ? 'up' : 'down'}">${now > was ? '+' : ''}${pct(now / was - 1, 1)}</span>`;
  const opts = (key, pairs) => `<select data-act="${key}" aria-label="${key}">${pairs.map(([v, label]) => `<option value="${esc(v)}"${S[key] === v ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
  const seg = (act, pairs) => `<div class="seg">${pairs.map(([v, label]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${S[act] === v}">${label}</button>`).join('')}</div>`;
  const verdicts = () => rows.reduce((v, r) => { v[r.plan.verdict]++; return v; }, { Farm: 0, Probe: 0, Watch: 0 });

  // --- board
  const KEYS = { rank: (r) => r.rank, name: (r) => r.name.toLowerCase(), tvl: (r) => r.tvl, ch7: (r) => r.ch7 ?? -1e9, age: (r) => r.age ?? 1e6,
    odds: (r) => r.odds, launch: (r) => r.value_if_launched, implied: (r) => r.implied, perhour: (r) => r.plan.per_hour };
  function filtered() {
    const q = S.q.trim().toLowerCase(), key = KEYS[S.sort] || KEYS.rank;
    return rows.filter((r) => (S.list === 'all' || r.list === S.list) && (S.fam === 'all' || r.family === S.fam) && (S.verdict === 'all' || r.plan.verdict === S.verdict) &&
      (S.chain === 'all' || r.chains.includes(S.chain)) && (!q || [r.name, r.slug, r.category, ...r.chains].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * S.dir; });
  }
  const chainCount = {};
  rows.forEach((r) => r.chains.forEach((c) => { chainCount[c] = (chainCount[c] || 0) + 1; }));
  const topChains = Object.keys(chainCount).sort((a, b) => chainCount[b] - chainCount[a] || (a < b ? -1 : 1)).slice(0, 16);

  function tiles(b) {
    const v = verdicts(), ll = R.err.odds;
    return '<section class="tiles">' + [
      ['Ranked, no token on record', rows.length, `${watchCovered}/${IN.watchlist.length} watchlist · ${lists.early} early · ${lists.offlist} off-list`],
      ['Value miss, walk-forward', `×${G.typical[1].toFixed(2)} <small>vs ×${G.flat[1].toFixed(2)} flat</small>`, `newer tokens' caps priced by older ones; leave-one-out ×${G.typical[0].toFixed(2)}; kit starter ×${G.starter.toFixed(2)}`],
      ['Is the printed range honest?', `${pct(G.holds[0])} · ${pct(G.holds[1])}`, `${R.counts.peers} held-out caps inside the printed P25–P75 · P10–P90 (stated 50% · 80%)`],
      ['Launch odds, log loss', `${ll[1][0].toFixed(3)} <small>vs ${ll[0][0].toFixed(3)} base</small>`, `leave-one-out on ${R.counts.dated} protocols; walk-forward ${ll[1][1].toFixed(3)} vs ${ll[0][1].toFixed(3)}`],
      ['Terms kept by both tests', `${terms('multiple', 1)} of ${terms('multiple')} · ${terms('odds', 1)} of ${terms('odds')}`, `value · odds; noise controls kept ${controlsKept} of ${controls.length}; signs hold in ${pct(signs)} of ${R.boot.n} refits`],
      [`Farming book, ${usd(+S.cap)}`, `${signed(b.net)} <small>net, ${b.picks.length} plans</small>`, `median ${signed(b.median)}; ${pct(b.lose)} chance of a loss; ${v.Farm} Farm · ${v.Probe} Probe plans of ${rows.length}`],
    ].map(([h, big, sub]) => `<div class="tile"><small>${h}</small><strong>${big}</strong><span>${sub}</span></div>`).join('') + '</section>';
  }

  /** Every protocol once, by bucket; then the largest kept off. */
  function ledgerCard() {
    const sums = {}, bar = L.buckets.map((b) => { sums[b.group] = (sums[b.group] || 0) + b.n; return `<i class="g-${b.group}" style="flex:${b.n}"></i>`; }).join('');
    const cols = Object.keys(GROUPS).map((g) => `<div><b class="t-${g}">${sums[g]}</b> ${GROUPS[g]}<div class="sub">${L.buckets.filter((b) => b.group === g)
      .map((b) => `<span${g === 'board' ? ` data-act="list" data-v="${b.key}"` : ''}>${b.label} <b>${b.n}</b></span>`).join(' · ')}</div></div>`).join('');
    const kin = IN.protocols.filter((p) => L.of[p.slug] === 'kin' || bySlug[p.slug]?.kin).map((p) => `${esc(p.name)} (${esc(L.kin[p.slug])})`);
    return `<div class="card ledger"><div><h3>Ledger: every protocol, in one bucket</h3><strong class="sum">${L.total} = ${sums.board} + ${sums.live} + ${sums.aside}` +
      ` <em class="${ledgerSum === IN.protocols.length ? 'ok">sum checked' : 'no">does not add up'}</em></strong><div class="lgbar">${bar}</div></div>${cols}` +
      `<p class="never"><b>Never ranked, however large:</b> ${L.big.map((p) => `${esc(p.name)} ${usd(p.tvl_usd)}`).join(' · ')}: no token on record, yet each is an exchange or wraps a traded token. ` +
      `<b>Kin of a traded token</b> (same first word): ${kin.join(', ')}; on the watchlist, flagged.</p></div>`;
  }

  /** One part's selectTerms, candidate by candidate, with both held-out errors. */
  function termTable(part, title, what) {
    const cs = R.card.filter((c) => c.part === part), bs = (c) => R.boot.stats[part + '.' + c.key];
    return `<div class="card"><h3>${title}</h3><p>${what}</p><table class="terms"><thead><tr><th class="l">Term, in the order tried</th><th>A: left out</th><th>B: walk-fwd</th><th></th></tr></thead><tbody>` +
      `<tr><td class="l sub">${part === 'odds' ? 'base rate' : 'one flat multiple'}</td><td>${cs[0].loo[0].toFixed(3)}</td><td>${cs[0].walk[0].toFixed(3)}</td><td class="sub">baseline</td></tr>` +
      cs.map((c) => `<tr${c.kept ? '' : ' class="dropped"'}><td class="l">+ ${c.term}<div class="sub">${esc(c.param)}${c.kept && bs(c) ? ` · ±${bs(c).se.toFixed(2)}, sign ${pct(bs(c).holds)}` : ''}</div></td>` +
        `<td>${errs(c.loo)}</td><td>${errs(c.walk)}</td><td>${keptTag(c)}</td></tr>`).join('') + '</tbody></table></div>';
  }

  /** Real cap vs held-out fit per traded token, log scales, with y = x and the P25–P75 band. */
  function scatter() {
    const W = 360, H = 190, P = 34, all = G.points.flatMap((p) => [p.mcap, p.fit]);
    const lo = Math.floor(Math.log10(Math.min(...all))), hi = Math.ceil(Math.log10(Math.max(...all))), at = (v) => (Math.log10(v) - lo) / (hi - lo);
    const x = (v) => (P + at(v) * (W - P - 14)).toFixed(1), y = (v) => (H - 16 - at(v) * (H - 24)).toFixed(1);
    const line = (q) => [lo, hi].map((d) => `${x(10 ** d)},${y(10 ** d * Math.exp(q))}`), label = (d) => '$' + ['1', '10', '100'][d % 3] + ['', 'K', 'M', 'B', 'T'][Math.floor(d / 3)];
    let axis = '';
    for (let d = lo; d <= hi; d++) axis += `<text x="${x(10 ** d)}" y="${H - 3}">${label(d)}</text><text x="${P - 4}" y="${+y(10 ** d) + 3}" class="r">${label(d)}</text>`;
    return `<svg class="scatter" viewBox="0 0 ${W} ${H}" role="img" aria-label="Held-out scatter"><clipPath id="plot"><rect x="${P}" y="4" width="${W - P - 4}" height="${H - 20}"/></clipPath>` +
      `<g clip-path="url(#plot)"><polygon class="band" points="${[...line(G.q[1]), ...line(G.q[2]).reverse()].join(' ')}"/><polyline class="diag" points="${line(0).join(' ')}"/>` +
      G.points.map((p) => `<circle cx="${x(p.fit)}" cy="${y(p.mcap)}" r="2.4"/>`).join('') + `</g>${axis}</svg>`;
  }

  /** Ledger, term tables, held-out scatter, the odds' record. */
  function evidence() {
    const record = R.scores.calibration.map((c) => `<tr><td class="l">${c.to > 50 ? c.from + ' or more' : c.from + '–' + c.to}</td><td>${c.n}</td><td>${pct(c.share)}</td><td><b>${pct(c.p)}</b></td></tr>`).join('');
    return `<section class="evidence">${ledgerCard()}` +
      termTable('multiple', 'Peer multiple · mean |ln miss| of traded caps', `A: each of ${R.counts.peers} tokens priced by a fit without it. B: each of ${A.walk_blocks - 1} newer listing-date blocks priced by the older ones only.`) +
      termTable('odds', 'Launch odds · log loss of token or not', `${R.counts.dated} protocols the house rule would admit, tokened or not; same two tests. ± = s.e. over ${R.boot.n} bootstrap refits.`) +
      `<div class="card"><h3>Held out: predicted vs real cap</h3>${scatter()}<p>${R.counts.peers} traded tokens, each priced by a fit without it; band = the P25–P75 range rows print.</p>` +
      `<h3>The record behind the odds</h3><table class="terms"><thead><tr><th class="l">Years listed</th><th>Protocols</th><th>With token</th><th>Model</th></tr></thead><tbody>${record}</tbody></table>` +
      '</div></section>';
  }

  /** The tokens that already trade, never ranked: each real cap against the cap a fit without it predicts. */
  function traded() {
    const t = R.peers.map((p, i) => [p, G.points[i].fit]).sort((a, b) => b[0].mcap - a[0].mcap);
    return `<section class="card traded"><h3>Traded tokens: ${t.length} priced peers, never ranked</h3><table class="terms"><thead><tr><th class="l">Token</th><th>TVL</th><th>Market cap</th><th>Cap ÷ TVL</th><th>Fit without it</th><th>Miss</th></tr></thead><tbody>` +
      t.map(([p, fit]) => `<tr><td class="l"><b>${esc(p.name)}</b> <span class="sub">${esc(p.category)}</span></td><td>${usd(p.tvl)}</td><td>${usd(p.mcap)}</td><td>${(p.mcap / p.tvl).toFixed(2)}×</td>` +
        `<td>${usd(fit)}</td><td>×${Math.exp(Math.abs(Math.log(fit / p.mcap))).toFixed(1)}</td></tr>`).join('') + '</tbody></table></section>';
  }

  /** bookFor on the rows shown, at the chosen capital: plans, schedule, payoff spread. */
  function bookView(b) {
    if (!b.picks.length) return '<p class="card">No plan pays among the rows shown.</p>';
    const P = b.phase, hold = [...new Set(b.picks.map((r) => r.hold))].join('/'), time = (m) => (m >= 90 ? (m / 60).toFixed(1) + ' h' : Math.round(m) + ' min');
    const sched = [['Day 0', `fund ${b.picks.length} wallets, deposit ${usd(b.capital)}`, P.start], ['Weekly', `${P.weekly.n} check-ins`, P.weekly, ' a week'],
      [`Day 1–${hold}`, 'hold: contract risk, T-bill forgone', P.carry], [`Day ${hold}`, 'withdraw', P.exit], ['Launch day', 'claim, per token', P.claim]]
      .map(([when, what, p, per = '']) => `<tr><td class="l"><b>${when}</b></td><td class="l">${what}</td><td>${p.min ? time(p.min) + per : '—'}</td><td>${usd(p.usd)}</td></tr>`).join('');
    const picks = b.picks.map((r) => `<tr data-slug="${esc(r.slug)}"><td class="l"><b>${esc(r.name)}</b> <span class="sub">${esc(r.chain)}</span></td><td>${hourly(r.plan.per_hour)}</td><td>${pct(r.odds)}</td><td>${signed(r.plan.net)}</td><td>${pill(r.plan.verdict)}</td></tr>`).join('');
    const out = [['Median', signed(b.median)], ['P10 · P90', signed(b.p10) + ' · ' + signed(b.p90)], ['Chance of loss', pct(b.lose, 1)], ['No token', pct(b.none, 1)], ['Expected net', signed(b.net)]];
    return `<section class="card book"><div><h3>Farming book: what ${usd(+S.cap)} buys</h3>${seg('cap', [['10000', '$10K'], ['25000', '$25K'], ['100000', '$100K']])}` +
      `<div class="eq">${out.map(([a, v]) => `<span><small>${a}</small><b>${v}</b></span>`).join('')}</div><p>Plans that pay among the ${b.from} shown, best net per hour first, one ${usd(+S.ticket)} ticket each` +
      `${b.capital < +S.cap ? `; ${usd(+S.cap - b.capital)} finds none` : ''}. A launch pays ticket × multiple × ${pct(+S.share)}; all ${2 ** b.picks.length} outcomes read, ` +
      `launches independent; ${b.hours.toFixed(1)} h hands-on.</p></div>` +
      `<table class="terms"><thead><tr><th class="l">When</th><th class="l">Across the book</th><th>Hands-on</th><th>Cost</th></tr></thead><tbody>${sched}</tbody></table>` +
      `<table class="terms"><thead><tr><th class="l">Plan</th><th>Net / h</th><th>Odds</th><th>Net</th><th></th></tr></thead><tbody>${picks}</tbody></table></section>`;
  }

  function boardView() {
    const list = filtered(), max = rows[0].implied, book = { ...M.bookFor(list, +S.cap), from: list.length };
    const cols = [['rank', '# · range', 'l'], ['name', 'Protocol', 'l'], ['tvl', 'TVL'], ['ch7', '7d'], ['age', 'Tokenless'], ['odds', 'Odds 12m'], ['launch', 'If launched'],
      ['implied', 'Implied value · P25–P75'], ['perhour', 'Net / hour'], [0, 'Plan: time · all-in'], [0, 'Verdict']];
    const head = cols.map(([k, label, cls = '']) => `<th class="${cls}${S.sort === k ? ' on" aria-sort="' + (S.dir > 0 ? 'a' : 'de') + 'scending' : ''}"${k ? ` data-sort="${k}"` : ''}>${label}${S.sort === k ? (S.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
    const body = list.map((r) => [r, r.plan]).map(([r, p]) => `<tr data-slug="${esc(r.slug)}" tabindex="0"${S.sel === r.slug ? ' class="sel"' : ''}><td class="rank l">${r.rank}<div class="sub">${r.rank_range.join('–')}</div></td>` +
      `<td class="l"><span class="pname">${esc(r.name)}</span>${tag(r)}<div class="sub">${esc(r.category || 'uncategorised')} · ${esc(r.chain)}${r.chains.length > 1 ? ' +' + (r.chains.length - 1) : ''}</div></td>` +
      `<td>${usd(r.tvl)}</td><td>${chg(r.ch7)}</td><td>${age(r.age)}</td><td><span class="odds">${pct(r.odds)}<em><i style="width:${Math.round(r.odds * 100)}%"></i></em></span></td><td>${usd(r.value_if_launched)}</td>` +
      `<td><span class="val">${usd(r.implied)}<em style="width:${Math.round(4 + 56 * Math.sqrt(r.implied / max))}px"></em></span><div class="sub">${usd(r.range[0])}–${usd(r.range[1])}</div></td>` +
      `<td class="nph"><span class="${p.per_hour > 0 ? 'up' : 'down'}">${hourly(p.per_hour)}</span><div class="sub">net ${signed(p.net)}</div></td>` +
      `<td class="sub">${p.steps.length} steps · ${p.hours.toFixed(1)} h · ${usd(p.cost)}<div>${r.hold} days on ${esc(r.chain)}</div></td><td>${pill(p.verdict)}</td></tr>`).join('');
    return `<div class="formula"><b>Implied value</b> = TVL × <b>peer multiple</b> (family level × size, fitted on ${R.counts.peers} traded tokens) × <b>12-month launch odds</b> (a logistic in years listed, 7-day growth, size and category token share, fitted on ${R.counts.dated} comparable protocols). Each term stays only if it lowers the held-out error on both tests.</div>` + tiles(book) + (S.ev === '1' ? evidence() : S.ev === '2' ? traded() : bookView(book)) +
      `<div class="filters" role="search"><input id="q" type="search" placeholder="Search name, category, chain" value="${esc(S.q)}" aria-label="Search">` +
      seg('list', [['all', 'All ' + rows.length], ['watch', 'Watchlist ' + lists.watch], ['early', 'Early ' + lists.early], ['offlist', 'Off-list ' + lists.offlist]]) + opts('fam', [['all', 'All families'], ...Object.keys(FAM).map((f) => [f, FAM[f][0]])]) +
      opts('verdict', [['all', 'All verdicts'], ['Farm', 'Farm'], ['Probe', 'Probe'], ['Watch', 'Watch']]) + opts('chain', [['all', 'All chains'], ...topChains.map((c) => [c, c + ' (' + chainCount[c] + ')'])]) +
      seg('ticket', [['1000', '$1K'], ['5000', '$5K'], ['25000', '$25K']]) + `<span class="sub">drop</span>${seg('share', [['0.05', '5%'], ['0.1', '10%'], ['0.2', '20%']])}` +
      `<span class="count"><b>${list.length}</b> of ${rows.length} protocols</span><button class="linkbtn" data-act="reset">Clear</button></div>` +
      `<div class="tablewrap"><table class="board"><thead><tr>${head}</tr></thead><tbody>${body || '<tr><td colspan="11">No protocol matches these filters.</td></tr>'}</tbody></table></div>`;
  }

  // --- detail drawer
  /** Why a dropped term is ×1. */
  const fails = (c) => 'failed test ' + [c.loo[1] >= c.loo[0] && 'A', c.walk[1] >= c.walk[0] && 'B'].filter(Boolean).join(' and ') + ', so ×1';
  /** The value term by term, the odds, the costed verdict and the plan. */
  function drawer(r) {
    const p = r.plan, f = R.fit, d = R.odds.delta, famPeers = R.peers.filter((q) => q.family === r.family).length;
    let run = r.tvl;
    const line = (c, label, shown, why, value, last = c ? keptTag(c) : '') => `<tr${c && !c.kept ? ' class="dropped"' : ''}><td class="l">${label}</td><td><b>${shown}</b></td><td class="l sub wrap">${why}</td><td>${value}</td><td>${last}</td></tr>`;
    const term = (key, label, why, c = card['multiple.' + key]) => line(c, label, r.terms[key].toFixed(3) + '×', c.kept ? why : fails(c), usd((run *= r.terms[key])));
    // the odds one kept term at a time, each with the snapshot figure it reads and its δ on the logit
    const δ = (k) => (d[k] || 0).toFixed(2), why = { age: `${r.age === null ? 'undated: the median age' : age(r.age) + ' tokenless'}, δ ${δ('age')}/yr`,
      growth: `7d ${r.ch7 === null ? 'n/a' : r.ch7.toFixed(1) + '%'}, δ ${δ('growth')}`, size: `TVL ${usd(r.tvl)}, δ ${δ('size')}`, cat: `${esc(r.category || 'uncategorised')} token share, δ ${δ('cat')}` };
    const odds = R.ladder.map((k, i) => line(card['odds.' + k], i ? '→ ' + card['odds.' + k].term : '× launch odds', pct(r.ladder[i], 1), why[k] || '', usd(r.value_if_launched * r.ladder[i]))).join('');
    const eq = [['Expected airdrop', usd(p.expected)], ['−'], ['All-in cost', usd(p.cost)], ['='], ['Net value', signed(p.net)], ['÷'], ['Hands-on', p.hours.toFixed(1) + ' h'], ['='], ['Net per hour', hourly(p.per_hour)]]
      .map(([a, b]) => (b ? `<span><small>${a}</small><b>${b}</b></span>` : `<i>${a}</i>`)).join('');
    const steps = p.steps.map((s, i) => `<tr><td class="rank">${i + 1}</td><td class="l wrap">${esc(s.text)}<div class="sub">${esc(s.what)}</div></td><td>${usd(s.usd)}</td><td>${s.min ? s.min + ' min' : '—'}</td><td class="l sub">${s.when}</td></tr>`).join('');
    return `<aside class="drawer" aria-label="${esc(r.name)}"><button class="x" data-act="close" aria-label="Close">✕</button>` +
      `<div class="sub">Rank ${r.rank} of ${rows.length} ${tag(r)} · ${esc(r.category || 'uncategorised')} · ${FAM[r.family][0]} family · ${esc(r.chains.slice(0, 4).join(', '))}</div>` +
      `<h2>${esc(r.name)} <span class="hval">${usd(r.implied)} implied (${usd(r.range[0])}–${usd(r.range[1])}) · ${hourly(p.per_hour)} · ${p.verdict}</span></h2>` +
      (r.kin ? `<p class="never">Kin of <b>${esc(r.kin)}</b>, which records a token: a drop may come in that token, not a new one.</p>` : '') +
      '<h3>Value build-up, term by term</h3><table><thead><tr><th class="l">Term</th><th>Factor</th><th class="l">From the snapshot</th><th>Running value</th><th>Both tests</th></tr></thead><tbody>' +
      line(null, 'TVL', usd(r.tvl), 'DefiLlama, ' + R.as_of, usd(r.tvl)) +
      term('family', '× family level', `${FAM[r.family][0]}: median mcap ÷ TVL of ${famPeers} traded peers, shrunk k = ${f.k.toFixed(1)}`) + term('growth', '× 7-day growth', 'slope on ln(1 + 7d)') +
      term('size', '× size term', `(TVL ÷ ${usd(Math.exp(f.lt0))})^${(f.beta.size || 0).toFixed(3)}: smaller protocols earn a larger multiple`) + term('age', '× years listed', '') +
      `<tr class="mid"><td class="l">= value if launched</td><td><b>${usd(r.value_if_launched)}</b></td><td class="l sub">multiple ${r.multiple.toFixed(3)}×</td><td>${usd(r.value_if_launched)}</td><td></td></tr>${odds}` +
      line(null, '= implied value', usd(r.implied), `P25–P75 ${usd(r.range[0])}–${usd(r.range[1])} · P10–P90 ${usd(r.implied * Math.exp(G.q[0]))}–${usd(r.implied * Math.exp(G.q[3]))}`, 'rank ' + r.rank, r.rank_range.join('–') + ' in 90% of refits').replace('<tr', '<tr class="res"') +
      `</tbody></table><p class="when">Token within ${[91, 182, 365, 730].map((t, i) => `<b>${[3, 6, 12, 24][i]} mo</b> ${pct(t === 365 ? r.odds : R.odds.within(r, t))}`).join(' · ')}.</p>` +
      `<h3>Costed verdict · ${usd(p.ticket)} ticket · ${pct(p.share)} drop</h3><div class="verdict">${pill(p.verdict)}<div><div class="eq">${eq}</div>` +
      `<p>Airdrop = ${usd(p.ticket)} × ${r.multiple.toFixed(3)} multiple × ${pct(r.odds)} odds × ${pct(p.share)} to depositors. Cost = gas and fees + ${usd(p.risk)} expected contract loss + ${usd(p.tbill)} T-bill forgone. ` +
      `${p.min_ticket ? 'Pays from a ' + usd(p.min_ticket) + ' ticket' : 'No ticket pays: per-dollar costs outrun the drop'}; at ${usd(p.ticket)} it breaks even ${p.breakeven_odds < 1 ? 'at ' + pct(p.breakeven_odds) + ' odds' : 'at no odds under 100%'} (model ${pct(r.odds)}).</p></div></div>` +
      `<h3>Farm plan · ${esc(r.chain)} · ${r.hold} days</h3><table><thead><tr><th>#</th><th class="l">Step</th><th>Cost</th><th>Hands-on</th><th class="l">When</th></tr></thead><tbody>${steps}` +
      `<tr class="res"><td></td><td class="l">All-in: ${p.steps.length} steps</td><td>${usd(p.cost)}</td><td>${p.hours.toFixed(1)} h</td><td class="l">${r.hold} days</td></tr></tbody></table></aside>`;
  }

  // --- shell
  function render() {
    const focus = document.activeElement?.id === 'q', caret = focus && document.activeElement.selectionStart;
    reprice();
    const chips = [
      [watchCovered === IN.watchlist.length, `watchlist <b>${watchCovered}/${IN.watchlist.length}</b> ranked`],
      [monotone, `ranks <b>1–${rows.length}</b>, value never rises`],
      [matched === rows.length && BOARD.length === rows.length, `page = board.json <b>${matched}/${BOARD.length}</b> rows`],
      [total === boardTotal, `totals equal <b>${usd(total)}</b>`],
      [ledgerSum === IN.protocols.length, `ledger <b>${ledgerSum} = ${IN.protocols.length}</b>`],
      [controlsKept === 0, `noise controls kept <b>${controlsKept}/${controls.length}</b>`],
      [tradedRanked === 0, `<b>${tradedRanked}</b> traded tokens ranked`],
    ].map(([ok, text]) => `<span class="chip${ok ? '' : ' bad'}"><i></i>${text}</span>`).join('');
    const sel = bySlug[S.sel];
    history.replaceState(null, '', '#' + new URLSearchParams(Object.entries(S).filter(([k, v]) => v != DEF[k])));
    root.innerHTML = '<header><i class="mark" aria-hidden="true"></i><div><h1>Launch Radar <span class="ver">v5</span></h1><p>Protocols that record no token, ranked by odds-weighted implied value, each with a costed farm plan</p></div>' +
      seg('ev', [['1', 'Evidence'], ['0', 'Farming book'], ['2', 'Traded ' + R.peers.length]]) + `<div class="meta">${esc(R.source.split(' ')[0])} snapshot <b>${esc(R.as_of)}</b><br>${R.counts.protocols} protocols · floor ${usd(R.floor)}</div></header>` +
      `<div class="integrity">${chips}</div><main>${boardView()}</main>${sel ? drawer(sel) : ''}`;
    if (focus) { const q = document.getElementById('q'); q.focus(); q.setSelectionRange(caret, caret); }
  }

  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act],[data-sort],[data-slug]'), act = t?.dataset.act, k = t?.dataset.sort;
    if (!t) return;
    if (k) { S.dir = S.sort === k ? -S.dir : k === 'rank' || k === 'name' ? 1 : -1; S.sort = k; }
    else if (t.dataset.slug) S.sel = S.sel === t.dataset.slug ? '' : t.dataset.slug;
    else if (['list', 'ticket', 'share', 'cap', 'ev'].includes(act)) S[act] = t.dataset.v;
    else if (act === 'close') S.sel = '';
    else if (act === 'reset') Object.assign(S, { q: '', list: 'all', fam: 'all', verdict: 'all', chain: 'all', sort: 'rank', dir: 1 });
    else return;
    render();
  });
  root.addEventListener('change', (e) => { const a = e.target.dataset.act; if (a) { S[a] = e.target.value; render(); } });
  root.addEventListener('input', (e) => { if (e.target.id === 'q') { S.q = e.target.value; render(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset?.slug) e.target.click();
    if (e.key === 'Escape' && S.sel) { S.sel = ''; render(); }
  });
  window.addEventListener('hashchange', () => { readHash(); render(); });
  readHash();
  render();
})();
