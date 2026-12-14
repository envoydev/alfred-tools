// Update's Cursor offer does not move a working atlassian entry onto a bridge that cannot start: with no usable name in
// .mcps-secrets the offer leaves atlassian out and the check says why, before anything is applied. The names are synthetic.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { world, readCursor, serverOf } from './helpers.ts';
import { run } from './update-helpers.ts';
import { ATLASSIAN_V2, KEY, bridged, fill, globalRoot, install, rest, seedAtlassian, userCursor, userEntry } from './atlassian-name-helpers.ts';

const cursorOffersOf = async (w: ReturnType<typeof world>) => JSON.parse((await run(w, ['--questions', '--no-refresh'])).text).cursorOffers as { id: string; question: string }[];

test('the Cursor offer leaves a Claude Code-only atlassian out while the name has no value, and the check says what to write', async () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, { type: 'http', url: ATLASSIAN_V2 }, '', ['claude']);
        install(w, { clients: ['claude'], picks: { sentry: { route: 'remote', scope: 'user', token: false } } });
        fs.mkdirSync(path.join(w.home, '.cursor'), { recursive: true });
        const [offer] = await cursorOffersOf(w);
        assert.match(offer?.question ?? '', /the 1 server in /, 'atlassian is not in the offer: sentry alone is');
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, new RegExp(`atlassian \\(user\\): stays Claude Code only until you write your name as ${KEY}=<your name> in .*\\.mcps-secrets`), check.text);
        const applied = await run(w, ['--apply', 'none', '--input', `${offer?.id ?? ''}=set`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        assert.deepStrictEqual(userEntry(w, 'atlassian'), { type: 'http', url: ATLASSIAN_V2 }, 'the working entry is as it was');
        assert.ok(!Object.hasOwn(readCursor(userCursor(w)).mcpServers, 'atlassian'), 'and Cursor has no copy that cannot start');
        assert.ok(Object.hasOwn(readCursor(userCursor(w)).mcpServers, 'sentry'));
    }
    finally { w.clean(); }
});

test('the Cursor offer holds an atlassian only, and no offer, while the name has no value; with the name it is offered and moves onto the bridge', async () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, { type: 'http', url: ATLASSIAN_V2 }, '', ['claude']);
        fs.mkdirSync(path.join(w.home, '.cursor'), { recursive: true });
        assert.deepStrictEqual(await cursorOffersOf(w), []);
        assert.match((await run(w, ['--check', '--no-refresh'])).text, /Notes/);
        fill(w);
        const [offer] = await cursorOffersOf(w);
        assert.match(offer?.question ?? '', /the 1 server in /);
        const applied = await run(w, ['--apply', 'none', '--input', `cursor-offer:${globalRoot(w)}=set`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), rest(bridged(ATLASSIAN_V2, globalRoot(w))));
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), rest(bridged(ATLASSIAN_V2, globalRoot(w))));

    }
    finally { w.clean(); }
});
