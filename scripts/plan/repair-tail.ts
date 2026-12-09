// A repair's tail (spec D1, D9): the list and Cursor steps after a fix or an update rewrote registrations. Logic only: the
// catalog and Cursor's file are handed in (effects.ts holds the reads).
import * as roots from '../roots/roots.ts';
import * as keys from '../keys/keys.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import { deepEqual } from '../core/json-file.ts';
import { REG_OPS, listSteps } from './lists.ts';
import { cursorSteps, SCOPES, heldCopies, keepOf } from './cursor-steps.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Catalog } from '../catalog/types.ts';
import type { Inventory } from '../inventory/types.ts';
import type { ListCtx, ListWriteStep, PlanOut, PlanStep, RegistrationStep, RepairCtx, RepairOptions, RepairReads } from './types.ts';

// ---- a repair's tail (spec D1, D9) -------------------------------------------------------------------------------------

// What a fix or an update writes after its registration steps: each list the steps' servers sit in, from the
// registrations as read back, and Cursor's files from those lists - a copy Cursor lacks or one changed by hand left out
// and named. Only lists that exist are written: a family with none waits for list-import. `refresh`: [{ name, scope }]
// whose Cursor copy is refilled from .mcps-secrets at apply with no list change (token-sync). `repoint`: [{ name, scope }]
// whose list entry and Cursor copy follow a moved root (root-repoint, spec D3), `normalize` re-pointing an entry - a
// Cursor copy that differs from its list only by the moved root is written, not held. Notes go to context.notes.
export function repairTailWith(reads: RepairReads, inventory: Inventory, context: RepairCtx, regSteps: PlanStep[], { refresh = [], repoint = [], normalize, clientsFor, bridgeFor }: RepairOptions = {}): PlanStep[]
{
    const catalog = context.catalog || reads.catalog();
    const notes = context.notes || [];
    const usable = (family: string) => { const familyList = inventory.lists && inventory.lists[family]; return familyList && !familyList.note && !familyList.old ? familyList : null; };
    // a two-form entry keeps two forms: apply builds Cursor's bridge again from the entry as read, its pin kept
    const formFor = new Map<string, string | null>();
    for (const step of regSteps.filter((candidate): candidate is RegistrationStep => REG_OPS.includes(candidate.op)))
    {
        const key = lists.regKey(step);
        const familyList = usable(roots.familyOf(step.op === 'mcp-move' ? step.to.scope : step.scope));
        const prior = familyList ? (familyList.servers || []).find((server) => lists.serverKey(server) === key) : null;
        // a two-form entry keeps two forms; so does one `bridgeFor` names - an adopted server whose helper just became this
        // plugin's, so its Cursor copy is built as the bridge (helper-foreign). No other repair changes a copy's form.
        if (key !== null && ((prior && prior.cursorEntry) || (bridgeFor && bridgeFor.has(key)))) formFor.set(key, 'two');
    }
    const listContext: ListCtx = { platform: context.platform, project: context.project || inventory.project, home: context.home, env: context.env || {}, catalog, roots: null, uses: [], formFor, clientsFor, exists: context.exists, normalizeCopy: normalize };
    const out: PlanOut = { steps: [], notes, errors: [] };
    const listWrites = listSteps(inventory, listContext, out, regSteps);
    // the key's name, from the key files of the roots in use
    const rootPaths = { project: inventory.roots && inventory.roots.project ? inventory.roots.project.path : null, global: inventory.roots && inventory.roots.global ? inventory.roots.global.path : null };
    for (const listStep of listWrites)
        for (const upsert of (listStep.op === 'list-write' && listStep.upserts) || [])
            if (!upsert.keyFiles)
            {
                const files = keys.stdioChain({ scope: upsert.server.scope, projectRoot: rootPaths.project, globalRoot: rootPaths.global, platform: context.platform });
                if (files.length) upsert.keyFiles = files;
            }
    // a re-pointed server the registration steps did not reach: its list entry as listed, re-pointed (root-repoint)
    for (const item of repoint)
    {
        const family = roots.familyOf(item.scope);
        const familyList = usable(family);
        const prior = familyList ? (familyList.servers || []).find((server) => server.name === item.name && server.scope === item.scope) : null;
        if (!familyList || !prior) continue;
        let write = listWrites.find((step): step is ListWriteStep => step.op === 'list-write' && step.file === familyList.file);
        if (!write)
        {
            write = { op: 'list-write', file: familyList.file, family, upserts: [], drops: [], own: null, why: `${familyList.file}: the paths into the moved root re-pointed` };
            listWrites.push(write);
        }
        if (write.upserts.some((upsert) => upsert.server.name === item.name && upsert.server.scope === item.scope)) continue;
        const again = (entry: ServerEntry) => (normalize ? normalize(entry) : entry);
        write.upserts.push({ server: { ...prior, entry: again(prior.entry), ...(prior.cursorEntry ? { cursorEntry: again(prior.cursorEntry) } : {}) }, after: null, cursorFile: null });
    }
    out.steps = [...regSteps, ...listWrites];
    const cursor = cursorSteps(inventory, listContext, out, {});
    for (const error of out.errors) notes.push(`${error} - Cursor's file is left; run /alfred-tools:configure`);
    const blocked = new Set(out.errors.length ? cursor.map((cursorStep) => cursorStep.file) : []);
    const written = cursor.filter((cursorStep) => !blocked.has(cursorStep.file));
    // a Cursor copy refilled from .mcps-secrets with the list as it is
    for (const family of [...new Set(refresh.map((item) => roots.familyOf(item.scope)))])
    {
        const familyList = usable(family);
        const file = cursorMcp.fileFor(family, listContext);
        if (!familyList || written.some((cursorStep) => cursorStep.file === file)) continue;
        const why = cursorMcp.refusal(reads.readCursorFile(file));
        if (why) { notes.push(`Cursor: ${file} ${why} - not written`); continue; }
        const scopes = SCOPES[family];
        const before = cursorMcp.managedSet([{ file: familyList.file, scopes, servers: familyList.servers || [] }]);
        const hold = heldCopies(file, before, before, listContext, out);
        written.push({ op: 'cursor-write', file, family: family, lists: [{ file: familyList.file, scopes }], before: [...before.keys()], skip: hold, replace: [], reapprove: refresh.filter((item) => roots.familyOf(item.scope) === family && !hold.includes(item.name)).map((item) => item.name), why: `${file}: the key refilled from .mcps-secrets` });
    }
    return [...listWrites, ...written];
}

// What changed outside alfred-tools (spec D1): each list entry whose Claude registration differs after kept.maskCredentials,
// then each the list names that Claude Code no longer has. Install, configure and update print these first; only fix
// changes either.
export function changedOutside(inventory: Inventory, catalog: Catalog): string[]
{
    const changed: string[] = [];
    const missing: string[] = [];
    for (const family of roots.FAMILIES)
    {
        const familyList = inventory.lists && inventory.lists[family];
        if (!familyList || familyList.note || familyList.old) continue;
        for (const server of familyList.servers || [])
        {
            if (!(server.clients || ['claude']).includes('claude')) continue;
            const registration = (inventory.registrations || []).find((candidate) => candidate.name === server.name && candidate.scope === server.scope);
            if (!registration) missing.push(`${server.name} is on the list but not in Claude Code - run /alfred-tools:fix`);
            else if (!deepEqual(keepOf(catalog, registration.entry, server.row), server.entry)) changed.push(`${server.name} was changed outside alfred-tools`);
        }
    }
    return [...changed, ...missing];
}
