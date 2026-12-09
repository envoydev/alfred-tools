// The usage read's one file that touches the outside world: the newest transcripts Claude Code kept for a folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callsIn, projectFolderName } from './count.ts';
import { PROJECTS_FOLDER, SESSION_COUNT, SUBAGENTS_FOLDER, TRANSCRIPT_EXTENSION } from './constants.ts';
import type { Env } from '../core/types.ts';
import type { Usage } from './types.ts';

const transcriptsIn = (dir: string): string[] =>
{
    try { return fs.readdirSync(dir).filter((name) => name.endsWith(TRANSCRIPT_EXTENSION)).map((name) => path.join(dir, name)); }
    catch { return []; }
};
const realPath = (folder: string): string => { try { return fs.realpathSync(folder); } catch { return folder; } };
const modifiedMs = (file: string): number => { try { return fs.statSync(file).mtimeMs; } catch { return 0; } };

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
            try { callsIn(fs.readFileSync(file, 'utf8').split('\n'), calls); }
            catch { /* a transcript that cannot be read counts no call */ }
        }
    }
    return { sessions: newest.length, calls };
}
