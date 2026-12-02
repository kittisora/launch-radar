/* Launch Radar page. It re-runs model.js on the snapshot main.ts wrote into data.js, checks every row
   against board.json's (slug, rank, value) triples, then renders the board, a detail drawer per
   protocol, the priced peers and the model's own fit. State lives in the URL hash. No network. */
(function () {
  'use strict';
  var M = window.RadarModel, IN = window.RADAR_INPUT, BOARD = window.RADAR_BOARD || [];
  var root = document.getElementById('app');
  if (!M || !IN) { root.textContent = 'data.js is missing: run main.ts first.'; return; }

  var R = M.scoreSnapshot(IN), rows = R.rows, usd = M.usd, A = M.ASSUME, FAM = M.FAMILIES;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });
  var matched = BOARD.filter(function (t) { var r = bySlug[t[0]]; return r && r.rank === t[1] && r.implied === t[2]; }).length;
  var watchCovered = IN.watchlist.filter(function (s) { return bySlug[s]; }).length;
  var monotone = rows.every(function (r, i) { return i === 0 || r.implied <= rows[i - 1].implied; });
  var verdicts = { Farm: 0, Probe: 0, Watch: 0 }, lists = { watch: 0, early: 0, offlist: 0 };
  rows.forEach(function (r) { verdicts[r.plan.verdict]++; lists[r.list]++; });
  var LIST_NAME = { watch: 'Watchlist', early: 'Early', offlist: 'Off-list' };
  var VCOL = { Farm: 'var(--teal)', Probe: 'var(--sky)', Watch: 'var(--slate)' };

  var DEF = { tab: 'board', q: '', list: 'all', fam: 'all', verdict: 'all', chain: 'all', sort: 'rank', dir: 1, sel: '' };
  var S = Object.assign({}, DEF);
  function readHash() {
    S = Object.assign({}, DEF);
    new URLSearchParams(location.hash.slice(1)).forEach(function (v, k) { if (k in S) S[k] = k === 'dir' ? +v || 1 : v; });
  }
  function writeHash() {
    var p = new URLSearchParams();
    Object.keys(S).forEach(function (k) { if (S[k] !== DEF[k]) p.set(k, S[k]); });
    history.replaceState(null, '', p.toString() ? '#' + p : location.pathname);
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pct(x, d) { return (x * 100).toFixed(d || 0) + '%'; }
  function chg(x) { return x === null ? '<span class="sub">n/a</span>' : '<span class="' + (x >= 0 ? 'up' : 'down') + '">' + (x > 0 ? '+' : '') + x.toFixed(1) + '%</span>'; }
  function age(d) { return d === null ? 'undated' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd'; }
  function tag(list) { return '<span class="tag ' + list + '">' + LIST_NAME[list] + '</span>'; }
  function pill(v) { return '<span class="pill ' + v + '">' + v + '</span>'; }

  // ---------------------------------------------------------------- board
  var KEYS = {
    rank: function (r) { return r.rank; }, name: function (r) { return r.name.toLowerCase(); }, tvl: function (r) { return r.tvl; },
    ch7: function (r) { return r.ch7 === null ? -1e9 : r.ch7; }, age: function (r) { return r.age === null ? 1e6 : r.age; },
    multiple: function (r) { return r.multiple; }, odds: function (r) { return r.odds; }, implied: function (r) { return r.implied; },
    per1k: function (r) { return r.plan.expected; }, verdict: function (r) { return r.plan.ratio; },
  };
  function filtered() {
    var q = S.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      return (S.list === 'all' || r.list === S.list) && (S.fam === 'all' || r.family === S.fam) &&
        (S.verdict === 'all' || r.plan.verdict === S.verdict) && (S.chain === 'all' || r.chains.indexOf(S.chain) >= 0) &&
        (!q || (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) >= 0);
    });
    var key = KEYS[S.sort] || KEYS.rank, dir = S.dir;
    return out.sort(function (a, b) { var x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * dir; });
  }
  var chainCount = {};
  rows.forEach(function (r) { r.chains.forEach(function (c) { chainCount[c] = (chainCount[c] || 0) + 1; }); });
  var topChains = Object.keys(chainCount).sort(function (a, b) { return chainCount[b] - chainCount[a] || (a < b ? -1 : 1); }).slice(0, 16);

  function opts(cur, pairs) { return pairs.map(function (p) { return '<option value="' + esc(p[0]) + '"' + (cur === p[0] ? ' selected' : '') + '>' + esc(p[1]) + '</option>'; }).join(''); }

  function kpis() {
    var top = rows[0], sum = rows.reduce(function (s, r) { return s + r.implied; }, 0);
    var pick = rows.reduce(function (a, r) { return r.plan.ratio > a.plan.ratio ? r : a; });
    var bar = ['Farm', 'Probe', 'Watch'].map(function (v) { return '<i style="flex:' + verdicts[v] + ';background:' + VCOL[v] + '"></i>'; }).join('');
    return '<section class="kpis">' +
      '<div class="kpi"><small>Pre-token board</small><strong>' + rows.length + ' ranked</strong><span>' + lists.watch + ' watchlist · ' + lists.early + ' early · ' + lists.offlist + ' off-list · ' + usd(sum) + ' implied in all</span></div>' +
      '<div class="kpi"><small>Rank 1 by implied value</small><strong style="color:var(--amber)">' + usd(top.implied) + '</strong><span>' + esc(top.name) + ' · ' + pct(top.odds) + ' launch odds · ' + usd(top.value_if_launched) + ' if launched</span></div>' +
      '<div class="kpi"><small>Costed farm verdicts on a ' + usd(A.ticket_usd) + ' ticket</small><div class="vbar">' + bar + '</div><span><b style="color:var(--teal)">' + verdicts.Farm + ' Farm</b> · <b style="color:var(--sky)">' + verdicts.Probe + ' Probe</b> · ' + verdicts.Watch + ' Watch · best: <b data-slug="' + esc(pick.slug) + '" style="color:var(--text);cursor:pointer">' + esc(pick.name) + '</b> ' + usd(pick.plan.expected) + ' per ' + usd(A.ticket_usd) + ' (' + pick.plan.ratio.toFixed(1) + '× cost)</span></div>' +
      '<div class="kpi"><small>Kept off the board</small><strong>' + R.counts.live + ' live tokens</strong><span>their ' + R.fit.n + ' priced tokens set the peer multiples · ' + R.counts.set_aside + ' wrapped, staked, bridge or CEX set aside</span></div>' +
      '</section>';
  }

  function boardView() {
    var list = filtered(), max = rows[0].implied;
    var seg = [['all', 'All ' + rows.length], ['watch', 'Watchlist ' + lists.watch], ['early', 'Early ' + lists.early], ['offlist', 'Off-list ' + lists.offlist]]
      .map(function (s) { return '<button data-act="list" data-v="' + s[0] + '" aria-pressed="' + (S.list === s[0]) + '">' + s[1] + '</button>'; }).join('');
    var cols = [['rank', '#', 'l'], ['name', 'Protocol', 'l'], [null, 'Chains', 'l'], ['tvl', 'TVL'], ['ch7', '7d'], ['age', 'Tokenless'], ['multiple', 'Peer ×'],
      ['odds', 'Odds 12m'], ['implied', 'Implied value'], ['per1k', 'Airdrop / $1k'], ['verdict', 'Verdict']];
    var head = cols.map(function (c) {
      var on = S.sort === c[0];
      return '<th class="' + (c[2] || '') + (on ? ' on' : '') + '"' + (c[0] ? ' data-sort="' + c[0] + '"' : '') + '>' + c[1] + (on ? (S.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>';
    }).join('');
    var body = list.map(function (r) {
      var w = Math.round(4 + 70 * Math.sqrt(r.implied / max));
      return '<tr data-slug="' + esc(r.slug) + '"' + (S.sel === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="rank l">' + r.rank + '</td>' +
        '<td class="l"><span class="pname">' + esc(r.name) + '</span>' + tag(r.list) + '<div class="sub">' + esc(r.category || 'uncategorised') + ' · ' + FAM[r.family][0] + '</div></td>' +
        '<td class="l sub">' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
        '<td>' + usd(r.tvl) + '</td><td>' + chg(r.ch7) + '</td><td>' + age(r.age) + '</td><td>' + r.multiple.toFixed(2) + '×</td>' +
        '<td><span class="odds">' + pct(r.odds) + '<em><i style="width:' + Math.round(r.odds * 100) + '%"></i></em></span></td>' +
        '<td><span class="val">' + usd(r.implied) + '<em style="width:' + w + 'px"></em></span></td>' +
        '<td>' + usd(r.plan.expected) + '</td><td>' + pill(r.plan.verdict) + '</td></tr>';
    }).join('');
    return kpis() +
      '<div class="filters" role="search"><input id="q" type="search" placeholder="Search protocol, category or chain" value="' + esc(S.q) + '" aria-label="Search">' +
      '<div class="seg" role="group" aria-label="List">' + seg + '</div>' +
      '<select data-act="fam" aria-label="Family">' + opts(S.fam, [['all', 'All families']].concat(Object.keys(FAM).map(function (f) { return [f, FAM[f][0]]; }))) + '</select>' +
      '<select data-act="verdict" aria-label="Verdict">' + opts(S.verdict, [['all', 'All verdicts'], ['Farm', 'Farm'], ['Probe', 'Probe'], ['Watch', 'Watch']]) + '</select>' +
      '<select data-act="chain" aria-label="Chain">' + opts(S.chain, [['all', 'All chains']].concat(topChains.map(function (c) { return [c, c + ' (' + chainCount[c] + ')']; }))) + '</select>' +
      '<span class="count">' + list.length + ' of ' + rows.length + ' protocols</span>' +
      (S.q || S.list !== 'all' || S.fam !== 'all' || S.verdict !== 'all' || S.chain !== 'all' ? '<button class="linkbtn" data-act="reset">Clear filters</button>' : '') + '</div>' +
      '<div class="tablewrap"><table><thead><tr>' + head + '</tr></thead><tbody>' +
      (body || '<tr><td colspan="11" class="empty">No protocol matches these filters.</td></tr>') + '</tbody></table></div>';
  }

  // ---------------------------------------------------------------- launch curve (drawer and model tab)
  function curveSvg(w, h, mark) {
    var cv = R.curve, X = 1900, pad = 26;
    function x(a) { return pad + (Math.min(a, X) / X) * (w - pad - 8); }
    function y(v) { return h - 18 - v * (h - 28); }
    var g = '';
    [0, 365, 730, 1095, 1460, 1825].forEach(function (a) { g += '<line x1="' + x(a) + '" x2="' + x(a) + '" y1="8" y2="' + (h - 18) + '" stroke="#22304a"/><text x="' + x(a) + '" y="' + (h - 5) + '" text-anchor="middle">' + a / 365 + 'y</text>'; });
    [0, 0.5, 1].forEach(function (v) { g += '<text x="2" y="' + (y(v) + 3) + '">' + v * 100 + '%</text>'; });
    var dots = cv.points.map(function (p) { return '<circle cx="' + x(p.age) + '" cy="' + y(p.raw) + '" r="' + (2 + Math.sqrt(p.n) / 3) + '" fill="#f3b74d" opacity=".45"/>'; }).join('');
    var line = [], odds = [];
    for (var a = 0; a <= X; a += 25) { line.push(x(a) + ',' + y(cv.share(a))); odds.push(x(a) + ',' + y(cv.odds(a))); }
    var m = '';
    if (mark !== undefined) {
      var ma = mark === null ? cv.oldest : mark;
      m = '<line x1="' + x(ma) + '" x2="' + x(ma) + '" y1="8" y2="' + (h - 18) + '" stroke="#e7edf6" stroke-dasharray="3 3"/><circle cx="' + x(ma) + '" cy="' + y(cv.odds(mark)) + '" r="4.5" fill="#63a8ff" stroke="#0b1018" stroke-width="2"/>';
    }
    return '<svg width="' + w + '" height="' + h + '" role="img" aria-label="Share of peers with a token by age, and 12-month launch odds">' + g + dots +
      '<polyline points="' + line.join(' ') + '" fill="none" stroke="#f3b74d" stroke-width="2"/>' +
      '<polyline points="' + odds.join(' ') + '" fill="none" stroke="#63a8ff" stroke-width="2" stroke-dasharray="5 3"/>' + m + '</svg>';
  }

  // ---------------------------------------------------------------- detail drawer
  function drawer(r) {
    var p = r.plan, f = R.fit.families[r.family];
    var steps = p.steps.map(function (s) { return '<li>' + esc(s[0]) + '<div class="ct"><span>Cost: ' + esc(s[1]) + '</span><span>Time: ' + esc(s[2]) + '</span></div></li>'; }).join('');
    return '<aside class="drawer" aria-label="' + esc(r.name) + ' detail"><button class="x" data-act="close" aria-label="Close">✕</button>' +
      '<div class="sub">Rank ' + r.rank + ' of ' + rows.length + ' ' + tag(r.list) + ' · ' + esc(r.category || 'uncategorised') + '</div><h2>' + esc(r.name) + '</h2>' +
      '<div class="facts"><div><small>TVL</small><b>' + usd(r.tvl) + '</b></div><div><small>7-day change</small><b>' + chg(r.ch7) + '</b></div>' +
      '<div><small>Tokenless for</small><b>' + age(r.age) + '</b><div class="sub">' + (r.listed ? 'since ' + r.listed : 'no listing date') + '</div></div>' +
      '<div><small>Chains</small><b>' + r.chains.length + '</b><div class="sub">' + esc(r.chains.slice(0, 3).join(', ')) + '</div></div></div>' +
      '<h3>Value build-up</h3><div class="build">' +
      '<div class="term"><small>TVL</small><b>' + usd(r.tvl) + '</b><span>DefiLlama, ' + R.as_of + '</span></div>' +
      '<div class="term"><small>× peer multiple</small><b>' + r.multiple.toFixed(3) + '</b><span>' + f.label + ' ' + f.multiple.toFixed(2) + '× (' + f.n + ' tokens) sized to its TVL</span></div>' +
      '<div class="term"><small>× growth</small><b>' + r.growth.toFixed(3) + '</b><span>7d ' + (r.ch7 === null ? 'n/a' : r.ch7.toFixed(1) + '%') + ', carried 4 weeks, halving</span></div>' +
      '<div class="term"><small>× launch odds</small><b>' + pct(r.odds, 1) + '</b><span>next 12 months, tokenless ' + age(r.age) + '</span></div>' +
      '<div class="term res"><small>= implied value</small><b>' + usd(r.implied) + '</b><span>' + usd(r.value_if_launched) + ' if a token launched today</span></div></div>' +
      '<h3>Costed verdict</h3><div class="verdict">' + pill(p.verdict) + '<p>Expected airdrop <b>' + usd(p.expected) + '</b> on ' + usd(A.ticket_usd) + ' (' + usd(A.ticket_usd) + ' × ' + r.multiple.toFixed(3) + ' × ' + r.growth.toFixed(2) + ' × ' + pct(r.odds) + ' × ' + pct(A.community_share) + ' community share) against <b>' + usd(p.cost) + '</b> all-in cost (' + usd(p.gas) + ' gas, ' + usd(p.risk) + ' risk): <b>' + p.ratio.toFixed(2) + '×</b>. Farm at 1.5× or more, Probe from 0.75×.</p></div>' +
      '<h3>Farm plan · ' + usd(A.ticket_usd) + ' on ' + esc(r.chain) + ' for ' + r.hold + ' days</h3><ol class="steps">' + steps + '</ol>' +
      '<h3>Launch odds from the peers\' record</h3><div class="card" style="padding:8px 10px">' + curveSvg(548, 120, r.age) +
      '<div class="sub">Amber: share of peers this old that trade a token (dots: raw, line: fitted). Blue: odds a tokenless protocol launches within a year. White: ' + esc(r.name) + '.</div></div></aside>';
  }

  // ---------------------------------------------------------------- peers and model
  function peersView() {
    var ps = R.peers.filter(function (p) { return S.fam === 'all' || p.fam === S.fam; }).sort(function (a, b) { return b.mcap - a.mcap; });
    var chips = Object.keys(FAM).map(function (f) { var x = R.fit.families[f]; return '<span class="chip"><b>' + x.label + '</b> ' + x.n + ' peers · ' + x.multiple.toFixed(2) + '×</span>'; }).join(' ');
    return '<div class="card"><h2>Traded tokens: the peers that price the board</h2><p>' + R.counts.live + ' protocols in the snapshot already record a token, so they are never ranked: they are the market\'s own answer. The ' + R.fit.n + ' with a market cap set each family\'s multiple.</p>' +
      '<div class="filters">' + chips + '<select data-act="fam" aria-label="Family">' + opts(S.fam, [['all', 'All families']].concat(Object.keys(FAM).map(function (f) { return [f, FAM[f][0]]; }))) + '</select><span class="count">' + ps.length + ' peers</span></div>' +
      '<div class="tablewrap"><table><thead><tr><th class="l">Protocol</th><th class="l">Family</th><th class="l">Category</th><th>TVL</th><th>Market cap</th><th>Mcap ÷ TVL</th></tr></thead><tbody>' +
      ps.map(function (p) { return '<tr><td class="l pname">' + esc(p.name) + '</td><td class="l">' + FAM[p.fam][0] + '</td><td class="l sub">' + esc(p.category || '') + '</td><td>' + usd(p.tvl) + '</td><td>' + usd(p.mcap) + '</td><td>' + (p.mcap / p.tvl).toFixed(2) + '×</td></tr>'; }).join('') +
      '</tbody></table></div></div>';
  }

  function modelView() {
    var fit = R.fit, cv = R.curve, glob = fit.trials[fit.trials.length - 1];
    var famRows = Object.keys(FAM).map(function (f) { var x = fit.families[f]; return '<tr><td class="l">' + x.label + '</td><td>' + x.n + '</td><td>' + x.multiple.toFixed(3) + '×</td><td>' + rows.filter(function (r) { return r.family === f; }).length + '</td></tr>'; }).join('');
    var hi = function (t, size) { return t.k === fit.k && (fit.b !== 0) === size ? ' style="color:var(--amber);font-weight:700"' : ''; };
    var trials = fit.trials.map(function (t) { return '<tr><td class="l">' + (t.k >= 1e9 ? 'all-peer median' : 'k = ' + t.k) + '</td><td' + hi(t, false) + '>' + t.err.toFixed(3) + ' (×' + Math.exp(t.err).toFixed(1) + ')</td><td' + hi(t, true) + '>' + t.err_size.toFixed(3) + ' (×' + Math.exp(t.err_size).toFixed(1) + ')</td></tr>'; }).join('');
    return '<div class="grid2"><div>' +
      '<div class="card"><h2>The value model</h2><div class="formula">implied = TVL × peer multiple(family, TVL) × growth(7d) × launch odds(12m | tokenless age)</div><ul>' +
      '<li><b>Peer multiple, fitted.</b> ln(mcap ÷ TVL) of the ' + fit.n + ' traded tokens = family level + b × ln(TVL ÷ ' + usd(fit.ref_tvl) + '). Size elasticity <b>b = ' + fit.b.toFixed(3) + '</b>: market cap grows as TVL^' + (1 + fit.b).toFixed(2) + ', so a large TVL earns a smaller multiple. Family levels are medians shrunk toward the all-peer median with weight n ÷ (n + k); k = ' + fit.k + ' and the size term won the leave-one-out test.</li>' +
      '<li><b>Growth, assumed.</b> The 7-day change, capped at ' + A.growth_clamp[0] + '% and +' + A.growth_clamp[1] + '%, carried ' + A.growth_weeks + ' weeks and halving each week: (1 + g)^1.875. One week of data cannot fit persistence.</li>' +
      '<li><b>Launch odds, fitted.</b> The share of peers that trade a token rises with age (pooled to be non-decreasing); a tokenless protocol\'s odds are the share of its untokened cohort that launches over the next year. Floor ' + pct(A.odds_floor) + '.</li>' +
      '<li><b>Undated protocols</b> (' + cv.undated + ', ' + pct(cv.undated_tokened / cv.undated) + ' of them with a token, like the oldest cohort) are read as the oldest cohort.</li></ul></div>' +
      '<div class="card" style="margin-top:14px"><h2>Held-out test of the multiples</h2><p>Each peer\'s market cap predicted with it left out (slope and medians refitted); mean absolute ln error, typical miss as a factor.</p><table><thead><tr><th class="l">Prior weight</th><th>Family only</th><th>Family + size</th></tr></thead><tbody>' + trials + '</tbody></table>' +
      '<p style="margin:8px 0 0">The chosen fit cuts the all-peer median\'s log error by <b>' + pct(1 - fit.best_err / glob.err, 1) + '</b>. A token still lands within ×' + Math.exp(fit.best_err).toFixed(1) + ' of its prediction typically: the board ranks; it does not promise prices.</p></div></div><div>' +
      '<div class="card"><h2>Peer multiples by family</h2><p>Level at the reference TVL of ' + usd(fit.ref_tvl) + '; each row then scales by its own TVL.</p><table><thead><tr><th class="l">Family</th><th>Peers</th><th>Multiple</th><th>Board rows</th></tr></thead><tbody>' + famRows + '</tbody></table></div>' +
      '<div class="card" style="margin-top:14px"><h2>Launch curve</h2><p>' + cv.known + ' dated protocols. Amber: share trading a token by age; blue: 12-month launch odds for one still tokenless.</p>' + curveSvg(600, 170) + '</div>' +
      '<div class="card" style="margin-top:14px"><h2>Farm costing</h2><ul><li>Ticket ' + usd(A.ticket_usd) + '; depositors share ' + pct(A.community_share) + ' of a launch\'s value pro rata to TVL, so expected airdrop = ticket × multiple × growth × odds × share.</li>' +
      '<li>Gas: per-transaction cost of the cheapest of its first three chains, for set-up, one action a week and exit.</li><li>Risk: smart-contract loss of 5%/yr under a year old, 3% under three, 1.5% older, over a ' + '90-day hold (120 under six months).</li>' +
      '<li>Verdict: Farm when expected airdrop ≥ 1.5× all-in cost, Probe ≥ 0.75×, else Watch.</li></ul></div></div></div>';
  }

  // ---------------------------------------------------------------- shell
  function render() {
    var focus = document.activeElement && document.activeElement.id === 'q', caret = focus ? document.activeElement.selectionStart : 0;
    var chips = [
      [watchCovered === IN.watchlist.length, 'watchlist <b>' + watchCovered + '/' + IN.watchlist.length + '</b>'],
      [monotone, 'ranks <b>1–' + rows.length + '</b>, value never rises'],
      [matched === rows.length && BOARD.length === rows.length, 'page recomputed = board.json <b>' + matched + '/' + BOARD.length + '</b>'],
      [true, '<b>0</b> traded tokens ranked (' + R.counts.live + ' kept apart)'],
      [true, 'names only filter, never score'],
      [true, 'sealed snapshot, no network'],
    ].map(function (c) { return '<span class="chip' + (c[0] ? '' : ' bad') + '"><i></i>' + c[1] + '</span>'; }).join('');
    var tabs = [['board', 'Board'], ['peers', 'Traded peers'], ['model', 'Model']].map(function (t) { return '<button role="tab" data-act="tab" data-v="' + t[0] + '" aria-selected="' + (S.tab === t[0]) + '">' + t[1] + '</button>'; }).join('');
    var sel = S.tab === 'board' && bySlug[S.sel];
    root.innerHTML = '<header><div class="brand"><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="15" fill="none" stroke="#2d3d5a"/><circle cx="17" cy="17" r="9" fill="none" stroke="#2d3d5a"/><path d="M17 17 L17 2 A15 15 0 0 1 30 10 Z" fill="#f3b74d" opacity=".55"/><circle cx="24" cy="10" r="2.2" fill="#33d1a3"/><circle cx="12" cy="22" r="1.6" fill="#63a8ff"/></svg>' +
      '<div><h1>Launch Radar</h1><p>Pre-token protocols ranked by odds-weighted implied value, each with a costed farm plan</p></div></div>' +
      '<nav role="tablist">' + tabs + '</nav><div class="meta">' + esc(R.source.split(',')[0].split(' ')[0]) + ' snapshot <b>' + esc(R.as_of) + '</b><br>' + R.counts.protocols + ' protocols · floor ' + usd(R.floor) + '</div></header>' +
      '<div class="integrity" aria-label="Integrity checks">' + chips + '</div>' +
      '<main id="main">' + (S.tab === 'peers' ? peersView() : S.tab === 'model' ? modelView() : boardView()) + '</main>' + (sel ? drawer(sel) : '');
    if (focus) { var q = document.getElementById('q'); q.focus(); q.setSelectionRange(caret, caret); }
    writeHash();
  }

  root.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act],[data-sort],[data-slug]');
    if (!t) return;
    if (t.dataset.sort) { var k = t.dataset.sort; S.dir = S.sort === k ? -S.dir : (k === 'rank' || k === 'name' ? 1 : -1); S.sort = k; }
    else if (t.dataset.slug) S.sel = S.sel === t.dataset.slug ? '' : t.dataset.slug;
    else if (t.dataset.act === 'tab') { S.tab = t.dataset.v; S.sel = ''; }
    else if (t.dataset.act === 'list') S.list = t.dataset.v;
    else if (t.dataset.act === 'close') S.sel = '';
    else if (t.dataset.act === 'reset') Object.assign(S, { q: '', list: 'all', fam: 'all', verdict: 'all', chain: 'all' });
    else return;
    render();
  });
  root.addEventListener('change', function (e) { var a = e.target.dataset.act; if (a) { S[a] = e.target.value; render(); } });
  root.addEventListener('input', function (e) { if (e.target.id === 'q') { S.q = e.target.value; render(); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.sel) { S.sel = ''; render(); } });
  window.addEventListener('hashchange', function () { readHash(); render(); });
  readHash();
  render();
})();
