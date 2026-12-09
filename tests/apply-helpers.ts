// The builders tests/apply.test.ts shares with the flat apply test files: the written .mcp.json, a run of plan steps,
// and the context of one step run alone.
import path from 'node:path';
import { apply } from '../scripts/apply/run.ts';
import { readMcpJson } from './helpers.ts';
import { load } from '../scripts/catalog/catalog.ts';
import type { ApplyCtx, ApplyOptions, ApplyReport, RunCli } from '../scripts/apply/types.ts';
import type { Env } from '../scripts/core/types.ts';
import type { PlanStep } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

export const mcpJson = (w: World) => readMcpJson(path.join(w.project, '.mcp.json'));

export function runSteps(w: World, list: unknown[], opts: ApplyOptions = {})
{
    const lines: string[] = [];
    const report = apply({ project: w.project, steps: list as PlanStep[], errors: [] }, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: (...a) => lines.push(a.join(' ')), ...opts });
    return { report, text: lines.join('\n') };
}

// A whole ApplyCtx for one step a test runs alone: an empty report, the catalog, and a claude CLI the step must not start
export function stepCtx(project: string, env: Env, tmp: string): ApplyCtx & { report: ApplyReport }
{
    const report: ApplyReport = { applied: [], failed: null, notRun: [], readback: [], keys: [], noop: false, toFetch: [], fetch: null, fetchFile: null, tmp, appliedKeys: new Set(), cursorFiles: new Set(), lists: [] };
    const runCli: RunCli = (args) => { throw new Error(`the step started claude ${args.join(' ')}`); };
    return { project, env, tmp, runCli, catalog: load(), alfredEnabled: false, data: null, report };
}
