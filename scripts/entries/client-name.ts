// The client name an Atlassian sign-in registers with, as values: which URLs need the user's name and how a name is cleaned.
// The name itself is the user's, in .mcps-secrets (CLIENT_NAME.keyName); the bridge reads it at each start and builds the
// metadata (scripts/copied/mcp-bridge.js), so nothing here reads or holds one.
import { SIGN_IN_CLIENT, UNSAFE_NAME_CHARACTERS } from './constants.ts';

// Whether this URL's server refuses an empty name and is registered under the user's own (Atlassian, 0.13.6).
export function needsUserName(url: string): boolean
{
    try { return new URL(url).hostname === SIGN_IN_CLIENT.userNamedHost; }
    catch { return false; }
}

// A name usable in a launch line: the characters cmd would act on and control characters cut out, white space made one
// space, the ends trimmed. '' when nothing is left. The bridge keeps a copy of this rule (tests/lint.ts checks it).
export const cleanedName = (name: string): string => name.replace(UNSAFE_NAME_CHARACTERS, '').replace(/\s+/g, ' ').trim();
