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

const bytes = skipDossier ? 0 : statSync(join(outDir, 'dossier.json')).size;
console.log('Token Launch Radar V10', { ranked: board.length, watchlist: snapshot.watchlist.length,
  snapshot: snapshot.protocols.length, dashboard: dashFiles.length, screenshots: shotFiles.length, dossierBytes: bytes });

// Validate the actual serialized output. A stale dashboard or truncated dossier
// would make a correct set of in-memory rows unusable during review.
const emitted = readFileSync(join(outDir, 'board.json'));
if (emitted.length > 8 * 1024 * 1024) throw new Error('Board exceeds 8 MiB');
const rowsOnDisk = JSON.parse(emitted.toString('utf8')).rows;
if (JSON.stringify(rowsOnDisk) !== JSON.stringify(radar.board)) {
  throw new Error('Dashboard data diverged from the serialized board');
}
const sourceLedger = new Set(snapshot.protocols.map((p: {slug:string}) => p.slug));
if (sourceLedger.size !== snapshot.protocols.length || rowsOnDisk.some((p: {slug:string}) => !sourceLedger.has(p.slug))) {
  throw new Error('Invalid output membership');
}
const dashboardBytes = dashFiles.reduce((sum, file) => sum + statSync(join(outDir, 'dashboard', file)).size, 0);
if (dashboardBytes > TEXT_MAX_BYTES - 1024) throw new Error('Insufficient dossier space for source headers');
if (!skipDossier && bytes > 1_572_864) throw new Error('Dossier exceeds 1.5 MiB');

// PNG metadata and source identity checks complement the kit writer.
for (const file of shotFiles) {
  const image = readFileSync(join(outDir, 'screenshots', file));
  if (!image.equals(readFileSync(join(here, 'screenshots', file)))) {
    throw new Error('Screenshot copy failed for ' + file);
  }
  if (image.length > SCREENSHOT_CAPS.max_bytes) throw new Error('Oversize capture ' + file);
  if (image.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('Expected a PNG browser capture for ' + file);
  }
  const width = image.readUInt32BE(16);
  const height = image.readUInt32BE(20);
  if (Math.min(width, height) < 800 || Math.max(width, height) > 1440) {
    throw new Error('Capture outside the allowed viewport range ' + file);
  }
}
const publishedData = readFileSync(join(outDir, 'data.js'), 'utf8');
if (publishedData !== serializeDataJs(radar)) throw new Error('Corrupt dashboard payload');
if (!skipDossier) {
  const report = JSON.parse(readFileSync(join(outDir, 'dossier.json'), 'utf8'));
  for (const name of dashFiles) {
    const source = readFileSync(join(outDir, 'dashboard', name), 'utf8').trimEnd();
    if (!report.text.includes(source)) throw new Error('Source incomplete in dossier ' + name);
  }
}
