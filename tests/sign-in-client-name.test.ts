// The client name a shared sign-in registers with (0.13.6): nameless, except GitLab ('Claude Code') and Atlassian, whose v2
// auth server refuses an empty name - its sign-in starts through the bridge (bridge 8) and registers under the name the user
// writes in .mcps-secrets as ATLASSIAN_CLIENT_NAME, so no name sits in a registration. The names are synthetic.
import test from 'node:test';
import assert from 'node:assert';
import { currentSignInOf, isCurrentSignIn, mcpRemotePackage, signInFormOf, signInLabelOf, signInMetadataOf, signInParts } from '../scripts/entries/sign-in.ts';
import { clientNameParts } from '../scripts/entries/launcher.ts';
import { bridgeFileOf, bridgeParts } from '../scripts/entries/entry.ts';
import { cleanedName, needsUserName } from '../scripts/entries/client-name.ts';
import { CLIENT_NAME, SIGN_IN_CLIENT } from '../scripts/entries/constants.ts';
import { fetchStep } from '../scripts/entries/names.ts';
import { load } from '../scripts/catalog/catalog.ts';
import type { ServerEntry } from '../scripts/core/types.ts';

const catalog = load();
const pin = `${mcpRemotePackage(catalog).name}@${mcpRemotePackage(catalog).version}`;
const ATLASSIAN = 'https://mcp.atlassian.com/v2/mcp';
const SENTRY = 'https://mcp.sentry.dev/mcp';
const GITLAB = 'https://gitlab.example.test/api/v4/mcp';
const KEY = CLIENT_NAME.keyName;
const metadataOf = (name: string) => JSON.stringify({ client_name: name, client_uri: 'http://localhost', software_id: '', software_version: '' });
const inline = (url: string, metadata: string | null, dir = '/r/sign-in'): ServerEntry =>
    ({ type: 'stdio', command: 'npx', args: ['-y', pin, url, ...(metadata === null ? [] : [SIGN_IN_CLIENT.flag, metadata])], env: { npm_config_before: mcpRemotePackage(catalog).cutoff, MCP_REMOTE_CONFIG_DIR: dir } });
const bridged = (dir = '/r/sign-in', globalRoot: string | null = null, key: string = KEY): ServerEntry =>
    ({ type: 'stdio', command: 'node', args: ['/r/mcp-bridge.js', CLIENT_NAME.flag, key, ...(globalRoot ? [globalRoot] : []), '--', 'npx', '-y', pin, ATLASSIAN], env: { npm_config_before: mcpRemotePackage(catalog).cutoff, MCP_REMOTE_CONFIG_DIR: dir } });

test('an atlassian sign-in is built as the bridge form: node, the bridge in the root, the key name, the pinned mcp-remote', () =>
{
    const built = signInFormOf(ATLASSIAN, '/r', catalog, { platform: 'darwin' });
    assert.strictEqual(built.command, 'node');
    assert.deepStrictEqual(built.args, ['/r/mcp-bridge.js', '--client-name', KEY, '--', 'npx', '-y', pin, ATLASSIAN]);
    assert.strictEqual(built.env?.['MCP_REMOTE_CONFIG_DIR'], '/r/sign-in');
    assert.strictEqual(built.env?.['npm_config_before'], mcpRemotePackage(catalog).cutoff);
    assert.ok(!JSON.stringify(built).includes(SIGN_IN_CLIENT.flag), 'no client metadata, and no name, sits in the registration');
});

test('the bridge form takes the global root at local scope, and on win32 the bridge starts npx - no cmd /c in the registration', () =>
{
    const local = signInFormOf(ATLASSIAN, '/r', catalog, { platform: 'darwin', globalRoot: '/g' });
    assert.deepStrictEqual(local.args?.slice(0, 5), ['/r/mcp-bridge.js', '--client-name', KEY, '/g', '--']);
    const windows = signInFormOf(ATLASSIAN, 'C:\\r', catalog, { platform: 'win32' });
    assert.strictEqual(windows.command, 'node');
    assert.deepStrictEqual(windows.args?.slice(0, 4), ['C:\\r\\mcp-bridge.js', '--client-name', KEY, '--']);
    assert.strictEqual(windows.args?.[4], 'npx');
});

