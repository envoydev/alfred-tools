#!/usr/bin/env node
// The entry /alfred-tools commands run to apply a plan; the work is in apply/.
import { blockingStdio } from './core/json-file.ts';
import { runApplyCommand } from './apply/command.ts';

blockingStdio(); process.exit(runApplyCommand(process.argv.slice(2)));
