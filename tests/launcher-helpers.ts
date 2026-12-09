// The builders the key launcher tests share (key-to-launcher, key-to-launcher-cursor, launcher-install): a key value made
// per run, the global root, a .mcps-secrets writer, the plain github entry that holds its key, the key-to-launcher
// findings, the files that show a value, and a 0.6.0 list whose github registration drifted from it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { load } from '../scripts/catalog/catalog.ts';
import * as roots from '../scripts/roots/roots.ts';
import { maskCredentials } from '../scripts/core/kept.ts';
import { detectAll } from '../scripts/fix/fix.ts';
import { files, present, put, writeJson } from './helpers.ts';
import { ctxOf, ptRoot, seed } from './fix-helpers.ts';
import type { Finding } from '../scripts/fix/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

const catalog = load();
export const GITHUB_KEY = 'GITHUB_PERSONAL_ACCESS_TOKEN';
const GITHUB_IMAGE = 'ghcr.io/github/github-mcp-server:v2.1.0';
export const keyValue = (): string => ['k', crypto.randomBytes(12).toString('hex')].join('-');
export const globalRoot = (w: World): string => path.join(w.home, '.alfred-tools');
export const secrets = (dir: string, pairs: Record<string, string>): void => put(path.join(dir, roots.FILES.secrets), Object.entries(pairs).map(([name, value]) => `${name}=${value}\n`).join(''));
export const plainGithub = (value: string, after: string[] = []): ServerEntry => ({ command: 'docker', args: ['run', '-i', '--rm', '-e', GITHUB_KEY, GITHUB_IMAGE, 'stdio', ...after], env: { [GITHUB_KEY]: value } });
export const found = (w: World): Finding[] => detectAll(ctxOf(w)).found.filter((finding) => finding.id === 'key-to-launcher');
// the first key-to-launcher finding, which the test expects to be there
export const firstFinding = (w: World): Finding => present(found(w)[0], 'a key-to-launcher finding');
export const tmpOf = (w: World): string => path.join(w.dir, 'tmp');
// the key file and the fake claude's call log are the two files allowed to hold a key value
export const filesShowing = (w: World, value: string): string[] => files(w.dir).filter((file) => ![roots.FILES.secrets, 'calls.jsonl'].includes(path.basename(file)) && fs.readFileSync(file, 'utf8').includes(value));

// a 0.6.0 list holding plain github at Local, and a registration that drifted from it with an arg the list lacks
export function driftedGithub(w: World, key: string): void
{
    secrets(ptRoot(w), { [GITHUB_KEY]: key });
    writeJson(path.join(ptRoot(w), 'mcps.json'), { version: 1, servers: [{ name: 'github', scope: 'local', row: 'github', route: 'local', clients: ['claude'], entry: maskCredentials(plainGithub(key), catalog.byId.get('github')), key: GITHUB_KEY }], own: [] });
    seed(w, 'github', 'local', plainGithub(key, ['--read-only']));
}
