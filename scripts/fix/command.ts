// The fix command: reads its flags and runs the detectors, the asks or the fixes.
import path from 'node:path';
import * as inventory from '../inventory/inventory.ts';
import * as tmpdir from '../core/tmpdir.ts';
import { errorMessage } from '../core/guards.ts';
import { makeCtx, applyFixes, detectAll, questions, renderFixes } from './fix.ts';
import { SWITCH_FLAGS, VALUE_FLAGS } from './constants.ts';
import type { Env } from '../core/types.ts';
import type { FixArgs, MachineProbe } from './types.ts';

// ---- CLI ------------------------------------------------------------------------------------------------------------

function parseArgs(argv: string[]): FixArgs
{
    const args: FixArgs = { input: {} };
    // one iterator: a flag that takes a value takes the next word from it
    const words = argv[Symbol.iterator]();
    const value = (flag: string) =>
    {
        const flagValue = words.next().value;
        if (flagValue === undefined || flagValue === '' || flagValue.startsWith('--')) throw new Error(`${flag} needs a value`);
        return flagValue;
    };
    for (const argument of words)
    {
        const switchFlag = SWITCH_FLAGS.get(argument);
        if (switchFlag) { args[switchFlag] = true; continue; }
        const valueFlag = VALUE_FLAGS.get(argument);
        if (!valueFlag) throw new Error(`unknown argument '${argument}'`);
        const flagValue = value(argument);
        if (valueFlag === 'input')
        {
            const separatorIndex = flagValue.indexOf('=');
            if (separatorIndex < 1) throw new Error('--input needs key=value');
            args.input[flagValue.slice(0, separatorIndex)] = flagValue.slice(separatorIndex + 1);
        }
        else
        {
            if (Object.hasOwn(args, valueFlag)) throw new Error(`${argument} is given twice`);
            args[valueFlag] = flagValue;
        }
    }
    const modes = [args.detect, args.questions, args.apply].filter(Boolean);
    if (modes.length !== 1) throw new Error('give exactly one of --detect, --questions or --apply');
    return args;
}

export function runFixCommand(argv: string[], { env = process.env, out = (line: string) => process.stdout.write(`${line}\n`), machine }: { env?: Env; out?: (line: string) => unknown; machine?: MachineProbe } = {}): number
{
    let args: FixArgs;
    try { args = parseArgs(argv); }
    catch (caught) { out(`fix: ${errorMessage(caught)}\nusage: node dist/fix.mjs --detect | --questions | --apply <id,id|all> [--only <x>] [--input key=value] [--project <dir>] [--data <dir>]`); return 2; }
    const project = path.resolve(args.project || process.cwd());
    const data = args.data || null;
    const projectInventory = inventory.buildInventory({ project, env, data });
    if (!projectInventory.cli || !projectInventory.cli.ok) { out('alfred-tools: the claude CLI is not on PATH - install Claude Code, then run this again.'); return 3; }
    const context = makeCtx({ inventory: projectInventory, env, machine, data });
    if (args.apply)
    {
        const log = (...lines: string[]) => out(lines.join('\n'));
        const result = applyFixes(context, args.apply.split(',').filter(Boolean), { only: args.only, input: args.input, tmp: args.tmp, log });
        // the last script on <tmp> removes it, unless fetch.ts takes it on
        if (!result.fetchFile) tmpdir.releaseTempDir(result.tmp, log);
        return result.failed ? 1 : 0;
    }
    const detected = detectAll(context, { only: args.only });
    if (args.questions) out(JSON.stringify(questions(detected), null, 2));
    else out(args.json ? JSON.stringify(detected, null, 2) : renderFixes(detected));
    return 0;
}

