#!/usr/bin/env node
// Runs a verification command with its evidence redirected to a temporary directory (GI_EVIDENCE_DIR), so that
// re-running G01, G08–G11 or the browser suite does not rewrite the versioned evidence in acceptance/evidence.
// Used for validation runs that must leave the working tree as it was (AI-NATIVE `sdd review validate`).
//   node scripts/gates/isolated.mjs <command> [args...]
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (args.length === 0) { console.error('usage: node scripts/gates/isolated.mjs <command> [args...]'); process.exit(2); }
const dir = mkdtempSync(join(tmpdir(), 'gi-evidence-'));
const r = spawnSync(args.join(' '), { stdio: 'inherit', shell: true, env: { ...process.env, GI_EVIDENCE_DIR: dir } });
rmSync(dir, { recursive: true, force: true });
process.exit(r.status ?? 1);
