// The update command: reads its flags and runs the check, the asks or the apply.
import path from 'node:path';
import * as inventory from '../inventory/inventory.ts';
import * as cli from '../core/claude-cli.ts';
import * as tmpdir from '../core/tmpdir.ts';
import { errorMessage } from '../core/guards.ts';
import { makeCtx, checkUpdates, renderUpdates } from './check.ts';
import { questions } from './asks.ts';
import { applyUpdates, notDoneLine } from './apply.ts';
import { applySteps } from './steps.ts';
import { printedCheck } from './printed.ts';
import { EXIT_CODE, INPUT_FLAG, SWITCHES, VALUED } from './constants.ts';
import type { Env, MachineProbe } from '../core/types.ts';
import type { RunCli } from '../apply/types.ts';
import type { Registry, UpdateArgs } from './types.ts';

// ---- CLI -------------------------------------------------------------------------------------------------------------

const isSwitch = (word: string): word is keyof typeof SWITCHES => Object.hasOwn(SWITCHES, word);
const isValued = (word: string): word is keyof typeof VALUED => Object.hasOwn(VALUED, word);

export function parseArgs(argv: string[]): UpdateArgs
{
    const args: UpdateArgs = { input: {} };
    // one iterator: a flag that takes a value takes the next word from it
    const words = argv[Symbol.iterator]();
    for (const argument of words)
    {
        if (isSwitch(argument)) { args[SWITCHES[argument]] = true; continue; }
        if (!isValued(argument) && argument !== INPUT_FLAG) throw new Error(`unknown argument '${argument}'`);
        const flagValue = words.next().value;
        if (flagValue === undefined || flagValue.startsWith('--')) throw new Error(`${argument} needs a value`);
        // --input, fix.ts's rule: split on the first =, repeatable
        if (!isValued(argument))
        {
            const separatorIndex = flagValue.indexOf('=');
            if (separatorIndex < 1) throw new Error('--input needs key=value');
            args.input[flagValue.slice(0, separatorIndex)] = flagValue.slice(separatorIndex + 1);
            continue;
        }
        const field = VALUED[argument];
        if (args[field] !== undefined) throw new Error(`${argument} is given twice`);
        args[field] = flagValue;
    }
    if ([args.check, args.questions, args.apply, args.steps].filter(Boolean).length !== 1) throw new Error('give exactly one of --check, --questions, --steps or --apply');
    // --steps reads what --questions read: it never refreshes a marketplace
    if (args.steps) args['no-refresh'] = true;
    return args;
}

export async function runUpdateCommand(argv: string[], { env = process.env, out = (line: string) => process.stdout.write(`${line}\n`), machine, registry, now, runCli }: { env?: Env; out?: (line: string) => unknown; machine?: MachineProbe; registry?: Registry; now?: number; runCli?: RunCli } = {}): Promise<number>
{
    let args: UpdateArgs;
    try { args = parseArgs(argv); }
    catch (caught) { out(`update: ${errorMessage(caught)}\nusage: node dist/update.mjs --check | --questions | --steps <id,id|all|none> | --apply <id,id|all|none> [--input key=value] [--no-refresh] [--project <dir>] [--tmp <dir>] [--data <dir>]`); return EXIT_CODE.usage; }
    const project = path.resolve(args.project || process.cwd());
    const projectInventory = inventory.buildInventory({ project, env, run: runCli || cli.runClaude, data: args.data || null });
    if (!projectInventory.cli || !projectInventory.cli.ok) { out('alfred-tools: the claude CLI is not on PATH - install Claude Code, then run this again.'); return EXIT_CODE.noCli; }
    const context = makeCtx({ inventory: projectInventory, project, env, machine, registry, now, runCli: runCli || cli.runClaude, refresh: !args['no-refresh'], data: args.data || null });
    const found = await checkUpdates(context);
    if (args.apply)
    {
        const log = (...lines: string[]) => out(lines.join('\n'));
        const result = applyUpdates(context, args.apply.split(',').filter(Boolean), found, { tmp: args.tmp, log, input: args.input });
        // the last script on <tmp> removes it, unless fetch.ts takes it on; apply() per server never does
        if (!result.fetchFile) tmpdir.releaseTempDir(result.dir, log);
        const notDone = notDoneLine(result);
        if (notDone) out(`\n${notDone}`);
        return result.failed.length || result.unknown.length ? EXIT_CODE.failed : EXIT_CODE.ok;
    }
    if (args.steps) out(JSON.stringify(applySteps(found, args.steps.split(',').filter(Boolean), context.catalog, args.input), null, 2));
    else if (args.questions) out(JSON.stringify(questions(found), null, 2));
    else if (args.json) out(JSON.stringify(printedCheck(found, context.catalog), null, 2));
    else out(renderUpdates(found));
    return EXIT_CODE.ok;
}