test('a sentry form stays nameless and a gitlab one stays Claude Code, run by npx itself', () =>
{
    assert.deepStrictEqual(signInFormOf(SENTRY, '/r', catalog, { platform: 'darwin' }).args?.slice(-2), [SIGN_IN_CLIENT.flag, SIGN_IN_CLIENT.nameless]);
    assert.deepStrictEqual(signInFormOf(GITLAB, '/r', catalog, { platform: 'darwin' }).args?.slice(-2), [SIGN_IN_CLIENT.flag, SIGN_IN_CLIENT.named]);
    assert.strictEqual(signInFormOf(SENTRY, '/r', catalog, { platform: 'darwin' }).command, 'npx');
    assert.strictEqual(signInMetadataOf('https://mcp.atlassian.com.example.test/mcp'), SIGN_IN_CLIENT.nameless, 'a look-alike host');
    assert.strictEqual(needsUserName(ATLASSIAN) && needsUserName('https://mcp.atlassian.com/v1/mcp'), true);
    assert.strictEqual(needsUserName(SENTRY) || needsUserName(GITLAB), false);
});

test('signInParts reads the bridge form: the URL, the folder, the pin and the bridge around them', () =>
{
    const parts = signInParts(bridged('/r/sign-in', '/g'));
    assert.strictEqual(parts?.url, ATLASSIAN);
    assert.strictEqual(parts?.pin, pin);
    assert.strictEqual(parts?.dir, '/r/sign-in');
    assert.deepStrictEqual([parts?.bridge?.path, parts?.bridge?.keyName, parts?.bridge?.globalRoot], ['/r/mcp-bridge.js', KEY, '/g']);
    assert.strictEqual(signInParts(inline(SENTRY, SIGN_IN_CLIENT.nameless))?.bridge, null);
});

test('the client-name launch is no URL bridge and no key launcher, and its bridge file and fetch are found', () =>
{
    const entry = bridged();
    assert.strictEqual(bridgeParts(entry), null);
    assert.strictEqual(clientNameParts(entry)?.inner.command, 'npx');
    assert.strictEqual(bridgeFileOf(entry), '/r/mcp-bridge.js');
    assert.strictEqual(clientNameParts({ command: 'node', args: ['/r/mcp-bridge.js', '--client-name', KEY, 'x', 'y', '--', 'npx'] }), null, 'at most one root before --');
    assert.strictEqual(clientNameParts({ command: 'node', args: ['/r/mcp-bridge.js', '--client-name', KEY, '--'] }), null, 'a command after --');
    const fetch = fetchStep('atlassian', entry, 'atlassian');
    assert.strictEqual(fetch?.what, pin, 'the inner npx launch is what is fetched');
});

test('isCurrentSignIn: the bridge form of the key is current for atlassian; every inline-name form is older', () =>
{
    assert.strictEqual(isCurrentSignIn(bridged()), true);
    assert.strictEqual(isCurrentSignIn(bridged('/r/sign-in', '/g')), true);
    assert.strictEqual(isCurrentSignIn(bridged('/r/oauth')), false, 'the folder is still <root>/sign-in');
    assert.strictEqual(isCurrentSignIn(bridged('/r/sign-in', null, 'OTHER_NAME')), false, 'another key name is no current form');
    for (const metadata of [SIGN_IN_CLIENT.nameless, SIGN_IN_CLIENT.named, metadataOf('MCP CLI Proxy'), metadataOf('Ada Test'), null])
        assert.strictEqual(isCurrentSignIn(inline(ATLASSIAN, metadata)), false, String(metadata));
});

test('isCurrentSignIn: GitLab is current as Claude Code only, every other server as the nameless metadata only', () =>
{
    assert.strictEqual(isCurrentSignIn(inline(GITLAB, SIGN_IN_CLIENT.named)), true);
    assert.strictEqual(isCurrentSignIn(inline(GITLAB, SIGN_IN_CLIENT.nameless)), false);
    assert.strictEqual(isCurrentSignIn(inline(SENTRY, SIGN_IN_CLIENT.nameless)), true);
    assert.strictEqual(isCurrentSignIn(inline(SENTRY, metadataOf('Ada Test'))), false, 'sentry stays nameless');
});

