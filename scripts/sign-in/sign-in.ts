// What a sign-in on the shared mcp-remote sign-in (spec D, ruling 12) is made of: the client line for a registration, the
// file its sign-in is stored in, and the words for a run that failed. effects.ts runs it.
import crypto from 'node:crypto';
import path from 'node:path';
import { FILES } from '../core/constants.ts';
import { errorCode } from '../core/guards.ts';
import { signInMetadataOf, signInParts } from '../entries/sign-in.ts';
import { clientNameArgs } from '../entries/launcher.ts';
import { NODE_COMMAND, SIGN_IN_CLIENT } from '../entries/constants.ts';
import { AUTH_TIMEOUT_FLAG, AUTH_TIMEOUT_SECONDS, CLIENT_BIN, CMD_RUN, CONTROL_CHARACTER_PATTERN, MAX_LINE_LENGTH, NPX, NPX_FLAGS, PID_PREFIX_PATTERN, REASON_LENGTH_LIMIT, REASON_PATTERN, REASON_SEPARATOR, REDACTED, SECRET_PATTERN, STACK_LINE_PATTERN, TIMEOUT_ERROR_CODE, TOKENS_SUFFIX, URL_QUERY_PATTERN } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { RunResult, SignInCommand } from './types.ts';

// The client line for a registration in the shared sign-in form: the same pin, the same URL and the same env (the sign-in
// folder, the cut-off). Windows runs npx through cmd /c, as the registration does. An Atlassian registration runs through its
// bridge, which adds the client metadata from .mcps-secrets and starts npx the same way. -> null when it is not that form
export function signInCommand(entry: ServerEntry, platform: string): SignInCommand | null
{
    const parts = signInParts(entry);
    if (!parts) return null;
    const client = [...NPX_FLAGS, parts.pin, CLIENT_BIN, parts.url, AUTH_TIMEOUT_FLAG, String(AUTH_TIMEOUT_SECONDS)];
    const env: Record<string, string> = {};
    for (const [variableName, value] of Object.entries(entry.env || {})) if (typeof value === 'string') env[variableName] = value;
    if (parts.bridge) return { command: NODE_COMMAND, args: clientNameArgs(parts.bridge, NPX, client), env };
    // the client binary's own name is 'MCP CLI Client': the registration takes the URL's client metadata, as the server's start does
    const args = [...client, SIGN_IN_CLIENT.flag, signInMetadataOf(parts.url)];
    const [shell, runFlag] = CMD_RUN;
    const launch = platform === 'win32' ? { command: shell, args: [runFlag, NPX, ...args] } : { command: NPX, args };
    return { ...launch, env };
}

// The file the client stores the sign-in in, by name only: <dir>/mcp-remote-v1/<md5 of the URL>_tokens.json
export const tokensFileOf = (dir: string, url: string): string => path.join(dir, FILES.signIns, `${crypto.createHash('md5').update(url).digest('hex')}${TOKENS_SUFFIX}`);

// One stderr line of the client as a reason for a failure, or null when it is none: it says error, rejected, refused,
// denied, invalid or failed, and is no stack line. The pid prefix, any URL query, the value after a secret's name and any control character are cut, and
// the rest to REASON_LENGTH_LIMIT characters.
export function reasonLineOf(rawLine: string): string | null
{
    if (rawLine.length > MAX_LINE_LENGTH || STACK_LINE_PATTERN.test(rawLine)) return null;
    const text = rawLine.replace(PID_PREFIX_PATTERN, '').replace(URL_QUERY_PATTERN, '').replace(SECRET_PATTERN, `$1=${REDACTED}`).replace(CONTROL_CHARACTER_PATTERN, '').trim();
    return REASON_PATTERN.test(text) ? text.slice(0, REASON_LENGTH_LIMIT) : null;
}

// Why a run that did not exit 0 failed, in words that hold nothing the client printed but the sign-in link it named,
// which a run that gave up reports only as a past link: the client and its callback are gone, a new run prints a new one -
// and, for a run that exited with a code, the reason lines of reasonLineOf (the last few the client wrote).
export function failureOf(result: RunResult, link: string | null, reasons: readonly string[] = []): string
{
    // the run's own timeout sets this code and a signal: say what it means, not 'ETIMEDOUT'
    if (result.error && errorCode(result.error) === TIMEOUT_ERROR_CODE)
    {
        return `sign-in failed: gave up after ${AUTH_TIMEOUT_SECONDS} s waiting for the browser sign-in${link ? ` - the link was ${link}; run it again and open the link it prints` : ''}`;
    }
    if (result.error) return `sign-in failed: ${result.error.message}`;
    if (result.signal) return `sign-in failed: the client was stopped by ${result.signal} (it waits ${AUTH_TIMEOUT_SECONDS} s for the browser)`;
    return `sign-in failed: exit ${result.status}${reasons.length ? ` - ${reasons.join(REASON_SEPARATOR)}` : ''}`;
}
