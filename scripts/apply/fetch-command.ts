// The fetch command: runs a fetch file and releases its <tmp>.
import fs from 'node:fs';
import path from 'node:path';
import * as tmpdir from '../core/tmpdir.ts';
import { errorMessage, isRecord } from '../core/guards.ts';
import { VERSION, runFetchJob } from './fetch.ts';
import type { FetchJob } from './types.ts';

// The fetch file's top level, as writeJob leaves it; its steps are read as the job runs.
const isFetchJob = (value: unknown): value is FetchJob => isRecord(value) && value['version'] === VERSION && Array.isArray(value['fetch']) && Array.isArray(value['check']) && typeof value['project'] === 'string' && value['project'] !== '';

export async function runFetchCommand(argv: string[]): Promise<number>
{
    const file = argv[0];
    if (!file) { console.error('usage: fetch.mjs <fetch.json>'); return 2; }
    let job: unknown;
    try { job = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (caught) { console.error(`fetch: cannot read ${file} (${errorMessage(caught)})`); return 2; }
    if (!isFetchJob(job)) { console.error(`fetch: ${file} is not a fetch file of version ${VERSION}`); return 2; }
    const log = (...lines: string[]) => console.log(lines.join('\n'));
    const result = await runFetchJob(job, { log });
    // the last script on the command's <tmp>: the folder the fetch file sits in goes with it
    tmpdir.releaseTempDir(path.dirname(path.resolve(file)), log);
    return result.warnings.length ? 1 : 0;
}

