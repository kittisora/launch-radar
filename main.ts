// Launch Radar v5: token-radar-01 entry (Node 22, standard library only).
//
// Reads the sealed snapshot (/input/snapshot.json, or --input <file|dir>), scores it with
// dashboard/model.js (the same file the page runs, so board.json and the screen are one arithmetic),
// checks the ledger and the board against the gate's shape, then writes to /output (or MAKEFUN_OUTPUT_DIR):
//   board.json    the ranked board, one row per pre-token protocol with its value range, rank range and
//                 costed farm plan, and a summary holding the model card (both parts' errors on both held-out
//                 tests, kept or dropped, the controls included), the bootstrap, the yardsticks, the range
//                 check, the ledger and the farming book a $25K budget buys
//   data.js       the snapshot and the board's (slug, rank, value, net per hour) rows, for the page to recompute
//   dashboard/    the page, copied as is;  screenshots/  its three captures
//   dossier.json  written last by the vendored make.fun library, as the scorer rebuilds it
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const RadarModel = createRequire(import.meta.url)('./dashboard/model.js');

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

function fail(message: string, code = 1): never {
  process.stderr.write(`launch radar: ${message}\n`);
  process.exit(code);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) fail(`no snapshot at ${inputFile}: pass --input <snapshot.json|directory>`, 2);
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = JSON.parse(readFileSync(inputFile, 'utf8'));
if (!Array.isArray(snapshot?.protocols) || !Array.isArray(snapshot?.watchlist) || typeof snapshot?.as_of !== 'string') {
  fail('snapshot.json lacks as_of, protocols or watchlist');
}
const radar = RadarModel.scoreSnapshot(snapshot);

interface Step { text: string; usd: number; what: string; min: number; when: string }
const usd = RadarModel.usd as (n: number) => string;
const stepText = (s: Step): string =>
  `${s.text} Cost: ${usd(s.usd)} (${s.what}). Time: ${s.min ? `${s.min} min hands-on` : 'no hands-on time'}${s.when ? `, ${s.when}` : ''}.`.slice(0, 600);
const r4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const cents = (n: number): number => Math.round(n * 100) / 100;

const rows = radar.rows.map((r: any) => ({
  rank: r.rank,
  slug: r.slug,
  name: r.name,
  implied_value_usd: r.implied,
  farm_steps: r.plan.steps.map(stepText),
  token_status: 'pre-token',
  list: r.list,
  kin_of_traded_token: r.kin,
  category: r.category,
  family: r.family,
  chains: r.chains,
  tvl_usd: r.tvl,
  change_7d: r.ch7,
  listed_at: r.listed,
  tokenless_age_days: r.age,
  terms: {
    ...Object.fromEntries(Object.entries(r.terms).map(([k, v]) => [k, r4(v as number)])),
    peer_multiple: r4(r.multiple),
    launch_odds_12m: r4(r.odds),
    launch_odds_within_months: { 3: r4(radar.odds.within(r, 91)), 6: r4(radar.odds.within(r, 182)), 12: r4(r.odds), 24: r4(radar.odds.within(r, 730)) },
  },
  value_if_launched_usd: r.value_if_launched,
  implied_value_p25_p75_usd: r.range,
  rank_p5_p95_of_bootstrap: r.rank_range,
  farm: {
    chain: r.chain,
    ticket_usd: RadarModel.ASSUME.ticket_usd,
    drop_share: RadarModel.ASSUME.drop_share,
    hold_days: r.hold,
    steps: r.plan.steps.map((s: Step) => ({ cost_usd: cents(s.usd), hands_on_min: s.min, when: s.when })),
    all_in_cost_usd: cents(r.plan.cost),
    smart_contract_risk_usd: cents(r.plan.risk),
    t_bill_forgone_usd: cents(r.plan.tbill),
    hands_on_hours: r4(r.plan.hours),
    expected_airdrop_usd: cents(r.plan.expected),
    net_usd: cents(r.plan.net),
    net_per_hour_usd: cents(r.plan.per_hour),
    verdict: r.plan.verdict,
    pays_from_ticket_usd: r.plan.min_ticket === null ? null : Math.ceil(r.plan.min_ticket),
    breakeven_odds_12m: r4(r.plan.breakeven_odds),
  },
}));

/** The ledger: every protocol in exactly one bucket, the buckets summing to the snapshot, the board's three
    buckets holding exactly the board's rows. model.js throws on the first two; this checks all three again. */
