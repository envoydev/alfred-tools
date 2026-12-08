// What the matrix files share: the skip when no claude CLI is on PATH, the words a missing network prints, the settings
// that approve every project server, and the child-process helpers of the cases that start a server themselves.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import * as cli from '../../scripts/core/claude-cli.ts';
import { expandVars } from '../../scripts/entries/locations.ts';
import type { Env } from '../../scripts/core/types.ts';

export const skipAll = cli.available() ? false : 'NOT RUN: no claude CLI on PATH';
export const NETWORK = /could not resolve|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ECONNREFUSED|ECONNRESET|fetch failed|network/i;
export const START_MS = 600000;

// every project server approved in the throwaway account folder `account`, a parent folder's included
export const approveProjectServers = (account: string): void => fs.writeFileSync(path.join(account, 'settings.json'), JSON.stringify({ enableAllProjectMcpServers: true }));

export const stop = (child: ChildProcess) =>
{
    if (child.exitCode !== null || child.signalCode !== null) return;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ }
};

export const which = (bin: string) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], { encoding: 'utf8' }).status === 0;
// ${VAR} and ${VAR:-default}, as Claude Code expands them in an MCP entry: the one expander fetch.ts and fix start a server with
export const expand = (text: string, env: Env): string => expandVars(text, env).value;
