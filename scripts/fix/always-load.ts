// context7-always-load (0.11.0): the hosted context7 server marks both its tools to load upfront, so their schemas sit in
// every session. A route that sets `"alwaysLoad": false` in the catalog keeps them behind tool search, which Claude Code
// 2.1.287 and later honours. This row adds that field to a hosted registration an older alfred-tools wrote without it. A
// registration that already holds the field, either value, is the user's choice and stays as it is. The fix edits the entry
// as read, so the pin, the URL and the key helper stay.
import * as common from './common.ts';
import { ALWAYS_LOAD_KEY } from '../entries/constants.ts';
import { FIX_ID } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Finding, FixCtx } from './types.ts';

export function context7AlwaysLoadDetect(context: FixCtx): Finding[]
{
    return common.registrationsOf(context, FIX_ID.context7AlwaysLoad).flatMap((registration) =>
    {
        const route = common.routeOf(context, registration);
        if (!route || route.alwaysLoad !== false || Object.hasOwn(registration.entry, ALWAYS_LOAD_KEY)) return [];
        return [common.finding(FIX_ID.context7AlwaysLoad, registration, 'its two tools load upfront in every session; "alwaysLoad": false keeps them behind tool search', { route: registration.route })];
    });
}

export const context7AlwaysLoadFix = (entry: ServerEntry): ServerEntry => ({ ...entry, [ALWAYS_LOAD_KEY]: false });