function ledgerIssue(): string | null {
  const { total, of, buckets } = radar.ledger;
  const placed = buckets.reduce((s: number, b: any) => s + b.n, 0);
  if (total !== snapshot.protocols.length || placed !== total) return `${placed} placed, ${total} counted, ${snapshot.protocols.length} in the snapshot`;
  if (snapshot.protocols.some((p: any) => !buckets.some((b: any) => b.key === of[p.slug]))) return 'a protocol with no bucket';
  const onBoard = buckets.filter((b: any) => b.group === 'board').reduce((s: number, b: any) => s + b.n, 0);
  if (onBoard !== rows.length) return `board buckets hold ${onBoard}, the board ${rows.length}`;
  const stray = rows.find((r: any) => r.list !== of[r.slug]);
  return stray ? `${stray.slug} is ranked but filed as ${of[stray.slug]}` : null;
}
const ledgerProblem = ledgerIssue();
if (ledgerProblem !== null) fail(`the ledger does not add up: ${ledgerProblem}`);

/** The gate's board rules, checked before anything is written. */
function boardIssue(): string | null {
  const known = new Set(snapshot.protocols.map((p: any) => p.slug));
  if (rows.length < 100 || rows.length > 4000) return `${rows.length} rows, not 100 to 4,000`;
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (!known.has(r.slug) || seen.has(r.slug) || /\s/.test(r.slug)) return `bad or repeated slug ${r.slug}`;
    seen.add(r.slug);
    if (r.rank !== i + 1) return `rank ${r.rank} at position ${i + 1}`;
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14) return `${r.slug}: implied value ${r.implied_value_usd}`;
    if (i > 0 && r.implied_value_usd > rows[i - 1]!.implied_value_usd) return `${r.slug}: value rises at rank ${r.rank}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug}: ${r.farm_steps.length} farm steps`;
    const bad = r.farm_steps.find((s: string) => s.trim().length < 20 || s.trim().length > 600);
    if (bad !== undefined) return `${r.slug}: farm step of ${bad.trim().length} characters`;
  }
  if (new Set(rows.map((r: any) => r.implied_value_usd)).size < 2) return 'every implied value is the same';
  const missing = snapshot.watchlist.filter((s: string) => !seen.has(s));
  return missing.length ? `watchlist not covered: ${missing.slice(0, 5).join(', ')}` : null;
}
const issue = boardIssue();
if (issue !== null) fail(`the model wrote a board the gate refuses: ${issue}`);

/** The farming book at the default capital: the plans it takes, the season by phase and its spread of outcomes. */
function bookSummary(b: any) {
  return {
    capital_usd: RadarModel.ASSUME.book_usd,
    capital_used_usd: b.capital,
    plans: b.picks.map((r: any) => ({ slug: r.slug, ticket_usd: r.plan.ticket, launch_odds_12m: r4(r.odds), net_usd: cents(r.plan.net) })),
    expected_airdrop_usd: cents(b.expected),
    all_in_cost_usd: cents(b.cost),
    expected_net_usd: cents(b.net),
    net_p10_median_p90_usd: [cents(b.p10), cents(b.median), cents(b.p90)],
    chance_of_a_loss: r4(b.lose),
    chance_no_token_launches: r4(b.none),
    hands_on_hours: r4(b.hours),
    by_launch_count: b.launched.map((l: any, k: number) => ({ launched: k, chance: r4(l.p), mean_net_usd: cents(l.net) })),
    // hands-on minutes are per week for the weekly phase and in total for the others
    by_phase: Object.fromEntries(
      Object.entries(b.phase).map(([k, p]: [string, any]) => [k, { steps: p.n, cost_usd: cents(p.usd), [k === 'weekly' ? 'hands_on_min_per_week' : 'hands_on_min']: r4(p.min) }]),
    ),
  };
}

