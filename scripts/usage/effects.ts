// The usage read's one file that touches the outside world: the newest transcripts Claude Code kept for a folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callsIn, projectFolderName } from './count.ts';
import { MAX_LINE_BYTES, NEWLINE, PROJECTS_FOLDER, READ_CHUNK_BYTES, SESSION_COUNT, SUBAGENTS_FOLDER, TRANSCRIPT_EXTENSION } from './constants.ts';
import type { Env } from '../core/types.ts';
import type { Usage } from './types.ts';

const transcriptsIn = (dir: string): string[] =>
{
    try { return fs.readdirSync(dir).filter((name) => name.endsWith(TRANSCRIPT_EXTENSION)).map((name) => path.join(dir, name)); }
    catch { return []; }
};
const realPath = (folder: string): string => { try { return fs.realpathSync(folder); } catch { return folder; } };
const modifiedMs = (file: string): number => { try { return fs.statSync(file).mtimeMs; } catch { return 0; } };

// A transcript's lines, read a chunk at a time so a file of any size is never one string; a line past MAX_LINE_BYTES is
// skipped whole.
function* linesOf(file: string): Generator<string>
{
    const descriptor = fs.openSync(file, 'r');
    try
    {
        const chunk = Buffer.alloc(READ_CHUNK_BYTES);
        let pending: Buffer[] = [];
        let pendingBytes = 0;
        let skipping = false;
        for (let read = fs.readSync(descriptor, chunk); read > 0; read = fs.readSync(descriptor, chunk))
        {
            let start = 0;
            for (let end = chunk.indexOf(NEWLINE, start); end >= 0 && end < read; end = chunk.indexOf(NEWLINE, start))
            {
                if (!skipping) yield Buffer.concat([...pending, chunk.subarray(start, end)]).toString('utf8');
                pending = []; pendingBytes = 0; skipping = false;
                start = end + 1;
            }
            if (skipping || pendingBytes + read - start > MAX_LINE_BYTES) { pending = []; pendingBytes = 0; skipping = true; continue; }
            pending.push(Buffer.from(chunk.subarray(start, read)));
            pendingBytes += read - start;
        }
        if (!skipping && pendingBytes) yield Buffer.concat(pending).toString('utf8');
    }
    finally { fs.closeSync(descriptor); }
}

// Each server's calls in the newest SESSION_COUNT sessions of `project` and their subagents. null: Claude Code kept no
// session for this folder, or the folder cannot be read. Only the tool names are kept.
export function readUsage(project: string, env: Env): Usage | null
{
    const configDir = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    // the folder as the session started in it, or its real path (macOS's /tmp is /private/tmp)
    const folders = [...new Set([project, realPath(project)])].map((folder) => path.join(configDir, PROJECTS_FOLDER, projectFolderName(folder)));
    const sessionsDir = folders.find((folder) => transcriptsIn(folder).length) ?? folders[0] ?? '';
    const newest = transcriptsIn(sessionsDir).sort((left, right) => modifiedMs(right) - modifiedMs(left)).slice(0, SESSION_COUNT);
    if (!newest.length) return null;
    const calls: Record<string, number> = {};
    for (const session of newest)
    {
        const subagents = transcriptsIn(path.join(session.slice(0, -TRANSCRIPT_EXTENSION.length), SUBAGENTS_FOLDER));
        for (const file of [session, ...subagents])
        {
            try { callsIn(linesOf(file), calls); }
            catch { /* a transcript that cannot be read counts no call */ }
        }
    }
    return { sessions: newest.length, calls };
}
