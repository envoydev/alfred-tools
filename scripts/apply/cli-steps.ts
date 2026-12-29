// The CLI steps of an apply: quoting, the calls through the claude CLI, and a key taken back for a replace or a move.
import * as account from '../core/account.ts';
import { deepEqual } from '../core/json-file.ts';
import * as kept from '../core/kept.ts';
import { isRecord } from '../core/guards.ts';
import * as keys from '../keys/keys.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import { matchEntry } from '../inventory/inventory.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Catalog, CatalogRow } from '../catalog/types.ts';
import type { PlanStep } from '../plan/types.ts';
import type { ApplyCtx, Call, StepResult, WriteStep } from './types.ts';

const quote = (text: string): string => (/^[A-Za-z0-9_\-./:=@,+]+$/.test(text) ? text : `'${text.replace(/'/g, "'\\''")}'`);
const restoreLine = (name: string, scope: string, entry: ServerEntry): string => `claude mcp add-json ${quote(name)} ${quote(JSON.stringify(entry))} -s ${scope}`;
// the line that puts a registration back by hand, its credential values as the marker
export function restoreBy(context: { catalog: Catalog }, step: { row?: string | null | undefined }, name: string, scope: string, entry: ServerEntry): string
{
    const keptEntry = kept.maskCredentials(entry, rowOf(context, step));
    return `${restoreLine(name, scope, keptEntry)}${kept.holdsKept(keptEntry) ? ` - put the real value back in place of ${kept.MARKER}` : ''}`;
}
export const rowOf = (context: { catalog: Catalog }, step: { row?: string | null | undefined }): CatalogRow | null => (step.row ? context.catalog.byId.get(step.row) || null : null);

export const readRegistration = account.readRegistration;

// The server as Claude Code holds it now, as the list takes it; null when it does not hold it. The row and route are the
// server's own; after a stop (`stopped`) the entry may be the one from before the plan, so they are the catalog's match of
// the entry as read, and the listed key name stands when neither the entry nor the key files name one.
export function heldByClaude(context: Pick<ApplyCtx, 'project' | 'env' | 'catalog'>, server: Omit<ListServer, 'entry'>, keyFiles: string[], stopped?: { listedKey: string | null }): ListServer | null
{
    const entry = readRegistration(server.name, server.scope, context.project, context.env);
    if (!entry) return null;
    const match = stopped ? matchEntry(entry, context.catalog) : null;
    const { row, route } = match ? { row: match.rowId, route: match.route } : server;
    return lists.fromRegistration({ name: server.name, scope: server.scope, route, entry }, rowOf(context, { row }), server.clients || ['claude'], keyFiles, stopped?.listedKey);
}

export function makeRunner({ project, env, runCli }: Pick<ApplyCtx, 'project' | 'env' | 'runCli'>): Call
{
    return (argv: string[]) =>
    {
        const result = runCli(argv, { cwd: project, env });
        return { ok: !result.error && result.status === 0, out: `${result.stdout}${result.stderr}`.trim().split('\n').slice(-3).join(' | '), result: result };
    };
}

// The CLI's own output can echo the JSON it was given, so a failure's text shows each credential value the entry holds -
// a value put back from the registration, a key written in - as the marker, raw and JSON-escaped alike.
function masked(text: string, entry: ServerEntry, row: CatalogRow | null): string
{
    const values: string[] = [];
    const walk = (node: unknown, keptNode: unknown): void =>
    {
        if (typeof node === 'string') { if (node !== keptNode && node) values.push(node, JSON.stringify(node).slice(1, -1)); return; }
        if (Array.isArray(node) || isRecord(node)) for (const [key, child] of Object.entries(node)) walk(child, kept.valueAt(keptNode, [key]));
    };
    walk(entry, kept.maskCredentials(entry, row));
    return [...new Set(values)].sort((left, right) => right.length - left.length).reduce((maskedText, value) => maskedText.split(value).join(kept.MARKER), text);
}

export function addAndVerify(call: Call, context: Pick<ApplyCtx, 'project' | 'env'>, name: string, scope: string, entry: ServerEntry, row: CatalogRow | null = null): StepResult
{
    const result = call(['mcp', 'add-json', name, JSON.stringify(entry), '-s', scope]);
    if (!result.ok) return { ok: false, detail: `claude mcp add-json ${name} -s ${scope} failed: ${masked(result.out, entry, row)}` };
    const got = readRegistration(name, scope, context.project, context.env);
    if (!got || !deepEqual(got, entry)) return { ok: false, detail: `'${name}' at ${scope} scope did not read back as written` };
    return { ok: true, detail: `added '${name}' at ${scope} scope` };
}