mkdirSync(out, { recursive: true });
const verdicts: Record<string, number> = { Farm: 0, Probe: 0, Watch: 0 };
rows.forEach((r: any) => verdicts[r.farm.verdict]++);
const fit = radar.fit;
const rng = radar.range;
const pair = (xs: number[]) => ({ leave_one_out: r4(xs[0]!), walk_forward: r4(xs[1]!) });
const summary = {
  model: 'launch-radar-5: implied value = TVL x peer multiple x 12-month launch odds; peer multiple = family level x the slopes kept; launch odds = a logistic in the terms kept, read one year ahead; a term counts only if it lowers the held-out error on both tests (leave-one-out and walk-forward), else it is x1; three noise controls per part must fail',
  as_of: radar.as_of,
  source: radar.source,
  held_out_tests: {
    A: 'leave-one-out: every item predicted by a fit without it',
    B: `walk-forward: items sorted by listing date (undated first), cut into ${RadarModel.ASSUME.walk_blocks} blocks; each block from the second on predicted by a fit on the older blocks only`,
  },
  model_card: radar.card.map((c: any) => ({
    part: c.part,
    term: c.term,
    parameter: c.param,
    metric: c.part === 'odds' ? 'log loss of token or not' : 'mean |ln error| of mcap',
    items: c.n,
    leave_one_out: { without: r4(c.loo[0]), with: r4(c.loo[1]) },
    walk_forward: { without: r4(c.walk[0]), with: r4(c.walk[1]) },
    kept: c.kept,
    bootstrap: radar.boot.stats[`${c.part}.${c.key}`] && c.kept
      ? { se: r4(radar.boot.stats[`${c.part}.${c.key}`].se), sign_holds: r4(radar.boot.stats[`${c.part}.${c.key}`].holds), refits: radar.boot.n }
      : null,
  })),
  multiple_fit: {
    peers: radar.counts.peers,
    shrink_k: r4(fit.k),
    slopes: Object.fromEntries(Object.keys(fit.beta).map((t) => [t, r4(fit.beta[t])])),
    reference_tvl_usd: Math.round(Math.exp(fit.lt0)),
    family_multiples_at_reference_tvl: Object.fromEntries(Object.keys(fit.levels).sort().map((f) => [f, r4(Math.exp(fit.levels[f]))])),
  },
  odds_fit: {
    comparable_dated_protocols: radar.counts.dated,
    intercept: r4(radar.odds.b0),
    logit_shifts: Object.fromEntries(Object.keys(radar.odds.delta).map((t) => [t, r4(radar.odds.delta[t])])),
    growth_clip_pct: [r4(radar.odds.lo), r4(radar.odds.hi)],
    log_loss: { base_rate: pair(radar.err.odds[0]), model: pair(radar.err.odds[1]) },
    record_by_years_listed: radar.scores.calibration.map((c: any) => ({ years: [c.from, c.to], protocols: c.n, record_a_token: r4(c.share), model_held_out: r4(c.p) })),
  },
  range: {
    held_out_miss_quantiles_ln: { p10: r4(rng.q[0]), p25: r4(rng.q[1]), p75: r4(rng.q[2]), p90: r4(rng.q[3]) },
    typical_miss_x: pair(rng.typical),
    flat_multiple_miss_x: pair(rng.flat),
    kit_starter_formula_miss_x: r4(rng.starter),
    inside_p25_p75_leave_one_out: { share: r4(rng.holds[0]), stated: 0.5 },
    inside_p10_p90_leave_one_out: { share: r4(rng.holds[1]), stated: 0.8 },
  },
  ledger: {
    total: radar.ledger.total,
    sums_to_snapshot: radar.ledger.total === snapshot.protocols.length,
    buckets: radar.ledger.buckets.map((b: any) => ({ key: b.key, group: b.group, label: b.label, protocols: b.n })),
    kin_of_traded_token: radar.ledger.kin,
    largest_never_ranked: radar.ledger.big.map((p: any) => ({ slug: p.slug, tvl_usd: p.tvl_usd, bucket: radar.ledger.of[p.slug] })),
  },
  farm: { assumptions: RadarModel.ASSUME, verdicts },
  farming_book: bookSummary(RadarModel.bookFor(radar.rows, RadarModel.ASSUME.book_usd)),
};
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ summary, rows })}\n`);
const checks = rows.map((r: any) => [r.slug, r.rank, r.implied_value_usd, r.farm.net_per_hour_usd]);
writeFileSync(join(out, 'data.js'), `window.RADAR_INPUT = ${JSON.stringify(snapshot)};\nwindow.RADAR_BOARD = ${JSON.stringify(checks)};\n`);

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.') || !statSync(join(from, name)).isFile()) continue;
    copyFileSync(join(from, name), join(to, name));
    copied.push(name);
  }
  return copied;
}
const pages = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3 || shots.length > 4) fail(`screenshots/ holds ${shots.length} images: hand in 3 or 4`);

writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, { text_max_bytes: 65_536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } }),
);

const dossierText: string = JSON.parse(readFileSync(join(out, 'dossier.json'), 'utf8')).text;
const cut = /^\[Cut at \d+ bytes:/m.test(dossierText);
const ledgerLine = radar.ledger.buckets.map((b: any) => `${b.key} ${b.n}`).join(' + ');
const cardLine = radar.card.map((c: any) => `${c.part}.${c.key} ${c.kept ? 'kept' : 'dropped'}`).join(', ');
process.stdout.write(
  `launch radar: ${radar.counts.protocols} protocols = ${ledgerLine}\n` +
    `launch radar: ${rows.length} pre-token rows (watchlist ${radar.counts.watchlist}/${radar.counts.watchlist}); terms ${cardLine}; verdicts ${JSON.stringify(verdicts)}\n` +
    `launch radar: dossier text ${Buffer.byteLength(dossierText)} of 65536 bytes${cut ? ', CUT: the judge reads a partial source' : ', every source file whole'}\n` +
    `launch radar: wrote board.json, data.js, dashboard/ (${pages.length} files), screenshots/ (${shots.length}) and dossier.json to ${out}\n`,
);
