// The apply's steps (update --steps): the ids picked as explicit, plainly described --apply calls - never `all` - with
// each offer that removes something in a call of its own, after the rest. Auto mode's classifier judges each call by
// what it names, and a block on one removal leaves the other updates to run.
import test from 'node:test';
import assert from 'node:assert';
import { applySteps, restartApps } from '../scripts/update/steps.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { world } from './helpers.ts';
import { run } from './update-helpers.ts';
import type { Offer, UpdateCheck } from '../scripts/update/types.ts';

const catalog = load();
const checkOf = (offers: object[], unchecked: object[] = []): UpdateCheck =>
    ({ offers: offers as Offer[], unchecked: unchecked as UpdateCheck['unchecked'], skipped: [], held: [], errors: [], notes: [], waiting: 0, outside: [], cursorOffers: [] });
const pin = { kind: 'mcp', id: 'mcp:memory~local', group: 'mcp', label: 'memory (local)', from: '1.0.0', to: '1.1.0' };
const helperOffer = { kind: 'bridge', id: 'bridge:/r/mcp-bridge.js', group: 'helper', label: 'mcp-bridge.js in /r', from: '4', to: '5' };
const launcher = { kind: 'upgrade', id: 'upgrade:key-to-launcher:github~local', group: 'upgrade', fix: 'key-to-launcher', fixKind: 'registration', name: 'github', scope: 'local', label: 'github (local)', found: 'x' };
const retiredPlugin = { kind: 'upgrade', id: 'upgrade:retired-plugin:old-lsp@market~user', group: 'upgrade', fix: 'retired-plugin', fixKind: 'machine', name: 'old-lsp@market', scope: 'user', label: 'old-lsp@market (user)', found: 'x' };
const retiredServer = { kind: 'upgrade', id: 'upgrade:retired-server:gone~local', group: 'upgrade', fix: 'retired-server', fixKind: 'registration', name: 'gone', scope: 'local', label: 'gone (local)', found: 'x' };
const alfredKept = { ...retiredPlugin, id: 'upgrade:retired-plugin:kept-lsp@market~user', name: 'kept-lsp@market', label: 'kept-lsp@market (user)', alfred: true };

test('all becomes the explicit ids, the removals each a step of their own after the rest, each step saying what it does', () =>
{
    const out = checkOf([pin, retiredPlugin, helperOffer, launcher, retiredServer, alfredKept]);
    const { steps, notes } = applySteps(out, ['all'], catalog);
    assert.deepStrictEqual(steps.map((step) => step.ids), [
        [launcher.id, pin.id, helperOffer.id].join(','),
        retiredServer.id,
        retiredPlugin.id,
    ]);
    assert.ok(steps.every((step) => !step.ids.split(',').includes('all')), 'no step runs all');
    assert.match(steps[0]!.says, /^Apply the 3 updates picked: github \(local\): key-to-launcher, memory \(local\): 1\.0\.0 -> 1\.1\.0, mcp-bridge\.js in \/r: 4 -> 5$/);
    assert.strictEqual(steps[1]!.says, 'Remove the retired server gone (local), as picked');
    assert.strictEqual(steps[2]!.says, 'Uninstall the retired plugin old-lsp@market (user), as picked');
    assert.deepStrictEqual(notes, ['kept-lsp@market kept - alfred-code installs it; fix lists it']);
});

test('ids picked by hand keep their order rule; an id not offered stays in the first step, where the apply names it', () =>
{
    const out = checkOf([pin, retiredPlugin, launcher]);
    const { steps } = applySteps(out, [retiredPlugin.id, pin.id, 'mcp:nothing~local', launcher.id], catalog);
    assert.deepStrictEqual(steps.map((step) => step.ids), [[launcher.id, pin.id, 'mcp:nothing~local'].join(','), retiredPlugin.id]);
});

const cursorOffer = { id: 'cursor-offer:/r', family: 'project', root: '/r', list: '/r/mcps.json', servers: [{ name: 'memory', scope: 'project' }, { name: 'serena', scope: 'local' }], taken: [], needs: null, signIns: [] };

test('a Cursor answer rides the first step, which says it, and is never on a removal\'s call', () =>
{
    const out = { ...checkOf([pin, retiredServer]), cursorOffers: [cursorOffer] } as UpdateCheck;
    const alone = applySteps(out, [retiredServer.id], catalog, { 'cursor-offer:/r': 'set' }).steps;
    assert.deepStrictEqual(alone.map((step) => step.ids), ['none', retiredServer.id]);
    assert.strictEqual(alone[0]!.says, 'Set up Cursor too for the 2 servers in /r, as answered');
    const both = applySteps(out, ['all'], catalog, { 'cursor-offer:/r': 'declined' }).steps;
    assert.strictEqual(both[0]!.says, 'Apply the 1 update picked: memory (local): 1.0.0 -> 1.1.0; and keep Cursor off for /r (Not now), as answered');
    assert.strictEqual(both[1]!.ids, retiredServer.id);
});

test('the first step names every offer it applies, however many', () =>
{
    const many = Array.from({ length: 6 }, (_, i) => ({ ...pin, id: `mcp:s${i}~local`, label: `s${i} (local)` }));
    const [first] = applySteps(checkOf(many), ['all'], catalog).steps;
    assert.strictEqual(first!.says, `Apply the 6 updates picked: ${many.map((offer) => `${offer.label}: 1.0.0 -> 1.1.0`).join(', ')}`);
});

test('none is one step that applies no offer; a pick of removals only has no first step', () =>
{
    assert.deepStrictEqual(applySteps(checkOf([pin]), ['none'], catalog).steps, [{ ids: 'none', says: 'Record the answers given - no update is applied' }]);
    assert.deepStrictEqual(applySteps(checkOf([retiredServer]), [retiredServer.id], catalog).steps.map((step) => step.ids), [retiredServer.id]);
});

test('update --steps prints the steps as JSON and never refreshes a marketplace', async () =>
{
    const w = world();
    try
    {
        const printed = await run(w, ['--steps', 'none']);
        assert.strictEqual(printed.code, 0, printed.text);
        assert.deepStrictEqual(JSON.parse(printed.text).steps.map((step: { ids: string }) => step.ids), ['none']);
        assert.ok(!w.calls().some((call) => call.join(' ').startsWith('plugin marketplace update')), 'no refresh');
    }
    finally { w.clean(); }
});

test('an update run restarts Cursor alone only for the pin of a server set up for Cursor only', () =>
{
    const cursorPin = (name: string, clients: string[]) => ({ kind: 'cursor-pin', id: `cursor-pin:${name}~project`, server: { name, clients } });
    const offers = [cursorPin('only', ['cursor']), cursorPin('both', ['claude', 'cursor']), pin] as unknown as Offer[];
    assert.deepStrictEqual(restartApps(['cursor-pin:only~project'], offers, false), ['cursor']);
    assert.deepStrictEqual(restartApps(['cursor-pin:both~project'], offers, false), ['claude']);
    assert.deepStrictEqual(restartApps(['cursor-pin:only~project', pin.id], offers, false), ['cursor', 'claude']);
    assert.deepStrictEqual(restartApps(['cursor-pin:only~project'], offers, true), ['cursor', 'claude']);
    assert.deepStrictEqual(restartApps([], offers, false), []);
});
