// Token Radar entrypoint (Node 22, standard library only).
// Reads /input/snapshot.json (or --input <file|dir>), runs the empirical Huber size-curve and
// peer-odds engine in dashboard/model.js (shared verbatim with the browser dashboard), writes
// /output/board.json and /output/data.js, copies dashboard/ and screenshots/, and builds /output/dossier.json.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRadar, verifyBoard } from './lib/pipeline.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function parseArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

function loadSnapshot(filePath: string) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error(`Invalid snapshot structure in ${filePath}`);
  }
  return raw;
}

function copyFlatFiles(srcDir: string, dstDir: string): string[] {
  if (!existsSync(srcDir)) return [];
  mkdirSync(dstDir, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(srcDir).sort()) {
    if (name.startsWith('.')) continue;
    const src = join(srcDir, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(dstDir, name));
    copied.push(name);
  }
  return copied;
}

function serializeDataJs(radar: unknown): string {
  const safeJson = JSON.stringify(radar).replace(/</g, '\\u003c');
  return `window.RADAR = ${safeJson};\n`;
}

const inputArg = parseArg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token-radar: missing snapshot at ${inputFile}\n`);
  process.exit(2);
}

const outDir = parseArg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const skipDossier = process.argv.includes('--skip-dossier');

const snapshot = loadSnapshot(inputFile);
const { board, radar } = buildRadar(snapshot);
const issue = verifyBoard(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token-radar: board verification failed: ${issue}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), serializeDataJs(radar));

const dashFiles = copyFlatFiles(join(here, 'dashboard'), join(outDir, 'dashboard'));
const shotFiles = copyFlatFiles(join(here, 'screenshots'), join(outDir, 'screenshots'));

if (!skipDossier) {
  if (shotFiles.length < 3 || shotFiles.length > 4) {
    process.stderr.write(`token-radar: expected 3-4 screenshots, found ${shotFiles.length}\n`);
    process.exit(1);
  }
  for (const name of shotFiles) {
    if (!IMAGE_NAME.test(name)) {
      process.stderr.write(`token-radar: invalid screenshot name ${name}\n`);
      process.exit(1);
    }
  }
  const dossierBytes = buildDossier(outDir, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  });
  writeFileSync(join(outDir, 'dossier.json'), dossierBytes);
}

const acc = radar.accounting;
const ev = radar.evidence;
let dossierNote = ' [dossier skipped]';
if (!skipDossier) {
  const dossierSize = statSync(join(outDir, 'dossier.json')).size;
  dossierNote = `, dossier.json (${dossierSize} bytes)`;
}
process.stdout.write(
  `token-radar: ${acc.total_protocols} protocols accounted (${acc.watchlist_covered}/${acc.watchlist_total} watchlist + ${acc.early_clean} early = ${acc.ranked_total} ranked; ${acc.live_total} live; ${acc.excluded_total} excluded)\n` +
  `token-radar: valuation 10-fold CV MAE=${ev.val_cv.mae} (${ev.val_cv.med_factor}x) later-listed cohort MAE=${ev.val_wf.mae} (${ev.val_wf.med_factor}x) vs starter CV=${ev.starter_cv.med_factor}x | peer recorded-token rate CV AUC=${ev.odds_cv_auc} later-cohort AUC=${ev.odds_wf_auc}\n` +
  `token-radar: wrote board.json, data.js, dashboard/ (${dashFiles.length} files), screenshots/ (${shotFiles.length} images)${dossierNote}\n`,
);
