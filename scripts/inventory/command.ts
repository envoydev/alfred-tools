// The inventory command: reads its flags, builds the inventory and writes or prints it.
//
//   node inventory.ts --project <dir> --json <out> [--data <plugin data dir>]   (--data: the roots map, spec D2)
import { checkedTarget, writeJsonNoFollow } from '../core/temp-write.ts';
import { CLI_MISSING_EXIT_CODE, JSON_FILE_REFUSAL, REFUSED_EXIT_CODE } from './constants.ts';
import { buildInventory, keptOf } from './inventory.ts';
import { unreadableNote } from './table.ts';
import { readUsage } from '../usage/effects.ts';

export function runInventoryCommand(argv: string[]): number
{
    const flagValue = (flag: string) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
    const project = flagValue('--project') || process.cwd();
    const named = flagValue('--json');
    // the pre-approved call writes only in the run's temp folder, as plan.ts does
    const outFile = named === undefined ? undefined : checkedTarget(named);
    if (outFile === null) { console.error(`alfred-tools: ${JSON_FILE_REFUSAL}`); return REFUSED_EXIT_CODE; }
    const inventory = buildInventory({ project, data: flagValue('--data') || null });
    if (!inventory.cli || !inventory.cli.ok)
    {
        console.error('alfred-tools: the claude CLI is not on PATH - install Claude Code, then run this again.');
        return CLI_MISSING_EXIT_CODE;
    }
    // the MCP calls in this folder's newest sessions, for the table's note on servers not used here (tool names only)
    const written = { ...keptOf(inventory), usage: readUsage(inventory.project, process.env) };
    if (outFile) writeJsonNoFollow(outFile, written);
    else console.log(JSON.stringify(written, null, 2));
    for (const unreadable of inventory.unreadable)
        console.error(`alfred-tools: ${unreadableNote(unreadable, ' - ', "Claude Code skips that parent folder's servers too; nothing here writes to it.", (scope) => `the ${scope} scope is treated as unreadable and nothing will be written there.`)}`);
    const own = inventory.registrations.filter((registration) => registration.own).length;
    console.log(`inventory: ${inventory.registrations.length} registrations (${inventory.registrations.length - own} match a catalog row, ${own} are your own), ${inventory.plugins.length} plugins${outFile ? ` -> ${outFile}` : ''}`);
    return 0;
}

