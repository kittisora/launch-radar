// Launch Radar: token-radar-01 entry (Node 22, standard library only).
//
// Reads the sealed snapshot (/input/snapshot.json, or --input <file|dir>), scores it with
// dashboard/model.js (the same file the page runs, so board.json and the screen are one arithmetic),
// checks the board against the gate's shape, then writes to /output (or MAKEFUN_OUTPUT_DIR):
//   board.json    the ranked board, one row per pre-token protocol, with its farm steps
//   data.js       the snapshot and the board's (slug, rank, value) triples, for the page to recompute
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

interface Step { 0: string; 1: string; 2: string }
const stepText = (s: Step): string => `${s[0]} Cost: ${s[1]}. Time: ${s[2]}.`.slice(0, 600);
const r4 = (n: number): number => Math.round(n * 1e4) / 1e4;

const rows = radar.rows.map((r: any) => ({
  rank: r.rank,
  slug: r.slug,
  name: r.name,
  implied_value_usd: r.implied,
  farm_steps: r.plan.steps.map(stepText),
  token_status: 'pre-token',
  list: r.list,
  category: r.category,
  family: r.family,
  chains: r.chains,
  tvl_usd: r.tvl,
  change_7d: r.ch7,
  listed_at: r.listed,
  tokenless_age_days: r.age,
  terms: { peer_multiple: r4(r.multiple), growth_factor: r4(r.growth), launch_odds_12m: r4(r.odds) },
  value_if_launched_usd: r.value_if_launched,
  farm: { chain: r.chain, ticket_usd: RadarModel.ASSUME.ticket_usd, hold_days: r.hold, expected_airdrop_usd: r4(r.plan.expected), gas_usd: r4(r.plan.gas), risk_usd: r4(r.plan.risk), verdict: r.plan.verdict },
}));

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

mkdirSync(out, { recursive: true });
const summary = {
  model: 'launch-radar-1: TVL x peer multiple(family, TVL) x growth(7d) x launch odds(12m | tokenless age)',
  as_of: radar.as_of,
  source: radar.source,
  peers: radar.fit.n,
  shrink_k: radar.fit.k,
  size_elasticity: Math.round(radar.fit.b * 1e4) / 1e4,
  reference_tvl_usd: Math.round(radar.fit.ref_tvl),
  held_out_abs_ln_error: Math.round(radar.fit.best_err * 1e4) / 1e4,
  families: radar.fit.families,
  counts: radar.counts,
};
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ summary, rows })}\n`);
const triples = rows.map((r: any) => [r.slug, r.rank, r.implied_value_usd]);
writeFileSync(join(out, 'data.js'), `window.RADAR_INPUT = ${JSON.stringify(snapshot)};\nwindow.RADAR_BOARD = ${JSON.stringify(triples)};\n`);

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

const v = rows.reduce((m: Record<string, number>, r: any) => ((m[r.farm.verdict] = (m[r.farm.verdict] ?? 0) + 1), m), {});
process.stdout.write(
  `launch radar: ${radar.counts.protocols} protocols, ${rows.length} pre-token rows (watchlist ${radar.counts.watchlist}/${radar.counts.watchlist}), ` +
    `${radar.counts.live} live tokens set aside, ${radar.fit.n} priced peers; verdicts ${JSON.stringify(v)}\n` +
    `launch radar: wrote board.json, data.js, dashboard/ (${pages.length} files), screenshots/ (${shots.length}) and dossier.json to ${out}\n`,
);
