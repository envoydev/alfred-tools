#!/usr/bin/env node
// The entry /alfred-tools commands run to fetch what an apply registered; the work is in apply/.
import { blockingStdio } from './core/json-file.ts';
import { exitWhenSettled } from './core/exit.ts';
import { runFetchCommand } from './apply/fetch-command.ts';

blockingStdio(); exitWhenSettled(runFetchCommand(process.argv.slice(2)), 'fetch');
