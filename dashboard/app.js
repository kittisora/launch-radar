/* Launch Radar v2 page. It re-runs model.js on the snapshot main.ts wrote into data.js, checks every row
   against board.json's (slug, rank, value, net per hour), then renders the ledger and the ranked board, a
   detail drawer per protocol, the model card and the priced peers. State lives in the URL hash. No network. */
(function () {
  'use strict';
  var M = window.RadarModel, IN = window.RADAR_INPUT, BOARD = window.RADAR_BOARD || [];
  var root = document.getElementById('app');
  if (!M || !IN) { root.textContent = 'data.js is missing: run main.ts first.'; return; }

  var R = M.scoreSnapshot(IN), rows = R.rows, usd = M.usd, A = M.ASSUME, FAM = M.FAMILIES, L = R.ledger;
  var bySlug = {}, card = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });
  R.card.forEach(function (c) { card[c.key] = c; });
  var matched = BOARD.filter(function (t) {
    var r = bySlug[t[0]];
    return r && r.rank === t[1] && r.implied === t[2] && Math.round(r.plan.per_hour * 100) / 100 === t[3];
  }).length;
  var watchCovered = IN.watchlist.filter(function (s) { return bySlug[s]; }).length;
  var tradedRanked = IN.protocols.filter(function (p) { return bySlug[p.slug] && !M.isPreToken(p); }).length;
  var monotone = rows.every(function (r, i) { return i === 0 || r.implied <= rows[i - 1].implied; });
  var ledgerSum = L.buckets.reduce(function (s, b) { return s + b.n; }, 0);
  var keptTerms = R.card.filter(function (c) { return c.kept; }).length;
  var verdicts = { Farm: 0, Probe: 0, Watch: 0 }, lists = { watch: 0, early: 0, offlist: 0 };
  rows.forEach(function (r) { verdicts[r.plan.verdict]++; lists[r.list]++; });
  var LIST_NAME = { watch: 'Watchlist', early: 'Early', offlist: 'Off-list' };
  var GROUPS = { board: 'ranked on the board', live: 'live tokens, kept off', aside: 'set aside by the house rule' };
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
  function signed(n) { return (n < 0 ? '−' : '') + usd(Math.abs(n)); }
  function hourly(n) { return (n < 0 ? '−$' : '$') + Math.abs(n).toFixed(Math.abs(n) < 9.95 ? 1 : 0) + '/h'; }
  function perHour(p) { return '<span class="' + (p.per_hour > 0 ? 'up' : 'down') + '">' + hourly(p.per_hour) + '</span>'; }
  function tag(list) { return '<span class="tag ' + list + '">' + LIST_NAME[list] + '</span>'; }
  function pill(v) { return '<span class="pill ' + v + '">' + v + '</span>'; }
  function verdictTag(c) { return c.kept ? '<span class="ok">Kept</span>' : '<span class="no">Dropped</span>'; }
  function opts(cur, pairs) { return pairs.map(function (p) { return '<option value="' + esc(p[0]) + '"' + (cur === p[0] ? ' selected' : '') + '>' + esc(p[1]) + '</option>'; }).join(''); }
  function famOpts() { return opts(S.fam, [['all', 'All families']].concat(Object.keys(FAM).map(function (f) { return [f, FAM[f][0]]; }))); }

  // ---------------------------------------------------------------- board
  var KEYS = {
    rank: function (r) { return r.rank; }, name: function (r) { return r.name.toLowerCase(); }, tvl: function (r) { return r.tvl; },
    ch7: function (r) { return r.ch7 === null ? -1e9 : r.ch7; }, age: function (r) { return r.age === null ? 1e6 : r.age; },
    multiple: function (r) { return r.multiple; }, odds: function (r) { return r.odds; }, implied: function (r) { return r.implied; },
    perhour: function (r) { return r.plan.per_hour; },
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

  /** Every protocol of the snapshot, once: the buckets as one bar, then grouped with their counts. */
  function ledgerCard() {
    var sums = {}, bar = L.buckets.map(function (b) {
      sums[b.group] = (sums[b.group] || 0) + b.n;
      return '<i class="g-' + b.group + '" style="flex:' + b.n + '" title="' + esc(b.label) + ': ' + b.n + '"></i>';
    }).join('');
    var cols = Object.keys(GROUPS).map(function (g) {
      var items = L.buckets.filter(function (b) { return b.group === g; }).map(function (b) {
        return '<span' + (g === 'board' ? ' data-act="list" data-v="' + b.key + '"' : '') + '>' + esc(b.label) + ' <b>' + b.n + '</b></span>';
      });
      return '<div><b class="t-' + g + '">' + sums[g] + '</b> ' + GROUPS[g] + '<div class="sub">' + items.join(' · ') + '</div></div>';
    }).join('');
    return '<div class="kpi ledger"><small>Ledger: every protocol in the snapshot, in exactly one bucket</small>' +
      '<strong>' + L.total + ' = ' + sums.board + ' + ' + sums.live + ' + ' + sums.aside + (ledgerSum === IN.protocols.length ? ' <em class="ok">sum checked</em>' : ' <em class="no">does not add up</em>') + '</strong>' +
      '<div class="lgbar">' + bar + '</div><div class="lgcols">' + cols + '</div></div>';
  }

  function kpis() {
    var top = rows[0], best = rows.reduce(function (a, r) { return r.plan.per_hour > a.plan.per_hour ? r : a; });
    var bar = ['Farm', 'Probe', 'Watch'].map(function (v) { return '<i style="flex:' + verdicts[v] + ';background:' + VCOL[v] + '"></i>'; }).join('');
    return '<section class="kpis">' + ledgerCard() +
      '<div class="kpi"><small>Rank 1 by implied value</small><strong style="color:var(--amber)">' + usd(top.implied) + '</strong><span>' + esc(top.name) + ' · ' + pct(top.odds) + ' launch odds · ' + usd(top.value_if_launched) + ' if launched today · ' + rows.length + ' ranked</span></div>' +
      '<div class="kpi"><small>Farm verdicts, ' + usd(A.ticket_usd) + ' ticket</small><div class="vbar">' + bar + '</div><span><b style="color:var(--teal)">' + verdicts.Farm + ' Farm</b> (net ≥ ' + usd(A.hourly_bar_usd) + '/h) · <b style="color:var(--sky)">' + verdicts.Probe + ' Probe</b> · ' + verdicts.Watch + ' Watch<br>best: <b data-slug="' + esc(best.slug) + '" class="link">' + esc(best.name) + '</b> ' + signed(best.plan.net) + ' net in ' + best.plan.hours.toFixed(1) + ' h = ' + hourly(best.plan.per_hour) + '</span></div>' +
      '</section>';
  }

  function boardView() {
    var list = filtered(), max = rows[0].implied;
    var seg = [['all', 'All ' + rows.length], ['watch', 'Watchlist ' + lists.watch], ['early', 'Early ' + lists.early], ['offlist', 'Off-list ' + lists.offlist]]
      .map(function (s) { return '<button data-act="list" data-v="' + s[0] + '" aria-pressed="' + (S.list === s[0]) + '">' + s[1] + '</button>'; }).join('');
    var cols = [['rank', '#', 'l'], ['name', 'Protocol', 'l'], [null, 'Category', 'l'], [null, 'Farm chain', 'l'], ['tvl', 'TVL'], ['ch7', '7d'], ['age', 'Tokenless'],
      ['multiple', 'Peer ×'], ['odds', 'Odds 12m'], ['implied', 'Implied value'], ['perhour', 'Net / hour'], [null, 'Verdict']];
    var head = cols.map(function (c) {
      var on = S.sort === c[0];
      return '<th class="' + (c[2] || '') + (on ? ' on' : '') + '"' + (c[0] ? ' data-sort="' + c[0] + '"' : '') + '>' + c[1] + (on ? (S.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>';
    }).join('');
    var body = list.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (S.sel === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="rank l">' + r.rank + '</td><td class="l"><span class="pname">' + esc(r.name) + '</span>' + tag(r.list) + '</td>' +
        '<td class="l sub">' + esc(r.category || 'uncategorised') + '</td><td class="l sub">' + esc(r.chain) + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') + '</td>' +
        '<td>' + usd(r.tvl) + '</td><td>' + chg(r.ch7) + '</td><td>' + age(r.age) + '</td><td>' + r.multiple.toFixed(3) + '×</td>' +
        '<td><span class="odds">' + pct(r.odds) + '<em><i style="width:' + Math.round(r.odds * 100) + '%"></i></em></span></td>' +
        '<td><span class="val">' + usd(r.implied) + '<em style="width:' + Math.round(4 + 60 * Math.sqrt(r.implied / max)) + 'px"></em></span></td>' +
        '<td class="nph">' + perHour(r.plan) + '</td><td>' + pill(r.plan.verdict) + '</td></tr>';
    }).join('');
    var active = [S.list !== 'all' && LIST_NAME[S.list], S.fam !== 'all' && FAM[S.fam][0], S.verdict !== 'all' && S.verdict + ' verdicts', S.chain !== 'all' && 'on ' + S.chain, S.q && '“' + S.q + '”']
      .filter(Boolean).concat(S.sort !== 'rank' ? ['sorted by ' + cols.filter(function (c) { return c[0] === S.sort; })[0][1] + (S.dir > 0 ? ' ▲' : ' ▼')] : []);
    return kpis() +
      '<div class="filters" role="search"><input id="q" type="search" placeholder="Search protocol, category or chain" value="' + esc(S.q) + '" aria-label="Search">' +
      '<div class="seg" role="group" aria-label="List">' + seg + '</div>' +
      '<select data-act="fam" aria-label="Family">' + famOpts() + '</select>' +
      '<select data-act="verdict" aria-label="Verdict">' + opts(S.verdict, [['all', 'All verdicts'], ['Farm', 'Farm'], ['Probe', 'Probe'], ['Watch', 'Watch']]) + '</select>' +
      '<select data-act="chain" aria-label="Chain">' + opts(S.chain, [['all', 'All chains']].concat(topChains.map(function (c) { return [c, c + ' (' + chainCount[c] + ')']; }))) + '</select>' +
      '<span class="count"><b>' + list.length + '</b> of ' + rows.length + ' protocols' + (active.length ? ' · ' + esc(active.join(' · ')) : '') + '</span>' +
      (active.length ? '<button class="linkbtn" data-act="reset">Clear</button>' : '') + '</div>' +
      '<div class="tablewrap"><table class="board"><thead><tr>' + head + '</tr></thead><tbody>' +
      (body || '<tr><td colspan="12" class="empty">No protocol matches these filters.</td></tr>') + '</tbody></table></div>';
  }

  // ---------------------------------------------------------------- launch curve (model tab)
  function curveSvg(w, h) {
    var cv = R.curve, X = 1900, pad = 26;
    function x(a) { return pad + (Math.min(a, X) / X) * (w - pad - 8); }
    function y(v) { return h - 18 - v * (h - 28); }
    var g = '';
    [0, 365, 730, 1095, 1460, 1825].forEach(function (a) { g += '<line x1="' + x(a) + '" x2="' + x(a) + '" y1="8" y2="' + (h - 18) + '" stroke="#22304a"/><text x="' + x(a) + '" y="' + (h - 5) + '" text-anchor="middle">' + a / 365 + 'y</text>'; });
    [0, 0.5, 1].forEach(function (v) { g += '<text x="2" y="' + (y(v) + 3) + '">' + v * 100 + '%</text>'; });
    var dots = cv.points.map(function (p) { return '<circle cx="' + x(p.age) + '" cy="' + y(p.raw) + '" r="' + (2 + Math.sqrt(p.n) / 3) + '" fill="#f3b74d" opacity=".45"/>'; }).join('');
    var line = [], odds = [];
    for (var a = 0; a <= X; a += 25) { line.push(x(a) + ',' + y(cv.share(a))); odds.push(x(a) + ',' + y(cv.odds(a))); }
    return '<svg width="' + w + '" height="' + h + '" role="img" aria-label="Share of protocols with a token by age, and 12-month launch odds">' + g + dots +
      '<polyline points="' + line.join(' ') + '" fill="none" stroke="#f3b74d" stroke-width="2"/>' +
      '<polyline points="' + odds.join(' ') + '" fill="none" stroke="#63a8ff" stroke-width="2" stroke-dasharray="5 3"/></svg>';
  }

  // ---------------------------------------------------------------- detail drawer
  /** The value built term by term with a running total, the costed verdict, then the plan step by step. */
  function drawer(r) {
    var p = r.plan, f = R.fit, run = r.tvl;
    var famPeers = R.peers.filter(function (q) { return q.fam === r.family; }).length;
    function term(key, label, factor, shown, why) {
      run *= factor;
      return '<tr' + (card[key].kept ? '' : ' class="dropped"') + '><td class="l">' + label + '</td><td><b>' + shown + '</b></td><td class="l sub wrap">' + why + '</td><td>' + usd(run) + '</td><td>' + verdictTag(card[key]) + '</td></tr>';
    }
    var build = '<table class="build"><thead><tr><th class="l">Term</th><th>Factor</th><th class="l">From the snapshot</th><th>Running value</th><th>2 held-out tests</th></tr></thead><tbody>' +
      '<tr><td class="l">TVL</td><td><b>' + usd(r.tvl) + '</b></td><td class="l sub">DefiLlama, ' + R.as_of + '</td><td>' + usd(r.tvl) + '</td><td></td></tr>' +
      term('family', '× family level', r.terms.family, r.terms.family.toFixed(3) + '×', FAM[r.family][0] + ': median mcap ÷ TVL of ' + famPeers + ' traded peers, shrunk k = ' + f.k.toFixed(1)) +
      term('size', '× size term', r.terms.size, r.terms.size.toFixed(3) + '×', '(TVL ÷ ' + usd(Math.exp(f.lt0)) + ')^' + f.b.toFixed(3) + ': smaller protocols earn a larger multiple') +
      term('growth', '× 7-day growth', r.terms.growth, r.terms.growth.toFixed(3) + '×', '7d ' + (r.ch7 === null ? 'n/a' : (r.ch7 > 0 ? '+' : '') + r.ch7.toFixed(1) + '%') + (card.growth.kept ? ', fitted c = ' + f.c.toFixed(2) : ': failed both tests, so it counts ×1')) +
      term('age', '× launch odds', r.odds, pct(r.odds, 1), 'next 12 months, tokenless ' + age(r.age) + (r.listed ? ' (listed ' + r.listed + ')' : ' (undated: read as the oldest cohort)')) +
      '<tr class="res"><td class="l">= implied value</td><td><b>' + usd(r.implied) + '</b></td><td class="l sub">' + usd(r.value_if_launched) + ' if a token launched today</td><td>rank ' + r.rank + '</td><td></td></tr></tbody></table>';
    var eq = [['Expected airdrop', usd(p.expected)], ['−'], ['All-in cost', usd(p.cost)], ['='], ['Net value', signed(p.net)], ['÷'], ['Hands-on', p.hours.toFixed(1) + ' h'], ['='], ['Net per hour', hourly(p.per_hour)]]
      .map(function (e) { return e.length === 1 ? '<i>' + e[0] + '</i>' : '<span><small>' + e[0] + '</small><b>' + e[1] + '</b></span>'; }).join('');
    var steps = p.steps.map(function (s, i) {
      return '<tr><td class="rank">' + (i + 1) + '</td><td class="l wrap">' + esc(s.text) + '<div class="sub">' + esc(s.what) + '</div></td><td>' + usd(s.usd) + '</td><td>' + (s.min ? s.min + ' min' : '—') + '</td><td class="l sub">' + esc(s.when) + '</td></tr>';
    }).join('');
    return '<aside class="drawer" aria-label="' + esc(r.name) + ' detail"><button class="x" data-act="close" aria-label="Close">✕</button>' +
      '<div class="sub">Rank ' + r.rank + ' of ' + rows.length + ' ' + tag(r.list) + ' · ' + esc(r.category || 'uncategorised') + ' · ' + FAM[r.family][0] + ' family · ' + r.chains.length + ' chain' + (r.chains.length > 1 ? 's' : '') + ': ' + esc(r.chains.slice(0, 4).join(', ')) + '</div>' +
      '<h2>' + esc(r.name) + ' <span class="hval">' + usd(r.implied) + ' implied · ' + hourly(p.per_hour) + ' · ' + p.verdict + '</span></h2>' +
      '<h3>Value build-up, term by term</h3>' + build +
      '<h3>Costed verdict · ' + usd(A.ticket_usd) + ' ticket</h3><div class="verdict">' + pill(p.verdict) + '<div><div class="eq">' + eq + '</div>' +
      '<p>Airdrop = ' + usd(A.ticket_usd) + ' × ' + r.multiple.toFixed(3) + ' multiple × ' + pct(r.odds) + ' odds × ' + pct(A.community_share) + ' community share. Cost = gas and fees + ' + usd(p.risk) + ' expected contract loss. Farm at ' + usd(A.hourly_bar_usd) + '/h or more, Probe while net is positive, else Watch.</p></div></div>' +
      '<h3>Farm plan · ' + esc(r.chain) + ' · ' + r.hold + ' days</h3><table class="plan"><thead><tr><th>#</th><th class="l">Step</th><th>Cost</th><th>Hands-on</th><th class="l">Elapsed</th></tr></thead><tbody>' + steps +
      '<tr class="res"><td></td><td class="l">All-in: ' + p.steps.length + ' steps</td><td>' + usd(p.cost) + '</td><td>' + p.hours.toFixed(1) + ' h</td><td class="l">' + r.hold + ' days</td></tr></tbody></table></aside>';
  }

  // ---------------------------------------------------------------- model card, ledger, peers
  function modelView() {
    var fit = R.fit;
    function errs(e) { var d = e[1] / e[0] - 1; return e[0].toFixed(3) + ' → <b>' + e[1].toFixed(3) + '</b> <span class="' + (d < 0 ? 'up' : 'down') + '">' + (d > 0 ? '+' : '') + pct(d, 1) + '</span>'; }
    var cardRows = R.card.map(function (c) {
      return '<tr' + (c.kept ? '' : ' class="dropped"') + '><td class="l"><b>' + c.term + '</b><div class="sub">' + c.part + ', ' + c.n + ' items</div></td><td class="l wrap">' + esc(c.param) + '</td><td>' + errs(c.loo) + '</td><td>' + errs(c.blocks) + '</td><td>' + verdictTag(c) + '</td></tr>';
    }).join('');
    var famRows = Object.keys(FAM).map(function (f) {
      return '<tr><td class="l">' + FAM[f][0] + '</td><td>' + R.peers.filter(function (p) { return p.fam === f; }).length + '</td><td>' + Math.exp(fit.levelLn(f)).toFixed(3) + '×</td><td>' + rows.filter(function (r) { return r.family === f; }).length + '</td></tr>';
    }).join('');
    var ledgerRows = L.buckets.map(function (b) { return '<tr><td class="l"><i class="dot g-' + b.group + '"></i>' + esc(b.label) + '</td><td class="l sub">' + GROUPS[b.group] + '</td><td>' + b.n + '</td></tr>'; }).join('');
    return '<div class="grid2"><div>' +
      '<div class="card"><h2>Model card: every term fitted, then tested held-out twice</h2><div class="formula">implied = TVL × family level × size term × growth term × launch odds(12m | tokenless age)</div>' +
      '<p>Error without → with the term. Peer multiple: ' + card.family.metric + ' over ' + card.family.n + ' traded tokens; launch odds: ' + card.age.metric + ' over ' + card.age.n + ' dated protocols.</p>' +
      '<table><thead><tr><th class="l">Term</th><th class="l">Fitted parameter</th><th>A: leave-one-out</th><th>B: date blocks</th><th></th></tr></thead><tbody>' + cardRows + '</tbody></table>' +
      '<ul><li><b>A, leave-one-out:</b> every item predicted by a fit made without it.</li><li><b>B, date blocks:</b> items sorted by listing date (undated first), cut into ' + A.date_blocks + ' blocks, each predicted by a fit on the other ' + (A.date_blocks - 1) + ': one era must predict another.</li>' +
      '<li>Every parameter is refitted inside each training set. A term joins only if it lowers the error on <b>both</b> tests against the terms kept before it; a dropped term counts ×1.' + (card.growth.kept ? '' : ' The traded tokens\' market caps do not price a week\'s TVL change, so 7-day growth is shown on every row but not priced.') + '</li></ul></div>' +
      '<div class="card"><h2>Peer multiples by family</h2><p>' + R.counts.peers + ' priced tokens. Level at the reference TVL of ' + usd(Math.exp(fit.lt0)) + ', shrunk with k = ' + fit.k.toFixed(1) + '; each row then scales by (TVL ÷ reference)^' + fit.b.toFixed(3) + '.</p><table><thead><tr><th class="l">Family</th><th>Peers</th><th>Multiple</th><th>Board rows</th></tr></thead><tbody>' + famRows + '</tbody></table></div></div><div>' +
      '<div class="card"><h2>Launch curve</h2><p>' + R.counts.dated + ' dated protocols. Amber: share trading a token by age (dots raw, line pooled to rise); blue: 12-month odds for one still tokenless, floor ' + pct(A.odds_floor) + '.</p>' + curveSvg(600, 150) + '</div>' +
      '<div class="card"><h2>Ledger: ' + L.total + ' protocols, ' + ledgerSum + ' placed</h2><table><tbody>' + ledgerRows + '</tbody></table></div>' +
      '<div class="card"><h2>Farm costing</h2><ul><li>Expected airdrop = ' + usd(A.ticket_usd) + ' ticket × multiple × odds × ' + pct(A.community_share) + ' community share, paid pro rata to TVL.</li>' +
      '<li>All-in cost: ' + usd(A.withdraw_fee_usd) + ' withdrawal fee, gas on the cheapest of its first three chains for every step, fees the action pays, and contract loss of 5%/yr under a year old, 3% under three, 1.5% older.</li>' +
      '<li>Hands-on minutes summed over the steps; Farm at ' + usd(A.hourly_bar_usd) + ' net per hour, Probe while net is positive, else Watch.</li></ul></div></div></div>';
  }

  function peersView() {
    var ps = R.peers.filter(function (p) { return S.fam === 'all' || p.fam === S.fam; }).sort(function (a, b) { return b.mcap - a.mcap; });
    return '<div class="card"><h2>Traded tokens: the peers that price the board</h2><p>' + R.counts.live + ' protocols already record a token, so none is ranked: they are the market\'s own answer. The ' + R.counts.peers + ' with a market cap fit the multiples.</p>' +
      '<div class="filters"><select data-act="fam" aria-label="Family">' + famOpts() + '</select><span class="count">' + ps.length + ' peers</span></div>' +
      '<div class="tablewrap"><table><thead><tr><th class="l">Protocol</th><th class="l">Family</th><th class="l">Category</th><th>TVL</th><th>7d</th><th>Market cap</th><th>Mcap ÷ TVL</th></tr></thead><tbody>' +
      ps.map(function (p) { return '<tr><td class="l pname">' + esc(p.name) + '</td><td class="l">' + FAM[p.fam][0] + '</td><td class="l sub">' + esc(p.category || '') + '</td><td>' + usd(p.tvl) + '</td><td>' + chg(p.ch7) + '</td><td>' + usd(p.mcap) + '</td><td>' + (p.mcap / p.tvl).toFixed(2) + '×</td></tr>'; }).join('') +
      '</tbody></table></div></div>';
  }

  // ---------------------------------------------------------------- shell
  function render() {
    var focus = document.activeElement && document.activeElement.id === 'q', caret = focus ? document.activeElement.selectionStart : 0;
    var chips = [
      [watchCovered === IN.watchlist.length, 'watchlist <b>' + watchCovered + '/' + IN.watchlist.length + '</b>'],
      [monotone, 'ranks <b>1–' + rows.length + '</b>, value never rises'],
      [matched === rows.length && BOARD.length === rows.length, 'page recomputed = board.json <b>' + matched + '/' + BOARD.length + '</b>'],
      [ledgerSum === IN.protocols.length, 'ledger <b>' + ledgerSum + ' = ' + IN.protocols.length + '</b> protocols'],
      [keptTerms > 0, 'terms kept <b>' + keptTerms + '/' + R.card.length + '</b> by 2 held-out tests'],
      [tradedRanked === 0, '<b>' + tradedRanked + '</b> traded tokens ranked'],
      [true, 'names only filter, never score · no network'],
    ].map(function (c) { return '<span class="chip' + (c[0] ? '' : ' bad') + '"><i></i>' + c[1] + '</span>'; }).join('');
    var tabs = [['board', 'Board'], ['model', 'Model card'], ['peers', 'Traded peers']].map(function (t) { return '<button role="tab" data-act="tab" data-v="' + t[0] + '" aria-selected="' + (S.tab === t[0]) + '">' + t[1] + '</button>'; }).join('');
    var sel = S.tab === 'board' && bySlug[S.sel];
    root.innerHTML = '<header><div class="brand"><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="15" fill="none" stroke="#2d3d5a"/><circle cx="17" cy="17" r="9" fill="none" stroke="#2d3d5a"/><path d="M17 17 L17 2 A15 15 0 0 1 30 10 Z" fill="#f3b74d" opacity=".55"/><circle cx="24" cy="10" r="2.2" fill="#33d1a3"/><circle cx="12" cy="22" r="1.6" fill="#63a8ff"/></svg>' +
      '<div><h1>Launch Radar <span class="ver">v2</span></h1><p>Pre-token protocols ranked by odds-weighted implied value, each with a costed farm plan</p></div></div>' +
      '<nav role="tablist">' + tabs + '</nav><div class="meta">' + esc(R.source.split(' ')[0]) + ' snapshot <b>' + esc(R.as_of) + '</b><br>' + R.counts.protocols + ' protocols · floor ' + usd(R.floor) + '</div></header>' +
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
    else if (t.dataset.act === 'reset') Object.assign(S, { q: '', list: 'all', fam: 'all', verdict: 'all', chain: 'all', sort: 'rank', dir: 1 });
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
