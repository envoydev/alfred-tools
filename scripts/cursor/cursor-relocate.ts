// The cursor-relocate step (project-moved): the named servers of one Cursor file re-pointed at the moved project, each from
// the entry the file holds, so what the user changed or added there stays, with the file's other entries and keys. A file
// the reader refuses is left; the write is cursor-write's own.
import * as account from '../core/account.ts';
import { readCursor, refusal, writeCursor } from './cursor-mcp.ts';
import { relocateEntry } from '../fix/moved-paths.ts';
import { deepEqual } from '../core/json-file.ts';
import { CURSOR_APP } from './constants.ts';
import type { Env } from '../core/types.ts';
import type { CursorRelocateStep } from '../plan/types.ts';
import type { StepResult } from '../apply/types.ts';

export function cursorRelocate(step: CursorRelocateStep, context: { project: string; env: Env }): StepResult
{
    const read = readCursor(step.file);
    const why = refusal(read);
    if (why) return { ok: false, detail: `${step.file} ${why} - left as it is` };
    if (read.state !== 'ok') return { ok: true, detail: `${step.file} is not there - left`, cursor: CURSOR_APP.unchanged };
    const machine = { platform: process.platform, project: context.project, home: account.homeDir(context.env) };
    const servers: Record<string, unknown> = { ...read.doc.mcpServers };
    const changed = step.names.filter((name) =>
    {
        const entry = Object.hasOwn(read.servers, name) ? read.servers[name] : undefined;
        if (!entry) return false;
        const moved = relocateEntry(entry, step, machine);
        servers[name] = moved;
        return !deepEqual(moved, entry);
    });
    if (!changed.length) return { ok: true, detail: `${step.file} names ${step.from} no more - left as it is`, cursor: CURSOR_APP.unchanged };
    const back = writeCursor(step.file, { ...read.doc, mcpServers: servers }, read);
    if (back && !deepEqual(back.servers, servers)) return { ok: false, detail: `${step.file}: ${changed.join(', ')} did not read back as written` };
    return { ok: true, detail: `wrote ${step.file} (${changed.join(', ')}: ${step.from} -> ${step.to})`, cursor: CURSOR_APP.written };
}
