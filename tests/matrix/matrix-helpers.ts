// What the matrix files share: the skip when no claude CLI is on PATH, the words a missing network prints, the settings
// that approve every project server, the child-process helpers of the cases that start a server themselves, a folder's
// trust and a key file's line.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import * as cli from '../../scripts/core/claude-cli.ts';
import { expandVars } from '../../scripts/entries/locations.ts';
import type { Env } from '../../scripts/core/types.ts';
import { accountFile } from '../../scripts/core/account.ts';
import { errorCode } from '../../scripts/core/guards.ts';

export const skipAll = cli.available() ? false : 'NOT RUN: no claude CLI on PATH';
export const NETWORK = /could not resolve|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ECONNREFUSED|ECONNRESET|fetch failed|network/i;
export const START_MS = 600000;
// a process group that is already gone: ESRCH, or EPERM on macOS when only exited (zombie) members are left in it
const GONE = new Set(['ESRCH', 'EPERM']);

// every project server approved in the throwaway account folder `account`, a parent folder's included
export const approveProjectServers = (account: string): void => fs.writeFileSync(path.join(account, 'settings.json'), JSON.stringify({ enableAllProjectMcpServers: true }));

export const stop = (child: ChildProcess) =>
{
    if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else
    {
        try { process.kill(-child.pid, 'SIGKILL'); }
        catch (caught) { if (!GONE.has(errorCode(caught) ?? '')) throw caught; }
    }
};

export const which = (bin: string) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], { encoding: 'utf8' }).status === 0;
// ${VAR} and ${VAR:-default}, as Claude Code expands them in an MCP entry: the one expander fetch.ts and fix start a server with
export const expand = (text: string, env: Env): string => expandVars(text, env).value;

// A folder's trust, as the trust dialog writes it in the account file of a harness world (tests/harness.ts), under the
// key Claude Code reads: on Windows the folder with `/` (account.ts projectEntry) - a `\` key leaves the folder untrusted,
// so a project-scope headersHelper never runs (measured, Windows 11 ARM64, 2.1.309, 2026-11-12)
export function trust(h: { env: NodeJS.ProcessEnv }, dir: string, on = true)
{
    const file = accountFile(h.env);
    const doc = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    doc.projects = doc.projects || {};
    const key = process.platform === 'win32' ? dir.replace(/\\/g, '/') : dir;
    doc.projects[key] = { ...(doc.projects[key] || {}), hasTrustDialogAccepted: on };
    fs.writeFileSync(file, JSON.stringify(doc, null, 2));
}

// The user fills a name the apply wrote (`NAME=`), or adds it
export function fill(file: string, name: string, value: string)
{
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const re = new RegExp(`^${name}=.*$`, 'm');
    fs.writeFileSync(file, re.test(text) ? text.replace(re, () => `${name}=${value}`) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${name}=${value}\n`);
}
