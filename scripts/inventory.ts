#!/usr/bin/env node
// The entry /alfred-tools commands run to read what is installed; the work is in inventory/.
import { blockingStdio } from './core/json-file.ts';
import { runInventoryCommand } from './inventory/command.ts';

blockingStdio(); process.exit(runInventoryCommand(process.argv.slice(2)));
