// A workspace member's Cursor file that cannot be written: whether it can still hold a server the plan takes off Cursor.
import fs from 'node:fs';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import * as workspace from '../roots/workspace.ts';
import type { Workspace } from '../roots/types.ts';
import type { ListCtx } from './types.ts';

const realOf = (file: string): string | null => { try { return fs.realpathSync(file); } catch { return null; } };

// The Cursor files this plan writes beside `memberFile`: the project's own, and each other member's that can be written.
export function writtenFiles(record: Workspace, context: ListCtx, memberFile: string): string[]
{
    const members = workspace.membersBelow(record, context.project)
        .map((member) => cursorMcp.fileFor('project', { ...context, project: member.folder }))
        .filter((file) => file !== memberFile && !cursorMcp.refusal(cursorMcp.readCursor(file)));
    return [cursorMcp.fileFor('project', context), ...members];
}

// -> the names the file can hold: each one that stands in quotes in its text, or all of them where it cannot be read.
// A link to a file the plan writes holds what that write leaves, so none.
export function stillHeld(memberFile: string, names: string[], written: string[]): string[]
{
    const target = realOf(memberFile);
    if (target !== null && written.some((file) => realOf(file) === target)) return [];
    let text: string;
    try { text = fs.readFileSync(memberFile, 'utf8'); }
    catch { return names; }
    return names.filter((name) => text.includes(JSON.stringify(name)));
}

// A refusal that names no remedy of its own takes the general one.
export const withRemedy = (refusal: string): string => (refusal.includes(' - ') ? refusal : `${refusal} - correct the file, then run this again`);
