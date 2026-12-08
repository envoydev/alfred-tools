#!/usr/bin/env node
// `claude plugin validate` on what an install receives: a scratch copy of the files git would ship (tracked,
// plus untracked ones not ignored), never the folder on disk. The validator reads the folder as it is, so a file git
// ignores - a Finder .DS_Store - would be reported although it never reaches an install. `--profile directory --strict`:
// any error or warning fails, the checks Anthropic's plugin directory makes (an icon, no OS metadata files) included.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runClaude } from '../scripts/core/claude-cli.ts';

const root = path.resolve(import.meta.dirname, '..');
const listing = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
if (listing.error || listing.status !== 0) { console.error(`validate: cannot list the repo's files (${listing.error ? listing.error.message : listing.stderr.trim()})`); process.exit(2); }

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'alfred-tools-validate-'));
const copy = path.join(scratch, 'alfred-tools');
let code = 0;
try
{
    // a file deleted in the working tree but still in the index is not shipped either, nor a git checkout nested in
    // this one (a worktree), which git lists as one `<folder>/` entry and never adds as files
    const files = listing.stdout.split('\0').filter(Boolean).filter((f) => !f.endsWith('/') && fs.existsSync(path.join(root, f)));
    for (const f of files)
    {
        fs.mkdirSync(path.dirname(path.join(copy, f)), { recursive: true });
        fs.copyFileSync(path.join(root, f), path.join(copy, f));
    }
    // through runClaude: npm's claude.cmd on Windows starts only through cmd.exe
    const validation = runClaude(['plugin', 'validate', copy, '--profile', 'directory', '--strict']);
    if (validation.error) { console.error(`validate: cannot run claude (${validation.error.message})`); code = 2; }
    else if (validation.status !== 0) { console.error(`${validation.stdout}${validation.stderr}`.trim()); code = 1; }
    else console.log(`validate: passed (--profile directory --strict, nothing to report) on the ${files.length} files git would ship`);
}
finally { fs.rmSync(scratch, { recursive: true, force: true }); }
process.exit(code);