export function removeAndVerify(call: Call, context: Pick<ApplyCtx, 'project' | 'env'>, name: string, scope: string): StepResult
{
    const result = call(['mcp', 'remove', name, '-s', scope]);
    if (!result.ok) return { ok: false, detail: `claude mcp remove ${name} -s ${scope} failed: ${result.out}` };
    if (readRegistration(name, scope, context.project, context.env)) return { ok: false, detail: `'${name}' is still at ${scope} scope after the remove` };
    return { ok: true, detail: `removed '${name}' from ${scope} scope` };
}

const isWriteStep = (step: PlanStep): step is WriteStep => step.op === 'mcp-add' || step.op === 'mcp-replace' || step.op === 'mcp-move';

// A replace or a move read from a kept plan gets its real values back from the registration it was read from: the old
// name and scope for a move, its own for a replace.
export function restoreStep(step: PlanStep, context: ApplyCtx): { step: PlanStep; error?: undefined } | { error: string; step?: undefined }
{
    if (!isWriteStep(step) || !(kept.holdsKept(step.entry) || kept.holdsKept('old' in step ? step.old : undefined))) return { step };
    if (step.op === 'mcp-add') return { error: `'${step.name}' holds a kept value and no registration to take it from - run the command again` };
    const from = step.op === 'mcp-move' ? step.from : { name: step.name, scope: step.scope };
    const changed = { error: `'${from.name}' changed since it was read - run the command again` };
    const source = readRegistration(from.name, from.scope, context.project, context.env);
    const row = rowOf(context, step);
    if (!source || (step.old && !deepEqual(kept.maskCredentials(source, row), step.old))) return changed;
    const restored = kept.restore(step.entry, source, row);
    if (restored.error !== undefined) return changed;
    return { step: { ...step, entry: restored.entry, old: step.old ? source : step.old } };
}

// A stdio key at apply (R7): the step's `key` ({ name, files }, the stdio chain the plan named) fills the route's token
// fields with the first non-empty value of that name. Not filled there: a replace or a move keeps the key the
// registration holds now (its `old`, restored from the live registration) - a value of nothing but ${VAR} placeholders
// is no key - else the field is written empty, never a ${VAR} (spec D5). A step without `key` is written as planned.
// -> { step, note } - the note names the key and the files, never a value.
export function fillStep(step: PlanStep, context: ApplyCtx): { step: PlanStep; note: string | null }
{
    if (!isWriteStep(step) || !step.key) return { step, note: null };
    const { key, route: routeId } = step;
    const row = rowOf(context, step);
    const route = row && row.routes && routeId !== null ? row.routes[routeId] : null;
    const tokenVar = route ? route.tokenVar : undefined;
    if (!route || !tokenVar || routeId === null) return { step, note: null };
    const to = step.op === 'mcp-move' ? step.to : { name: step.name, scope: step.scope };
    const where = `'${to.name}' (${to.scope})`;
    const { name, files } = key;
    const fill = (value: string): PlanStep => ({ ...step, entry: keys.fillKeys(step.entry, row, routeId, to.scope, { [tokenVar]: value }) });
    const found = keys.valueIn(files, name);
    if (found) return { step: fill(found.value), note: `${name} for ${where} from ${found.file}` };
    const old = 'old' in step ? step.old : undefined;
    const held = old ? keys.tokenFields(old, route).map((field) => keys.valueAt(old, field.at)).find((candidate) => typeof candidate === 'string' && candidate !== '' && !keys.PLACEHOLDER.test(candidate) && !candidate.includes(kept.MARKER)) : undefined;
    if (typeof held === 'string') return { step: fill(held), note: `${name} for ${where} is in none of ${files.join(', ')} - the key it holds is kept; fill ${name} in ${files[0]} to replace it` };
    return { step: fill(''), note: `${name} for ${where} is in none of ${files.join(', ')} - written empty: fill ${name} in ${files[0]}, then run /alfred-tools:configure and keep ${name} as the key's name - it writes the key in` };
}