test('currentSignInOf moves every older atlassian form to the bridge form and drops the inline metadata, name included', () =>
{
    for (const metadata of [SIGN_IN_CLIENT.nameless, metadataOf('MCP CLI Proxy'), metadataOf('Ada Test'), null])
    {
        const moved = currentSignInOf(inline(ATLASSIAN, metadata, '/r'), { platform: 'darwin', globalRoot: '/g' });
        assert.deepStrictEqual(moved?.args, ['/r/mcp-bridge.js', '--client-name', KEY, '/g', '--', 'npx', '-y', pin, ATLASSIAN], String(metadata));
        assert.strictEqual(moved?.command, 'node');
        assert.strictEqual(moved?.env?.['MCP_REMOTE_CONFIG_DIR'], '/r/sign-in');
        assert.ok(!JSON.stringify(moved).includes('Ada Test'), 'the name a registration held is gone');
    }
    const fromWindows: ServerEntry = { type: 'stdio', command: 'cmd', args: ['/c', 'npx', '-y', pin, ATLASSIAN, SIGN_IN_CLIENT.flag, SIGN_IN_CLIENT.nameless], env: { MCP_REMOTE_CONFIG_DIR: 'C:\\r' } };
    const windows = currentSignInOf(fromWindows, { platform: 'win32' });
    assert.deepStrictEqual(windows?.args, ['C:\\r\\mcp-bridge.js', '--client-name', KEY, '--', 'npx', '-y', pin, ATLASSIAN]);
    assert.strictEqual(windows?.command, 'node');
});

test('currentSignInOf keeps a bridged entry, its own global root and its URL move; sentry and gitlab keep the inline form', () =>
{
    const kept = currentSignInOf(bridged('/r/sign-in', '/g'), { platform: 'darwin' });
    assert.deepStrictEqual(kept?.args, bridged('/r/sign-in', '/g').args);
    const moved = currentSignInOf(bridged(), { url: 'https://mcp.atlassian.com/v3/mcp', platform: 'darwin' });
    assert.strictEqual(moved?.args?.at(-1), 'https://mcp.atlassian.com/v3/mcp');
    const sentry = currentSignInOf(inline(SENTRY, metadataOf('Ada Test'), '/r'), { platform: 'darwin' });
    assert.deepStrictEqual(sentry?.args?.slice(-2), [SIGN_IN_CLIENT.flag, SIGN_IN_CLIENT.nameless]);
    assert.strictEqual(sentry?.command, 'npx');
    assert.deepStrictEqual(currentSignInOf(inline(GITLAB, null, '/r'), { platform: 'darwin' })?.args?.slice(-2), [SIGN_IN_CLIENT.flag, SIGN_IN_CLIENT.named]);
});

test('the label says an atlassian client registers under the name in .mcps-secrets, and no other label changed', () =>
{
    assert.match(signInLabelOf(ATLASSIAN), new RegExp(`${KEY}.*\\.mcps-secrets|\\.mcps-secrets.*${KEY}`));
    assert.strictEqual(signInLabelOf(GITLAB), "as 'Claude Code' (the server needs a name)");
    assert.strictEqual(signInLabelOf(SENTRY), 'with no app name');
});

test('cleanedName drops what cmd acts on and control characters, collapses spaces, keeps an apostrophe, a dash and a backslash', () =>
{
    assert.strictEqual(cleanedName('A & B | C <D> ^E 50% "Q"\u0007'), 'A B C D E 50 Q');
    assert.strictEqual(cleanedName("Ada O'Test-Smith"), "Ada O'Test-Smith");
    assert.strictEqual(cleanedName('Ada\\Test'), 'Ada\\Test');
    assert.strictEqual(cleanedName('&|<>'), '');
    assert.strictEqual(cleanedName('Ada! Test!'), 'Ada Test', 'cmd with delayed expansion acts on !');
    assert.strictEqual(cleanedName('!!!'), '');
});
