// The plan line of a step the lists, Cursor and Claude Code's settings file take.
import * as roots from '../roots/roots.ts';
import { SETTINGS_ENV_KEY, START_TIMEOUT_WORDS } from './start-timeout-constants.ts';
import type { CursorWritePlanStep, DenyReadStep, FileStep, ListWriteStep, SettingsEnvStep } from './types.ts';

// The plan line of a list-write, retire-record, cursor-write, deny-read or settings-env step.
export function renderLine(step: ListWriteStep | FileStep | CursorWritePlanStep | DenyReadStep | SettingsEnvStep): string
{
    if (step.op === 'settings-env') return `   adds ${Object.entries(step.env).map(([name, value]) => `${name}=${value}`).join(' and ')} to ${SETTINGS_ENV_KEY} in ${step.file}  (${START_TIMEOUT_WORDS.effect} - ${START_TIMEOUT_WORDS.reason})`;
    if (step.op === 'deny-read') return `   adds ${step.rules.join(' and ')} to permissions.deny in ${step.file}  (keeps AI sessions out of the sign-in tokens and the key file)`;
    if (step.op === 'cursor-write') return [
        `   writes ${step.file}  (Cursor: the servers set up for it; your own entries kept)`,
        ...(step.leaves || []).map(({ name, scope }) => `   removes ${name} from Cursor at ${scope} scope`),
        ...(step.replace || []).map((name) => `   replaces your own ${name} in ${step.file}`),
    ].join('\n');
    if (step.op === 'retire-record') return `   moves ${step.file} aside as ${roots.FILES.record}.0.4.bak  (its entries are in mcps.json now)`;
    return step.empty ? `   removes ${step.file}  (no server is listed)` : `   writes ${step.file}  (the servers alfred-tools manages, and the ones left on their own)`;
}
