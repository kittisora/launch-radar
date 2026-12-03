/* Launch Radar v6 page: reruns model.js on data.js, checks it against board.json and the seal main.ts wrote, then
   renders the board under a live scenario, three panels and a detail view per protocol. */
(() => {
  'use strict';
  const M = window.RadarModel, IN = window.RADAR_INPUT, BOARD = window.RADAR_BOARD || [], root = document.getElementById('app');
  if (!M || !IN) { root.textContent = 'data.js is missing: run main.ts first.'; return; }

  const R = M.scoreSnapshot(IN), rows = R.rows, usd = M.usd, A = M.ASSUME, FAM = M.FAMILIES, L = R.ledger, G = R.range;
  const bySlug = {}, card = {}, fitOf = {}, lists = { watch: 0, early: 0, offlist: 0 };
  rows.forEach((r) => { bySlug[r.slug] = r; lists[r.list]++; });
  R.card.forEach((c) => { card[c.part + '.' + c.key] = c; });
  R.peers.forEach((q, i) => { fitOf[q.slug] = G.fits[i]; });
  // checked once, at the default scenario, before anything is repriced
  const matched = BOARD.filter(([slug, rank, implied, perHour]) => {
    const r = bySlug[slug];
    return r && r.rank === rank && r.implied === implied && Math.round(r.plan.per_hour * 100) / 100 === perHour;
  }).length;
  const total = rows.reduce((s, r) => s + r.implied, 0), boardTotal = BOARD.reduce((s, t) => s + t[2], 0);
  const watchCovered = IN.watchlist.filter((s) => bySlug[s]).length, tradedRanked = IN.protocols.filter((p) => bySlug[p.slug] && !M.isPreToken(p)).length;
  const monotone = rows.every((r, i) => !i || r.implied <= rows[i - 1].implied), ledgerSum = L.buckets.reduce((s, b) => s + b.n, 0);
  const LIST_NAME = { watch: 'Watchlist', early: 'Early', offlist: 'Off-list' };
  const GROUPS = { board: 'ranked on the board', live: 'trade a token, kept off', aside: 'set aside, never ranked' };

  // --- state: filters, scenario and view, kept in the URL hash
  const DEPS = [500, 1000, 2500, 5000, 10000, 25000, 50000, 100000], BPS = [1, 2, 5, 10, 25, 50, 100], SC = A.scenario;
  const DEF = { q: '', list: 'all', fam: 'all', verdict: 'all', dep: '' + SC.dep, bps: '10', mode: SC.mode, share: '' + SC.share, weeks: '' + SC.weeks,
    hz: '' + SC.hz, cap: '' + A.book_usd, view: 'book', lb: 'all', sort: 'rank', dir: 1, sel: '' };
  let S = { ...DEF }, priced = '';
  function readHash() {
    S = { ...DEF };
    new URLSearchParams(location.hash.slice(1)).forEach((v, k) => { if (k in S) S[k] = k === 'dir' ? +v || 1 : v; });
  }
  const scen = () => ({ dep: S.mode === 'tvl' ? +S.bps : +S.dep, mode: S.mode, share: +S.share, weeks: +S.weeks, hz: +S.hz });
  /** Reruns farmPlan on every row when the scenario changes. */
  function reprice() {
    const key = JSON.stringify(scen());
    if (key !== priced) rows.forEach((r) => { r.plan = M.farmPlan(r, scen()); });
    priced = key;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';
  const chg = (x) => (x === null ? '<span class="sub">n/a</span>' : `<span class="${x >= 0 ? 'up' : 'down'}">${x > 0 ? '+' : ''}${x.toFixed(1)}%</span>`);
  const age = (d) => (d === null ? 'undated' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd');
  const signed = (n) => (n < 0 ? '−' : '') + usd(Math.abs(n));
  const hourly = (n) => signed(n) + '/h';
  const sgn = (n, f = signed) => `<span class="${n > 0 ? 'up' : 'down'}">${f(n)}</span>`;
  const depText = () => (S.mode === 'tvl' ? pct(S.bps / 1e4, 2) + ' of TVL' : usd(+S.dep));
  const tag = (r) => `<span class="tag ${r.list}">${LIST_NAME[r.list]}</span>` + (r.kin ? `<span class="tag kin" title="${esc(r.kin)} records a token">kin</span>` : '');
  const pill = (v) => `<span class="pill ${v}">${v}</span>`;
  const keptTag = (c) => (c.kept ? '<span class="ok">Kept</span>' : '<span class="no">Dropped</span>');
  const errs = ([was, now]) => `<b>${now.toFixed(3)}</b> <span class="${now < was ? 'up' : 'down'}">${now > was ? '+' : ''}${pct(now / was - 1, 1)}</span>`;
  const kv = (pairs) => pairs.map(([a, b]) => `<span><small>${a}</small><b>${b}</b></span>`).join('');
  const opts = (key, pairs) => `<select data-act="${key}" aria-label="${key}">${pairs.map(([v, label]) => `<option value="${esc(v)}"${S[key] === v ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
  const seg = (act, pairs) => `<div class="seg">${pairs.map(([v, label]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${S[act] === v}">${label}</button>`).join('')}</div>`;
  const thead = (cols) => `<thead><tr>${cols.map((c, i) => `<th${i ? '' : ' class="l"'}>${c}</th>`).join('')}</tr></thead>`;
  const verdicts = () => rows.reduce((v, r) => { v[r.plan.verdict]++; return v; }, { Farm: 0, Probe: 0, Watch: 0 });

  // --- board
  const KEYS = { rank: (r) => r.rank, name: (r) => r.name.toLowerCase(), tvl: (r) => r.tvl, ch7: (r) => r.ch7 ?? -1e9, age: (r) => r.age ?? 1e6,
    odds: (r) => r.plan.odds, launch: (r) => r.value_if_launched, implied: (r) => r.implied, perhour: (r) => r.plan.per_hour };
  function filtered() {
    const q = S.q.trim().toLowerCase(), key = KEYS[S.sort] || KEYS.rank;
    return rows.filter((r) => (S.list === 'all' || r.list === S.list) && (S.fam === 'all' || r.family === S.fam) && (S.verdict === 'all' || r.plan.verdict === S.verdict) &&
      (!q || [r.name, r.slug, r.category, ...r.chains].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * S.dir; });
  }

  function tiles(b) {
    const v = verdicts(), ll = R.err.odds;
    return '<section class="tiles">' + [
      ['Ranked, no token on record', rows.length, `${watchCovered}/${IN.watchlist.length} watchlist · ${lists.early} early · ${lists.offlist} off-list`],
      ['Worth farming, this scenario', `${v.Farm} Farm <small>${v.Probe} Probe</small>`, `${depText()}, ${pct(+S.share)} drop, ${S.weeks} wk, ${S.hz}-month odds; net of gas, risk, T-bill`],
      [`Farming book, ${usd(+S.cap)}`, ...(b.picks.length ? [`${signed(b.net)} <small>net, ${b.picks.length} plans</small>`, `median ${signed(b.median)}; ${pct(b.lose)} chance of a loss`] : ['none pays', 'in the rows shown'])],
      ['Value miss, walk-forward', `×${G.typical[1].toFixed(2)} <small>vs ×${G.flat[1].toFixed(2)} flat</small>`,
        `leave-one-out ×${G.typical[0].toFixed(2)}; of ${R.counts.peers} held-out caps, ${pct(G.holds[0])} fall in the printed P25–P75, ${pct(G.holds[1])} in P10–P90`],
      ['Launch odds, log loss', `${ll[1][0].toFixed(3)} <small>vs ${ll[0][0].toFixed(3)} base</small>`, `leave-one-out on ${R.counts.dated} protocols; walk-forward ${ll[1][1].toFixed(3)} vs ${ll[0][1].toFixed(3)}`],
    ].map(([h, big, sub]) => `<div class="tile"><small>${h}</small><strong>${big}</strong><span>${sub}</span></div>`).join('') + '</section>';
  }

  /** Every protocol once; pick a bucket to list it, largest first. */
  function ledgerView() {
    const sums = {}, label = {}, bar = L.buckets.map((b) => { sums[b.group] = (sums[b.group] || 0) + b.n; label[b.key] = b.label; return `<i class="g-${b.group}" style="flex:${b.n}"></i>`; }).join('');
    const pick = (v, text) => `<button class="link${S.lb === v ? ' on' : ''}" data-act="lb" data-v="${v}">${text}</button>`;
    const cols = Object.keys(GROUPS).map((g) => `<div><b class="t-${g}">${sums[g]}</b> ${GROUPS[g]}<div class="sub">${L.buckets.filter((b) => b.group === g).map((b) => pick(b.key, `${b.label} <b>${b.n}</b>`)).join(' · ')}</div></div>`).join('');
    const kin = IN.protocols.filter((p) => L.of[p.slug] === 'kin' || bySlug[p.slug]?.kin).map((p) => `${esc(p.name)} (${esc(L.kin[p.slug])})`);
    const list = IN.protocols.filter((p) => S.lb === 'all' || L.of[p.slug] === S.lb).sort((a, b) => b.tvl_usd - a.tvl_usd)
      .map((p) => `<b${bySlug[p.slug] ? ` class="link" data-slug="${esc(p.slug)}"` : ''}>${esc(p.name)}</b> ${usd(p.tvl_usd)}${p.mcap_usd ? ', cap ' + usd(p.mcap_usd) : ''}`);
    return `<section class="card ledger"><div><h3>Ledger: every protocol, in one bucket</h3><strong class="sum">${pick('all', L.total)} = ${sums.board} + ${sums.live} + ${sums.aside}` +
      ` <em class="${ledgerSum === IN.protocols.length ? 'ok">sum checked' : 'no">does not add up'}</em></strong><div class="lgbar">${bar}</div></div>${cols}` +
      `<p class="never"><b>Never ranked, however large:</b> ${L.big.map((p) => `${esc(p.name)} ${usd(p.tvl_usd)}`).join(' · ')}. <b>Kin</b> of a traded token: ${kin.join(', ')}.</p>` +
      `<p class="scroll">${list.length} ${S.lb === 'all' ? 'protocols' : label[S.lb]}, largest first: ${list.join(' · ')}</p></section>`;
  }

  /** One part's selectTerms, candidate by candidate, with both held-out errors. */
  function termTable(part, title, what) {
    const cs = R.card.filter((c) => c.part === part);
    return `<div class="card"><h3>${title}</h3><p>${what}</p><table class="terms">${thead(['Term, in the order tried', 'A: left out', 'B: walk-fwd', ''])}<tbody>` +
      `<tr><td class="l sub">${part === 'odds' ? 'base rate' : 'one flat multiple'}</td><td>${cs[0].loo[0].toFixed(3)}</td><td>${cs[0].walk[0].toFixed(3)}</td><td class="sub">baseline</td></tr>` +
      cs.map((c) => `<tr${c.kept ? '' : ' class="dropped"'}><td class="l">+ ${c.term}<div class="sub">${esc(c.param)}</div></td>` +
        `<td>${errs(c.loo)}</td><td>${errs(c.walk)}</td><td>${keptTag(c)}</td></tr>`).join('') + '</tbody></table></div>';
  }

  const evidence = () => '<section class="evidence">' +
    termTable('multiple', 'Peer multiple · mean |ln miss| of traded caps', `A: each of ${R.counts.peers} tokens priced by a fit without it. B: each of ${A.walk_blocks - 1} newer listing-date blocks by the older ones.`) +
    termTable('odds', 'Launch odds · log loss of token or not', `${R.counts.dated} protocols the house rule admits, tokened or not; the same two tests.`) + '</section>';

  /** bookFor on the rows shown at the chosen capital: its plans and payoff spread. */
  function bookView(b) {
    if (!b.picks.length) return '<p class="card">No plan pays among the rows shown in this scenario.</p>';
    const picks = b.picks.map((r) => `<tr data-slug="${esc(r.slug)}"><td class="l"><b>${esc(r.name)}</b> <span class="sub">${esc(r.chain)}</span></td><td>${usd(r.plan.ticket)}</td>` +
      `<td>${hourly(r.plan.per_hour)}</td><td>${pct(r.plan.odds)}</td><td>${signed(r.plan.net)}</td><td>${pill(r.plan.verdict)}</td></tr>`).join('');
    return `<section class="card book"><div><h3>Farming book: what ${usd(+S.cap)} buys</h3>${seg('cap', [['10000', '$10K'], ['25000', '$25K'], ['100000', '$100K']])}` +
      `<div class="eq">${kv([['Median', signed(b.median)], ['P10 · P90', signed(b.p10) + ' · ' + signed(b.p90)], ['Chance of loss', pct(b.lose, 1)], ['No token', pct(b.none, 1)], ['Expected net', signed(b.net)]])}</div>` +
      `<p>Plans that pay among the ${b.from} shown, best net per hour first, one ticket each: ${usd(b.cost)} all-in, ${b.hours.toFixed(1)} h hands-on` +
      `${b.capital < +S.cap ? `, ${usd(+S.cap - b.capital)} unspent` : ''}. A launch pays ticket × multiple × ${pct(+S.share)}; the spread is read over every launch outcome, launches independent.</p></div>` +
      `<table class="terms">${thead(['Plan', 'Ticket', 'Net / h', 'Odds', 'Net', ''])}<tbody>${picks}</tbody></table></section>`;
  }

  function boardView() {
    const list = filtered(), max = rows[0].implied, book = { ...M.bookFor(list, +S.cap), from: list.length };
    const cols = [['rank', '# · range'], ['name', 'Protocol'], ['tvl', 'TVL'], ['ch7', '7d'], ['age', 'Tokenless'], ['odds', `Odds ${S.hz}m`], ['launch', 'If launched'],
      ['implied', 'Implied value · P25–P75'], ['perhour', 'Net / hour'], [0, 'Plan: steps · time · all-in'], [0, 'Verdict']];
    const head = cols.map(([k, label], i) => `<th class="${i < 2 ? 'l' : ''}${S.sort === k ? ' on" aria-sort="' + (S.dir > 0 ? 'a' : 'de') + 'scending' : ''}"${k ? ` data-sort="${k}"` : ''}>${label}${S.sort === k ? (S.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
    const body = list.map((r) => [r, r.plan]).map(([r, p]) => `<tr data-slug="${esc(r.slug)}" tabindex="0"${S.sel === r.slug ? ' class="sel"' : ''}><td class="rank l">${r.rank}<div class="sub">${r.rank_range.join('–')}</div></td>` +
      `<td class="l"><span class="pname">${esc(r.name)}</span>${tag(r)}<div class="sub">${esc(r.category || 'uncategorised')} · ${esc(r.chain)}${r.chains.length > 1 ? ' +' + (r.chains.length - 1) : ''}</div></td>` +
      `<td>${usd(r.tvl)}</td><td>${chg(r.ch7)}</td><td>${age(r.age)}</td><td><span class="odds">${pct(p.odds)}<em><i style="width:${Math.round(p.odds * 100)}%"></i></em></span></td><td>${usd(r.value_if_launched)}</td>` +
      `<td><span class="val">${usd(r.implied)}<em style="width:${Math.round(4 + 56 * Math.sqrt(r.implied / max))}px"></em></span><div class="sub">${usd(r.range[0])}–${usd(r.range[1])}</div></td>` +
      `<td class="nph">${sgn(p.per_hour, hourly)}<div class="sub">net ${signed(p.net)}</div></td>` +
      `<td class="sub">${p.steps.length} steps · ${p.hours.toFixed(1)} h · ${usd(p.cost)}<div>${usd(p.ticket)} for ${p.weeks} wk on ${esc(r.chain)}</div></td><td>${pill(p.verdict)}</td></tr>`).join('');
    const panel = S.view === 'evidence' ? evidence() : S.view === 'ledger' ? ledgerView() : bookView(book);
    return tiles(book) + `<nav class="tabs">${seg('view', [['book', 'Farming book'], ['evidence', 'Evidence'], ['ledger', 'Ledger ' + L.total]])}</nav>${panel}` +
      `<div class="filters" role="search"><input id="q" type="search" placeholder="Search name, category, chain" value="${esc(S.q)}" aria-label="Search">` +
      seg('list', [['all', 'All ' + rows.length], ['watch', 'Watchlist ' + lists.watch], ['early', 'Early ' + lists.early], ['offlist', 'Off-list ' + lists.offlist]]) + opts('fam', [['all', 'All families'], ...Object.keys(FAM).map((f) => [f, FAM[f][0]])]) +
      opts('verdict', [['all', 'All verdicts'], ['Farm', 'Farm'], ['Probe', 'Probe'], ['Watch', 'Watch']]) +
      `<span class="count"><b>${list.length}</b> of ${rows.length} protocols</span><button class="link" data-act="reset">Clear</button>` +
      '<button class="btn" data-act="csv">CSV</button><button class="btn" data-act="json">JSON</button></div>' +
      `<div class="tablewrap"><table class="board"><thead><tr>${head}</tr></thead><tbody>${body || '<tr><td colspan="11">No protocol matches these filters.</td></tr>'}</tbody></table></div>`;
  }

  /** The filtered board in this scenario, as a CSV or JSON file. */
  function download(kind) {
    const keys = ['rank', 'slug', 'name', 'list', 'tvl_usd', 'change_7d', 'tokenless_days', 'implied_value_usd', 'ticket_usd', 'odds', 'net_usd', 'net_per_hour_usd', 'verdict'];
    const data = filtered().map((r) => [r.rank, r.slug, r.name, r.list, r.tvl, r.ch7, r.age, r.implied, Math.round(r.plan.ticket), +r.plan.odds.toFixed(4), +r.plan.net.toFixed(2), +r.plan.per_hour.toFixed(2), r.plan.verdict]);
    const cell = (v) => (v === null ? '' : /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v);
    const text = kind === 'json' ? JSON.stringify({ as_of: R.as_of, scenario: scen(), rows: data.map((d) => Object.fromEntries(keys.map((k, i) => [k, d[i]]))) }, null, 1)
      : [keys, ...data].map((d) => d.map(cell).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: kind === 'json' ? 'application/json' : 'text/csv' }));
    a.download = `launch-radar-${R.as_of}.${kind}`;
    a.click();
  }

  // --- detail view
  const fails = (c) => 'failed test ' + [c.loo[1] >= c.loo[0] && 'A', c.walk[1] >= c.walk[0] && 'B'].filter(Boolean).join(' and ') + ', so ×1';
  /** Value term by term, costed verdict and hurdles, what moves the net, the plan, the nearest priced peers. */
  function drawer(r) {
    const p = r.plan, f = R.fit, d = R.odds.delta, now = scen(), famPeers = R.peers.filter((q) => q.family === r.family);
    let run = r.tvl;
    const line = (c, label, shown, why, value, last = c ? keptTag(c) : '') => `<tr${c && !c.kept ? ' class="dropped"' : ''}><td class="l">${label}</td><td><b>${shown}</b></td><td class="l sub wrap">${why}</td><td>${value}</td><td>${last}</td></tr>`;
    const term = (key, label, why, c = card['multiple.' + key]) => line(c, label, r.terms[key].toFixed(3) + '×', c.kept ? why : fails(c), usd((run *= r.terms[key])));
    // the odds' kept terms, each with the snapshot figure it reads and its δ on the logit
    const why = { age: r.age === null ? 'undated' : age(r.age) + ' tokenless', growth: `7d ${r.ch7 === null ? 'n/a' : r.ch7.toFixed(1) + '%'}`, size: 'TVL ' + usd(r.tvl), cat: esc(r.category || '?') + ' token share' };
    const odds = line(null, '× 12-month launch odds', pct(r.odds, 1), Object.keys(d).map((k) => `${why[k]} δ ${d[k].toFixed(2)}`).join(' · '), usd(r.implied));
    // net by deposit × drop share, the cell nearest this scenario marked
    const DG = [1000, 5000, 25000, 100000], SG = [0.05, 0.1, 0.2, 0.3], near = (xs, v) => xs.reduce((a, x) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(a / v)) ? x : a));
    const grid = DG.map((dep) => `<tr><th class="l">${usd(dep)}</th>${SG.map((share) => { const n = M.farmPlan(r, { ...now, mode: 'usd', dep, share }).net;
      return `<td${dep === near(DG, p.ticket) && share === near(SG, p.share) ? ' class="cur"' : ''}>${sgn(n)}</td>`; }).join('')}</tr>`).join('');
    // what moves the net: each driver low and high, the largest swing first
    const net = (sc, q = r) => M.farmPlan(q, { ...now, ...sc }).net, mult = (i) => ({ ...r, multiple: r.multiple * Math.exp(G.q[i]) });
    const movers = [['Peer multiple', 'P25', 'P75', net({}, mult(1)), net({}, mult(2))], ['Odds horizon', '6 mo', '24 mo', net({ hz: 6 }), net({ hz: 24 })],
      ['Drop share', pct(p.share / 2), pct(p.share * 2), net({ share: p.share / 2 }), net({ share: p.share * 2 })], ['Weeks held', '6', '26', net({ weeks: 6 }), net({ weeks: 26 })]]
      .sort((a, b) => Math.abs(b[4] - b[3]) - Math.abs(a[4] - a[3])).map(([k, lo, hi, a, b]) => `<tr><td class="l">${k}</td><td>${lo}</td><td>${sgn(a)}</td><td>${hi}</td><td>${sgn(b)}</td></tr>`).join('');
    // the nearest priced peers: same family, closest TVL
    const peers = famPeers.sort((a, b) => Math.abs(a.lt - r.lt) - Math.abs(b.lt - r.lt)).slice(0, 5).map((q) => `<tr><td class="l">${esc(q.name)}</td><td>${usd(q.tvl)}</td><td>${usd(q.mcap)}</td>` +
      `<td>${(q.mcap / q.tvl).toFixed(2)}×</td><td>${usd(fitOf[q.slug])}</td><td>×${Math.exp(Math.abs(Math.log(fitOf[q.slug] / q.mcap))).toFixed(1)}</td></tr>`).join('');
    const steps = p.steps.map((s) => `<li class="${s.tag}"><b class="stag">${s.tag}</b><div>${esc(s.text)}<div class="sub">${esc(s.what)}</div></div><span class="chips"><i>${usd(s.usd)}</i><i>${s.min ? s.min + ' min' : '—'}</i><i>${s.when}</i></span></li>`).join('');
    return `<aside class="drawer" aria-label="${esc(r.name)}"><button class="x" data-act="close" aria-label="Close">✕</button>` +
      `<div class="sub">Rank ${r.rank} of ${rows.length} ${tag(r)} · ${esc(r.category || 'uncategorised')} · ${FAM[r.family][0]} family · ${esc(r.chains.slice(0, 4).join(', '))}</div><h2>${esc(r.name)}</h2>` +
      `<div class="head"><div><small>Implied value · a model estimate</small><strong>${usd(r.implied)}</strong>P25–P75 ${usd(r.range[0])}–${usd(r.range[1])} · rank ${r.rank}, ${r.rank_range.join('–')} in 90% of refits</div>` +
      `<div><small>Farmed at ${usd(p.ticket)}, ${pct(p.share)} drop, ${p.weeks} weeks</small><strong>${sgn(p.net)}</strong>${hourly(p.per_hour)} over ${p.hours.toFixed(1)} h hands-on; ${pct(p.odds)} odds within ${now.hz} months</div>${pill(p.verdict)}</div>` +
      (r.kin ? `<p class="never">Kin of <b>${esc(r.kin)}</b>, which has a token: a drop may come in that token.</p>` : '') +
      '<div class="cols"><div><h3>Value build-up, term by term</h3><table>' + thead(['Term', 'Factor', 'From the snapshot', 'Running value', 'Both tests']) + '<tbody>' +
      line(null, 'TVL', usd(r.tvl), 'DefiLlama, ' + R.as_of, usd(r.tvl)) +
      term('family', '× family level', `${FAM[r.family][0]}: median mcap ÷ TVL of ${famPeers.length} traded peers, shrunk k = ${f.k.toFixed(1)}`) + term('growth', '× 7-day growth', 'slope on ln(1 + 7d)') +
      term('size', '× size term', `(TVL ÷ ${usd(Math.exp(f.lt0))})^${(f.beta.size || 0).toFixed(3)}: smaller protocols earn a larger multiple`) + term('age', '× years listed', '') +
      `<tr class="mid"><td class="l">= value if launched</td><td><b>${usd(r.value_if_launched)}</b></td><td class="l sub">multiple ${r.multiple.toFixed(3)}×</td><td>${usd(r.value_if_launched)}</td><td></td></tr>${odds}` +
      line(null, '= implied value', usd(r.implied), `P10–P90 ${usd(r.implied * Math.exp(G.q[0]))}–${usd(r.implied * Math.exp(G.q[3]))}`, 'rank ' + r.rank).replace('<tr', '<tr class="res"') + '</tbody></table>' +
      `<h3>Costed verdict and its hurdles</h3><p class="sub">Airdrop <b>${usd(p.expected)}</b> = ${usd(p.ticket)} × ${r.multiple.toFixed(3)} multiple × ${pct(p.odds)} odds × ${pct(p.share)} to depositors; ` +
      `cost <b>${usd(p.cost)}</b> = gas and fees + ${usd(p.risk)} expected contract loss + ${usd(p.tbill)} T-bill forgone.</p>` +
      `<div class="eq">${kv([[`T-bill, ${p.weeks} weeks`, usd(p.tbill)], [`Wage floor, ${usd(A.hourly_bar_usd)}/h`, usd(A.hourly_bar_usd * p.hours)], ['Odds that cover cost', p.breakeven_odds < 1 ? pct(p.breakeven_odds) : 'none'],
        ['Drop share that covers cost', pct(p.breakeven_share, 1)], ['Smallest ticket that pays', p.min_ticket ? usd(p.min_ticket) : 'none']])}</div>` +
      `<h3>Net by deposit × drop share</h3><table class="grid">${thead(['Deposit', ...SG.map((s) => pct(s) + ' drop')])}<tbody>${grid}</tbody></table>` +
      `<h3>What moves the net</h3><table>${thead(['Driver', 'Low', 'Net', 'High', 'Net'])}<tbody>${movers}</tbody></table></div>` +
      `<div><h3>Farm plan · ${esc(r.chain)} · ${p.weeks} weeks · ${p.steps.length} steps</h3><ol class="plan">${steps}</ol>` +
      `<p class="res">All-in ${usd(p.cost)} · ${p.hours.toFixed(1)} h hands-on · stop rules: <b>check</b> and <b>exit</b></p>` +
      `<h3>Nearest priced peers · ${FAM[r.family][0]}</h3><table>${thead(['Token', 'TVL', 'Market cap', 'Cap ÷ TVL', 'Held-out fit', 'Miss'])}<tbody>${peers}</tbody></table></div></div></aside>`;
  }

  // --- shell: header, checks and scenario are drawn once; render redraws the rest
  const sealOk = M.seal === window.RADAR_SEAL;
  const chips = [
    [watchCovered === IN.watchlist.length, `watchlist <b>${watchCovered}/${IN.watchlist.length}</b> ranked`],
    [monotone, `ranks <b>1–${rows.length}</b>, value never rises`],
    [matched === rows.length && BOARD.length === rows.length && total === boardTotal, `page = board.json: <b>${matched}/${BOARD.length}</b> rows, <b>${usd(total)}</b> in all`],
    [ledgerSum === IN.protocols.length, `ledger <b>${ledgerSum} = ${IN.protocols.length}</b>`],
    [tradedRanked === 0, `<b>${tradedRanked}</b> traded tokens ranked`],
    [sealOk, `model seal <b>${M.seal}</b> ${sealOk ? '= main.ts run' : '≠ main.ts ' + esc(window.RADAR_SEAL)}`],
  ].map(([ok, text]) => `<span class="chip${ok ? '' : ' bad'}"><i></i>${text}</span>`).join('');
  const range = (act, min, max, label) => `<label>${label}<input type="range" data-act="${act}" min="${min}" max="${max}"><b id="o-${act}"></b></label>`;
  root.innerHTML = '<header><i class="mark" aria-hidden="true"></i><div><h1>Launch Radar <span class="ver">v6</span></h1><p>Protocols with no token yet, ranked by odds-weighted implied value, each with a costed farm plan you can reprice</p></div>' +
    `<div class="meta">${esc(R.source.split(' ')[0])} snapshot <b>${esc(R.as_of)}</b><br>${R.counts.protocols} protocols · floor ${usd(R.floor)}</div></header><div class="integrity">${chips}</div>` +
    `<div class="scen"><b>Scenario</b>${range('depi', 0, 7, 'Deposit')}<select data-act="mode" aria-label="Deposit as"><option value="usd">in dollars</option><option value="tvl">as a share of TVL</option></select>` +
    `${range('share', 1, 30, 'Drop share')}${range('weeks', 4, 52, 'Weeks held')}<label>Odds within<select data-act="hz">${[3, 6, 12, 24].map((m) => `<option value="${m}">${m} months</option>`).join('')}</select></label><span id="o-sum"></span></div>` +
    `<div class="formula"><b>Implied value</b> = TVL × <b>peer multiple</b> (family level × size, fitted on ${R.counts.peers} traded tokens) × <b>12-month launch odds</b> (a logistic in years listed, 7-day growth, size and category token share ` +
    `on ${R.counts.dated} comparable protocols); a term stays only if it lowers the held-out error on both tests. The scenario reprices every plan, verdict and the book.</div><main id="main"></main><div id="dr"></div>`;
  const main = root.querySelector('#main'), dr = root.querySelector('#dr'), el = (a) => root.querySelector(`[data-act="${a}"]`);

  /** Puts the scenario on its controls and readouts. */
  function sync() {
    const scale = S.mode === 'tvl' ? BPS : DEPS, d = S.mode === 'tvl' ? +S.bps : +S.dep, v = verdicts();
    const set = (a, x) => { if (el(a) !== document.activeElement) el(a).value = x; }, out = (id, t) => { root.querySelector('#o-' + id).innerHTML = t; };
    el('depi').max = scale.length - 1;
    set('depi', Math.max(0, scale.indexOf(d)));
    set('share', Math.round(S.share * 100));
    set('weeks', S.weeks);
    set('mode', S.mode);
    set('hz', S.hz);
    out('depi', depText());
    out('share', pct(+S.share));
    out('weeks', S.weeks + ' wk');
    out('sum', `→ <b>${v.Farm}</b> Farm · <b>${v.Probe}</b> Probe · ${v.Watch} Watch`);
  }
  function render() {
    const focus = document.activeElement?.id === 'q', caret = focus && document.activeElement.selectionStart;
    reprice();
    history.replaceState(null, '', '#' + new URLSearchParams(Object.entries(S).filter(([k, v]) => v != DEF[k])));
    main.innerHTML = boardView();
    dr.innerHTML = bySlug[S.sel] ? drawer(bySlug[S.sel]) : '';
    sync();
    if (focus) { const q = document.getElementById('q'); q.focus(); q.setSelectionRange(caret, caret); }
  }

  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act],[data-sort],[data-slug]'), act = t?.dataset.act, k = t?.dataset.sort;
    if (!t || /INPUT|SELECT/.test(t.tagName)) return;
    if (k) { S.dir = S.sort === k ? -S.dir : k === 'rank' || k === 'name' ? 1 : -1; S.sort = k; }
    else if (t.dataset.slug) S.sel = S.sel === t.dataset.slug ? '' : t.dataset.slug;
    else if (['list', 'cap', 'view', 'lb'].includes(act)) S[act] = t.dataset.v;
    else if (act === 'close') S.sel = '';
    else if (act === 'reset') Object.assign(S, { q: '', list: 'all', fam: 'all', verdict: 'all', sort: 'rank', dir: 1 });
    else if (act === 'csv' || act === 'json') return download(act);
    else return;
    render();
  });
  root.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') { S[e.target.dataset.act] = e.target.value; render(); } });
  root.addEventListener('input', (e) => {
    const t = e.target, a = t.dataset.act;
    if (t.id === 'q') S.q = t.value;
    else if (a === 'depi') S[S.mode === 'tvl' ? 'bps' : 'dep'] = '' + (S.mode === 'tvl' ? BPS : DEPS)[t.value];
    else if (a === 'share') S.share = '' + t.value / 100;
    else if (a === 'weeks') S.weeks = t.value;
    else return;
    render();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset?.slug) e.target.click();
    if (e.key === 'Escape' && S.sel) { S.sel = ''; render(); }
  });
  window.addEventListener('hashchange', () => { readHash(); render(); });
  readHash();
  render();
})();
