// The scopes a list gives Cursor's file of a family. In the home folder Project and Global are one Cursor file, so it holds
// both families' scopes: a write for one of them would else take out a server that moved to the other.
import * as roots from '../roots/roots.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import type { Family } from '../roots/types.ts';
import type { CursorPlaceCtx } from './types.ts';

export const cursorScopes = (family: Family, context: CursorPlaceCtx): string[] => (cursorMcp.fileFor('project', context) === cursorMcp.fileFor('global', context)
    ? [...roots.SCOPES.project, ...roots.SCOPES.global]
    : roots.SCOPES[family]);
