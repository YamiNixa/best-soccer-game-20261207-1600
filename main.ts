// Emberfield FC vs Tide Rovers — the entry point that hands the game in.
//
// The game itself is plain static files under game/ (an index.html plus ES
// modules, no build step, no network). This script copies game/ and
// screenshots/ into the output directory and writes dossier.json there, the
// summary the judge reads, using the vendored make.fun library.
//
// Run it locally with an output stand-in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game while developing with `node serve.ts`, then open
// http://localhost:8080.

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The output directory is created, never deleted: on the grader it is a
// mount on a read-only filesystem, so removing it would fail the run.
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The caps the scorer enforces: how much dossier text is allowed, how many
// and how large the screenshots may be, and how big game/ may be in files,
// bytes and path length.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`dossier written: ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first thing it refuses; list them all, each
  // with the path and the cap it breaks, so the failure can be fixed locally
  // before the entry is submitted. The grader keeps a run's output, so a
  // local run is where this report is read.
  console.error(allRefusals(out, caps, err));
  process.exitCode = 1;
}

// ---- refusal reporting: the same checks buildDossier applies, listed whole ----

function isDir(path: string): boolean {
  try { return lstatSync(path).isDirectory(); } catch { return false; }
}

function readDir(path: string, shown: string, found: string[]) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    found.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

function fmt(n: number): string { return n.toLocaleString('en-US'); }

// Walk game/ the way buildDossier does and collect every refusal, rather
// than stopping at the first one.
function gameRefusals(dir: string, caps: DossierCaps, found: string[]): void {
  const treeDir = join(dir, 'game');
  const maxEntries = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  if (!isDir(treeDir)) {
    found.push('dossier: game/ is missing or not a directory (it holds the static files, with index.html at its root)');
    return;
  }
  let entries = 0;
  let totalBytes = 0;
  const perTop = new Map<string, number>();
  const longPaths: string[] = [];
  let indexBytes: number | undefined;
  let indexIsDir = false;

  const walk = (rel: string): void => {
    const abs = rel === '' ? treeDir : join(treeDir, rel);
    const shown = rel === '' ? 'game/' : `game/${rel}/`;
    for (const e of readDir(abs, shown, found)) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      entries += 1;
      if (Buffer.byteLength(path) > maxPath) {
        longPaths.push(`dossier cap: game/${path} is a path of ${fmt(Buffer.byteLength(path))} bytes (max ${fmt(maxPath)})`);
      }
      const top = path.split('/')[0]!;
      perTop.set(top, (perTop.get(top) ?? 0) + 1);
      const st = lstatSync(join(treeDir, path));
      if (st.isDirectory()) {
        if (path === 'index.html') indexIsDir = true;
        walk(path);
      } else if (st.isFile()) {
        totalBytes += st.size;
        if (path === 'index.html') indexBytes = st.size;
      } else {
        found.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
    }
  };
  walk('');

  found.push(...longPaths.slice(0, 5));
  if (longPaths.length > 5) found.push(`dossier cap: ... and ${fmt(longPaths.length - 5)} more paths under game/ over ${fmt(maxPath)} bytes`);
  if (entries > maxEntries) {
    const biggest = [...perTop].sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([top, count]) => `game/${top}/ (${fmt(count)})`);
    found.push(`dossier cap: game/ has ${fmt(entries)} files and directories (max ${fmt(maxEntries)})${biggest.length ? `; the most in ${biggest.join(', ')}` : ''}`);
  }
  if (totalBytes > maxBytes) {
    found.push(`dossier cap: game/'s files come to ${fmt(totalBytes)} bytes (max ${fmt(maxBytes)})`);
  }
  if (indexIsDir) found.push('dossier: game/index.html is a directory, not the page');
  else if (indexBytes === undefined) found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  else if (indexBytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: game/index.html is ${fmt(indexBytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
}

function shotRefusals(dir: string, caps: DossierCaps, found: string[]): void {
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory (it holds the PNG or JPEG screenshots, the first by name the cover)');
    return;
  }
  const shots = readDir(shotsDir, 'screenshots/', found)
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxShots)}): ${shots.join(', ')}`);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    if (lstatSync(path).size > maxShotBytes) {
      found.push(`dossier cap: screenshots/${name} is ${fmt(lstatSync(path).size)} bytes (max ${fmt(maxShotBytes)})`);
    }
    const head = Buffer.alloc(8);
    const fd = openSync(path, 'r');
    try { readSync(fd, head, 0, 8, 0); } finally { closeSync(fd); }
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) {
      found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images)`);
    }
  }
}

// Everything buildDossier would refuse, as one printed report.
function allRefusals(dir: string, caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    gameRefusals(dir, caps, found);
    shotRefusals(dir, caps, found);
  } catch {
    // A file that vanished mid-walk: buildDossier's own words still follow.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
