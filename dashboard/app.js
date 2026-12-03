/* Launch Radar v3 page. It reruns model.js on the snapshot in data.js, checks every row against board.json,
   then renders the evidence, the ranked board, a detail drawer per protocol and the traded tokens. */
(function () {
  'use strict';
  var M = window.RadarModel, IN = window.RADAR_INPUT, BOARD = window.RADAR_BOARD || [];
  var root = document.getElementById('app');
  if (!M || !IN) { root.textContent = 'data.js is missing: run main.ts first.'; return; }

  var R = M.scoreSnapshot(IN), rows = R.rows, usd = M.usd, A = M.ASSUME, FAM = M.FAMILIES, L = R.ledger, G = R.range;
  var bySlug = {}, card = {}, lists = { watch: 0, early: 0, offlist: 0 }, kept = { multiple: 0, odds: 0 }, controls = 0;
  rows.forEach(function (r) { bySlug[r.slug] = r; lists[r.list]++; });
  R.card.forEach(function (c) { card[c.part + '.' + c.key] = c; if (c.kept) { if (c.key === 'control') controls++; else kept[c.part]++; } });
  // checked at the default ticket, before the page reprices anything
  var matched = BOARD.filter(function (t) {
    var r = bySlug[t[0]];
    return r && r.rank === t[1] && r.implied === t[2] && Math.round(r.plan.per_hour * 100) / 100 === t[3];
  }).length;
  var watchCovered = IN.watchlist.filter(function (s) { return bySlug[s]; }).length;
  var tradedRanked = IN.protocols.filter(function (p) { return bySlug[p.slug] && !M.isPreToken(p); }).length;
  var monotone = rows.every(function (r, i) { return i === 0 || r.implied <= rows[i - 1].implied; });
  var ledgerSum = L.buckets.reduce(function (s, b) { return s + b.n; }, 0);
  var LIST_NAME = { watch: 'Watchlist', early: 'Early', offlist: 'Off-list' };
  var GROUPS = { board: 'ranked on the board', live: 'trade a token, kept off', aside: 'set aside by the house rule' };
  var TICKETS = [['1000', '$1K'], ['5000', '$5K'], ['25000', '$25K']];

  var DEF = { tab: 'board', q: '', list: 'all', fam: 'all', verdict: 'all', chain: 'all', ticket: String(A.ticket_usd), ev: '1', sort: 'rank', dir: 1, sel: '' };
  var S = Object.assign({}, DEF), priced = A.ticket_usd;
  function readHash() {
    S = Object.assign({}, DEF);
    new URLSearchParams(location.hash.slice(1)).forEach(function (v, k) { if (k in S) S[k] = k === 'dir' ? +v || 1 : v; });
  }
  function writeHash() {
    var p = new URLSearchParams();
    Object.keys(S).forEach(function (k) { if (S[k] !== DEF[k]) p.set(k, S[k]); });
    history.replaceState(null, '', p.toString() ? '#' + p : location.pathname);
  }
  /** Every plan at the chosen ticket: the model's farmPlan, rerun row by row. */
  function reprice() {
    var T = +S.ticket || A.ticket_usd;
    if (T !== priced) { rows.forEach(function (r) { r.plan = M.farmPlan(r, T); }); priced = T; }
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pct(x, d) { return (x * 100).toFixed(d || 0) + '%'; }
  function chg(x) { return x === null ? '<span class="sub">n/a</span>' : '<span class="' + (x >= 0 ? 'up' : 'down') + '">' + (x > 0 ? '+' : '') + x.toFixed(1) + '%</span>'; }
  function age(d) { return d === null ? 'undated' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd'; }
  function signed(n) { return (n < 0 ? '−' : '') + usd(Math.abs(n)); }
  function hourly(n) { return (n < 0 ? '−$' : '$') + Math.abs(n).toFixed(Math.abs(n) < 9.95 ? 1 : 0) + '/h'; }
  function tag(list) { return '<span class="tag ' + list + '">' + LIST_NAME[list] + '</span>'; }
  function pill(v) { return '<span class="pill ' + v + '">' + v + '</span>'; }
  function keptTag(c) { return c.kept ? '<span class="ok">Kept</span>' : '<span class="no">' + (c.key === 'control' ? 'Fails, as it must' : 'Dropped') + '</span>'; }
  function errs(e) { var d = e[1] / e[0] - 1; return '<b>' + e[1].toFixed(3) + '</b> <span class="' + (d < 0 ? 'up' : 'down') + '">' + (d > 0 ? '+' : '') + pct(d, 1) + '</span>'; }
  function opts(cur, pairs) { return pairs.map(function (p) { return '<option value="' + esc(p[0]) + '"' + (cur === p[0] ? ' selected' : '') + '>' + esc(p[1]) + '</option>'; }).join(''); }
  function famOpts() { return opts(S.fam, [['all', 'All families']].concat(Object.keys(FAM).map(function (f) { return [f, FAM[f][0]]; }))); }
  function verdicts() { var v = { Farm: 0, Probe: 0, Watch: 0 }; rows.forEach(function (r) { v[r.plan.verdict]++; }); return v; }

  // --- board: evidence, ledger, table
  var KEYS = {
    rank: function (r) { return r.rank; }, name: function (r) { return r.name.toLowerCase(); }, tvl: function (r) { return r.tvl; },
    ch7: function (r) { return r.ch7 === null ? -1e9 : r.ch7; }, age: function (r) { return r.age === null ? 1e6 : r.age; },
    odds: function (r) { return r.odds; }, launch: function (r) { return r.value_if_launched; }, implied: function (r) { return r.implied; },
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

  /** Six numbers a reader can check the radar by: coverage, the value model's held-out miss against one flat
      multiple, whether the printed range holds, the odds against the base rate, the terms kept, the verdicts. */
  function tiles() {
    var v = verdicts(), best = rows.reduce(function (a, r) { return r.plan.per_hour > a.plan.per_hour ? r : a; }), e = R.err.odds;
    return '<section class="tiles">' + [
      ['Ranked, no token on record', rows.length, watchCovered + '/' + IN.watchlist.length + ' watchlist · ' + lists.early + ' early, under the floor · ' + lists.offlist + ' off-list'],
      ['Value miss, held out', '×' + G.typical.toFixed(2) + ' <small>vs ×' + G.flat.toFixed(2) + ' flat</small>', 'median leave-one-out miss of ' + R.counts.peers + ' traded caps, against one flat multiple'],
      ['Is the printed range honest?', pct(G.holds.loo[0]) + ' · ' + pct(G.holds.loo[1]), 'held-out caps inside P25–P75 · P10–P90 (stated 50% · 80%); by date blocks ' + pct(G.holds.blocks[0]) + ' · ' + pct(G.holds.blocks[1])],
      ['Launch odds, held out', e[1][0].toFixed(3) + ' <small>vs ' + e[0][0].toFixed(3) + '</small>', 'log loss, leave-one-out, ' + R.counts.dated + ' comparable protocols, against the base rate'],
      ['Terms kept by both tests', kept.multiple + ' value · ' + kept.odds + ' odds', 'of 3 + 3 tried' + (card['odds.growth'].kept ? '; 7-day growth kept in the odds' : '') + '; random control kept ' + controls + ' of 2'],
      ['Worth farming, ' + usd(priced) + ' ticket', v.Farm + ' Farm · ' + v.Probe + ' Probe', 'net ≥ ' + usd(A.hourly_bar_usd) + '/h, or net > 0; best: <b class="link" data-slug="' + esc(best.slug) + '">' + esc(best.name) + '</b> ' + hourly(best.plan.per_hour)],
    ].map(function (t) { return '<div class="tile"><small>' + t[0] + '</small><strong>' + t[1] + '</strong><span>' + t[2] + '</span></div>'; }).join('') + '</section>';
  }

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
    return '<div class="card ledger"><div><h3>Ledger: every protocol, in one bucket</h3>' +
      '<strong class="sum">' + L.total + ' = ' + sums.board + ' + ' + sums.live + ' + ' + sums.aside + (ledgerSum === IN.protocols.length ? ' <em class="ok">sum checked</em>' : ' <em class="no">does not add up</em>') + '</strong>' +
      '<div class="lgbar">' + bar + '</div></div>' + cols + '</div>';
  }

  /** One part's forward selection (selectTerms): the error with no term, then each candidate in the order it
      was tried, its fitted parameter, its error on both held-out tests and whether it was kept. */
  function termTable(part, title, what) {
    var cs = R.card.filter(function (c) { return c.part === part; });
    return '<div class="card"><h3>' + title + '</h3><p>' + what + '</p><table class="terms"><thead><tr><th class="l">Term, in the order tried</th><th>A: leave-one-out</th><th>B: date blocks</th><th></th></tr></thead><tbody>' +
      '<tr><td class="l sub">' + (part === 'odds' ? 'base rate' : 'one flat multiple') + '</td><td>' + cs[0].loo[0].toFixed(3) + '</td><td>' + cs[0].blocks[0].toFixed(3) + '</td><td class="sub">baseline</td></tr>' +
      cs.map(function (c) { return '<tr' + (c.kept ? '' : ' class="dropped"') + '><td class="l">+ ' + c.term + '<div class="sub">' + esc(c.param) + '</div></td><td>' + errs(c.loo) + '</td><td>' + errs(c.blocks) + '</td><td>' + keptTag(c) + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
  }
  var famLine = Object.keys(FAM).map(function (f) { return FAM[f][0] + ' ' + Math.exp(R.fit.levelLn(f)).toFixed(2) + '×'; }).join(' · ');

  function boardView() {
    var list = filtered(), max = rows[0].implied;
    var seg = [['all', 'All ' + rows.length], ['watch', 'Watchlist ' + lists.watch], ['early', 'Early ' + lists.early], ['offlist', 'Off-list ' + lists.offlist]]
      .map(function (s) { return '<button data-act="list" data-v="' + s[0] + '" aria-pressed="' + (S.list === s[0]) + '">' + s[1] + '</button>'; }).join('');
    var tix = TICKETS.map(function (t) { return '<button data-act="ticket" data-v="' + t[0] + '" aria-pressed="' + (S.ticket === t[0]) + '">' + t[1] + '</button>'; }).join('');
    var cols = [['rank', '#', 'l'], ['name', 'Protocol', 'l'], ['tvl', 'TVL'], ['ch7', '7d'], ['age', 'Tokenless'], ['odds', 'Odds 12m'], ['launch', 'If launched'],
      ['implied', 'Implied value · P25–P75'], ['perhour', 'Net / hour'], [null, 'Plan: time · all-in'], [null, 'Verdict']];
    var head = cols.map(function (c) {
      var on = S.sort === c[0];
      return '<th class="' + (c[2] || '') + (on ? ' on' : '') + '"' + (c[0] ? ' data-sort="' + c[0] + '"' : '') + '>' + c[1] + (on ? (S.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>';
    }).join('');
    var body = list.map(function (r) {
      var p = r.plan;
      return '<tr data-slug="' + esc(r.slug) + '"' + (S.sel === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="rank l">' + r.rank + '</td><td class="l"><span class="pname">' + esc(r.name) + '</span>' + tag(r.list) +
        '<div class="sub">' + esc(r.category || 'uncategorised') + ' · ' + esc(r.chain) + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') + '</div></td>' +
        '<td>' + usd(r.tvl) + '</td><td>' + chg(r.ch7) + '</td><td>' + age(r.age) + '</td>' +
        '<td><span class="odds">' + pct(r.odds) + '<em><i style="width:' + Math.round(r.odds * 100) + '%"></i></em></span></td><td>' + usd(r.value_if_launched) + '</td>' +
        '<td><span class="val">' + usd(r.implied) + '<em style="width:' + Math.round(4 + 56 * Math.sqrt(r.implied / max)) + 'px"></em></span><div class="sub">' + usd(r.range[0]) + '–' + usd(r.range[1]) + '</div></td>' +
        '<td class="nph"><span class="' + (p.per_hour > 0 ? 'up' : 'down') + '">' + hourly(p.per_hour) + '</span><div class="sub">net ' + signed(p.net) + '</div></td>' +
        '<td class="sub">' + p.steps.length + ' steps · ' + p.hours.toFixed(1) + ' h · ' + usd(p.cost) + '<div>' + r.hold + ' days on ' + esc(r.chain) + '</div></td><td>' + pill(p.verdict) + '</td></tr>';
    }).join('');
    var active = [S.list !== 'all' && LIST_NAME[S.list], S.fam !== 'all' && FAM[S.fam][0], S.verdict !== 'all' && S.verdict + ' verdicts', S.chain !== 'all' && 'on ' + S.chain, S.q && '“' + S.q + '”']
      .filter(Boolean).concat(S.sort !== 'rank' ? ['sorted by ' + cols.filter(function (c) { return c[0] === S.sort; })[0][1] + (S.dir > 0 ? ' ▲' : ' ▼')] : []);
    return '<div class="formula"><b>Implied value</b> = TVL × <b>peer multiple</b> (family level × size, fitted on ' + R.counts.peers + ' traded tokens) × <b>12-month launch odds</b> (tokenless age, shifted by 7-day growth and size, fitted on ' + R.counts.dated + ' comparable protocols). ' +
      'Every parameter is refitted inside each training set; a term counts only if it lowers the held-out error on both tests, and a random control must fail.</div>' + tiles() +
      (S.ev === '1' ? '<section class="evidence">' + ledgerCard() +
      termTable('multiple', 'Peer multiple · mean |ln miss| of traded caps', 'A: each token predicted by a fit without it. B: each of ' + A.date_blocks + ' listing-date blocks by the other ' + (A.date_blocks - 1) + '. At ' + usd(Math.exp(R.fit.lt0)) + ' TVL: ' + famLine + '.') +
      termTable('odds', 'Launch odds · log loss of token or not', 'Learned on protocols the house rule would admit, tokened or not. ' + (R.odds.delta.growth < 0 ? 'At the same age and size, a week of falling TVL goes with a token more often, so it raises the odds.' : '')) + '</section>' : '') +
      '<div class="filters" role="search"><input id="q" type="search" placeholder="Search protocol, category or chain" value="' + esc(S.q) + '" aria-label="Search">' +
      '<div class="seg" role="group" aria-label="List">' + seg + '</div>' +
      '<select data-act="fam" aria-label="Family">' + famOpts() + '</select>' +
      '<select data-act="verdict" aria-label="Verdict">' + opts(S.verdict, [['all', 'All verdicts'], ['Farm', 'Farm'], ['Probe', 'Probe'], ['Watch', 'Watch']]) + '</select>' +
      '<select data-act="chain" aria-label="Chain">' + opts(S.chain, [['all', 'All chains']].concat(topChains.map(function (c) { return [c, c + ' (' + chainCount[c] + ')']; }))) + '</select>' +
      '<span class="sub">Ticket</span><div class="seg" role="group" aria-label="Ticket">' + tix + '</div>' +
      '<span class="count"><b>' + list.length + '</b> of ' + rows.length + ' protocols' + (active.length ? ' · ' + esc(active.join(' · ')) : '') + '</span>' +
      (active.length ? '<button class="linkbtn" data-act="reset">Clear</button>' : '') + '<button class="linkbtn" data-act="ev">' + (S.ev === '1' ? 'Hide' : 'Show') + ' evidence</button></div>' +
      '<div class="tablewrap"><table class="board"><thead><tr>' + head + '</tr></thead><tbody>' +
      (body || '<tr><td colspan="11" class="empty">No protocol matches these filters.</td></tr>') + '</tbody></table></div>';
  }

  // --- detail drawer
  /** The value built term by term with a running total, the odds step by step, the range, the costed verdict,
      then the plan step by step. */
  function drawer(r) {
    var p = r.plan, f = R.fit, d = R.odds.delta, run = r.tvl;
    var famPeers = R.peers.filter(function (q) { return q.family === r.family; }).length;
    function line(c, label, shown, why, value) {
      return '<tr' + (c && !c.kept ? ' class="dropped"' : '') + '><td class="l">' + label + '</td><td><b>' + shown + '</b></td><td class="l sub wrap">' + why + '</td><td>' + usd(value) + '</td><td>' + (c ? keptTag(c) : '') + '</td></tr>';
    }
    function term(key, label, factor, why) { run *= factor; return line(card['multiple.' + key], label, factor.toFixed(3) + '×', why, run); }
    var why = {
      age: 'the age curve, ' + age(r.age) + ' tokenless' + (r.listed ? ' (listed ' + r.listed + ')' : ' (undated: read as the oldest cohort)'),
      growth: '7d ' + (r.ch7 === null ? 'n/a, read as 0' : (r.ch7 > 0 ? '+' : '') + r.ch7.toFixed(1) + '%') + ', δ ' + (d.growth || 0).toFixed(2) + ' on the logit',
      size: 'TVL ' + usd(r.tvl) + ', δ ' + (d.size || 0).toFixed(2) + ' per ln TVL',
    };
    var oddsRows = R.ladder.map(function (l, i) {
      return line(card['odds.' + l.key], i ? '→ ' + card['odds.' + l.key].term : '× launch odds', pct(r.ladder[i], 1), why[l.key], r.value_if_launched * r.ladder[i]);
    }).join('');
    var build = '<table class="build"><thead><tr><th class="l">Term</th><th>Factor</th><th class="l">From the snapshot</th><th>Running value</th><th>2 held-out tests</th></tr></thead><tbody>' +
      line(null, 'TVL', usd(r.tvl), 'DefiLlama, ' + R.as_of, r.tvl) +
      term('family', '× family level', r.terms.family, FAM[r.family][0] + ': median mcap ÷ TVL of ' + famPeers + ' traded peers, shrunk k = ' + f.k.toFixed(1)) +
      term('growth', '× 7-day growth', r.terms.growth, card['multiple.growth'].kept ? 'slope ' + f.beta.growth.toFixed(2) + ' on ln(1 + 7d)' : 'traded caps do not price a week\'s change, so ×1 here' + (d.growth ? '; growth counts in the odds' : '')) +
      term('size', '× size term', r.terms.size, '(TVL ÷ ' + usd(Math.exp(f.lt0)) + ')^' + f.beta.size.toFixed(3) + ': smaller protocols earn a larger multiple') +
      '<tr class="mid"><td class="l">= value if launched</td><td><b>' + usd(r.value_if_launched) + '</b></td><td class="l sub">multiple ' + r.multiple.toFixed(3) + '×</td><td>' + usd(r.value_if_launched) + '</td><td></td></tr>' + oddsRows +
      '<tr class="res"><td class="l">= implied value</td><td><b>' + usd(r.implied) + '</b></td><td class="l sub">P25–P75 ' + usd(r.range[0]) + '–' + usd(r.range[1]) + ' · P10–P90 ' + usd(r.implied * Math.exp(G.q[0])) + '–' + usd(r.implied * Math.exp(G.q[3])) + '</td><td>rank ' + r.rank + '</td><td></td></tr></tbody></table>';
    var eq = [['Expected airdrop', usd(p.expected)], ['−'], ['All-in cost', usd(p.cost)], ['='], ['Net value', signed(p.net)], ['÷'], ['Hands-on', p.hours.toFixed(1) + ' h'], ['='], ['Net per hour', hourly(p.per_hour)]]
      .map(function (e) { return e.length === 1 ? '<i>' + e[0] + '</i>' : '<span><small>' + e[0] + '</small><b>' + e[1] + '</b></span>'; }).join('');
    var steps = p.steps.map(function (s, i) {
      return '<tr><td class="rank">' + (i + 1) + '</td><td class="l wrap">' + esc(s.text) + '<div class="sub">' + esc(s.what) + '</div></td><td>' + usd(s.usd) + '</td><td>' + (s.min ? s.min + ' min' : '—') + '</td><td class="l sub">' + esc(s.when) + '</td></tr>';
    }).join('');
    return '<aside class="drawer" aria-label="' + esc(r.name) + ' detail"><button class="x" data-act="close" aria-label="Close">✕</button>' +
      '<div class="sub">Rank ' + r.rank + ' of ' + rows.length + ' ' + tag(r.list) + ' · ' + esc(r.category || 'uncategorised') + ' · ' + FAM[r.family][0] + ' family · ' + r.chains.length + ' chain' + (r.chains.length > 1 ? 's' : '') + ': ' + esc(r.chains.slice(0, 4).join(', ')) + '</div>' +
      '<h2>' + esc(r.name) + ' <span class="hval">' + usd(r.implied) + ' implied (' + usd(r.range[0]) + '–' + usd(r.range[1]) + ') · ' + hourly(p.per_hour) + ' · ' + p.verdict + '</span></h2>' +
      '<h3>Value build-up, term by term</h3>' + build +
      '<h3>Costed verdict · ' + usd(p.ticket) + ' ticket</h3><div class="verdict">' + pill(p.verdict) + '<div><div class="eq">' + eq + '</div>' +
      '<p>Airdrop = ' + usd(p.ticket) + ' × ' + r.multiple.toFixed(3) + ' multiple × ' + pct(r.odds) + ' odds × ' + pct(A.community_share) + ' community share. Cost = gas and fees + ' + usd(p.risk) + ' expected contract loss. Farm at ' + usd(A.hourly_bar_usd) + '/h or more, Probe while net is positive, else Watch.</p></div></div>' +
      '<h3>Farm plan · ' + esc(r.chain) + ' · ' + r.hold + ' days</h3><table class="plan"><thead><tr><th>#</th><th class="l">Step</th><th>Cost</th><th>Hands-on</th><th class="l">Elapsed</th></tr></thead><tbody>' + steps +
      '<tr class="res"><td></td><td class="l">All-in: ' + p.steps.length + ' steps</td><td>' + usd(p.cost) + '</td><td>' + p.hours.toFixed(1) + ' h</td><td class="l">' + r.hold + ' days</td></tr></tbody></table></aside>';
  }

  // --- traded tokens
  function peersView() {
    var ps = R.peers.filter(function (p) { return S.fam === 'all' || p.family === S.fam; }).sort(function (a, b) { return b.mcap - a.mcap; });
    return '<div class="card"><h2>Traded tokens: the peers that price the board</h2><p>' + R.counts.live + ' protocols already record a token, so none is ranked. The ' + R.counts.peers + ' with a market cap fit the multiples.</p>' +
      '<div class="filters"><select data-act="fam" aria-label="Family">' + famOpts() + '</select><span class="count">' + ps.length + ' peers</span></div>' +
      '<div class="tablewrap"><table><thead><tr><th class="l">Protocol</th><th class="l">Family</th><th class="l">Category</th><th>TVL</th><th>7d</th><th>Market cap</th><th>Mcap ÷ TVL</th></tr></thead><tbody>' +
      ps.map(function (p) { return '<tr><td class="l pname">' + esc(p.name) + '</td><td class="l">' + FAM[p.family][0] + '</td><td class="l sub">' + esc(p.category || '') + '</td><td>' + usd(p.tvl) + '</td><td>' + chg(p.ch7) + '</td><td>' + usd(p.mcap) + '</td><td>' + (p.mcap / p.tvl).toFixed(2) + '×</td></tr>'; }).join('') +
      '</tbody></table></div></div>';
  }

  // --- shell
  function render() {
    var focus = document.activeElement && document.activeElement.id === 'q', caret = focus ? document.activeElement.selectionStart : 0;
    reprice();
    var chips = [
      [watchCovered === IN.watchlist.length, 'watchlist <b>' + watchCovered + '/' + IN.watchlist.length + '</b> ranked'],
      [monotone, 'ranks <b>1–' + rows.length + '</b>, value never rises'],
      [matched === rows.length && BOARD.length === rows.length, 'page recomputed = board.json <b>' + matched + '/' + BOARD.length + '</b>'],
      [ledgerSum === IN.protocols.length, 'ledger <b>' + ledgerSum + ' = ' + IN.protocols.length + '</b>'],
      [controls === 0, 'random control <b>fails</b>'],
      [tradedRanked === 0, '<b>' + tradedRanked + '</b> traded tokens ranked'],
      [true, 'no name scored · no network'],
    ].map(function (c) { return '<span class="chip' + (c[0] ? '' : ' bad') + '"><i></i>' + c[1] + '</span>'; }).join('');
    var tabs = [['board', 'Board'], ['peers', 'Traded tokens']].map(function (t) { return '<button role="tab" data-act="tab" data-v="' + t[0] + '" aria-selected="' + (S.tab === t[0]) + '">' + t[1] + '</button>'; }).join('');
    var sel = S.tab === 'board' && bySlug[S.sel];
    root.innerHTML = '<header><div class="brand"><i class="mark" aria-hidden="true"></i>' +
      '<div><h1>Launch Radar <span class="ver">v3</span></h1><p>Protocols that record no token, ranked by odds-weighted implied value, each with a costed farm plan</p></div></div>' +
      '<nav role="tablist">' + tabs + '</nav><div class="meta">' + esc(R.source.split(' ')[0]) + ' snapshot <b>' + esc(R.as_of) + '</b><br>' + R.counts.protocols + ' protocols · floor ' + usd(R.floor) + '</div></header>' +
      '<div class="integrity" aria-label="Integrity checks">' + chips + '</div>' +
      '<main id="main">' + (S.tab === 'peers' ? peersView() : boardView()) + '</main>' + (sel ? drawer(sel) : '');
    if (focus) { var q = document.getElementById('q'); q.focus(); q.setSelectionRange(caret, caret); }
    writeHash();
  }

  root.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act],[data-sort],[data-slug]');
    if (!t) return;
    if (t.dataset.sort) { var k = t.dataset.sort; S.dir = S.sort === k ? -S.dir : (k === 'rank' || k === 'name' ? 1 : -1); S.sort = k; }
    else if (t.dataset.slug) S.sel = S.sel === t.dataset.slug ? '' : t.dataset.slug;
    else if (t.dataset.act === 'tab') { S.tab = t.dataset.v; S.sel = ''; }
    else if (t.dataset.act === 'list' || t.dataset.act === 'ticket') S[t.dataset.act] = t.dataset.v;
    else if (t.dataset.act === 'close') S.sel = '';
    else if (t.dataset.act === 'ev') S.ev = S.ev === '1' ? '0' : '1';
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
