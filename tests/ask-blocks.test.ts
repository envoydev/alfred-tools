import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { parseAskBlocks, problemsOf, staticAsk } from './ask-blocks.ts';
import { present } from './helpers.ts';
import { logicalRoot } from '../scripts/entries/locations.ts';
import { STATIC, cursorNameQuestion } from '../scripts/plan/asks-other.ts';

const block = (body: string, id: string | null = 'menu') => present(parseAskBlocks(`\`\`\`ask${id ? ` ${id}` : ''}\n${body}\n\`\`\``)[0], 'the ask block');
const GOOD = "What do you want to change?\n- 'Change tools (Recommended)' - a\n- 'Remove tools' - b\n- 'Done' - d";

test('a sound block parses and has no problems; a block may omit an option the walk omits, never reorder one', () =>
{
    const b = block(GOOD);
    assert.strictEqual(b.options.length, 3, 'the menu has no claude-hud item since 0.5.0');
    assert.strictEqual(b.question, 'What do you want to change?');
    assert.deepStrictEqual(problemsOf(b), []);
    assert.deepStrictEqual(problemsOf(block("What do you want to change?\n- 'Change tools (Recommended)' - a\n- 'Done' - d")), [], 'Remove tools left out when nothing is installed');
    assert.match(problemsOf(block("What do you want to change?\n- 'Change tools (Recommended)' - a\n- 'claude-hud settings' - c\n- 'Done' - d")).join(), /do not match asks\.STATIC\.menu/, 'the configure menu has no claude-hud item');
    assert.match(problemsOf(block("What do you want to change?\n- 'Change tools (Recommended)' - a\n- 'Done' - d\n- 'Remove tools' - b")).join(), /do not match asks\.STATIC\.menu/);
});

test('every way a block can break the limits is named', () =>
{
    const bad = (body: string, id?: string | null) => problemsOf(block(body, id)).join(' | ');
    assert.match(bad("Q?\n- 'Only (Recommended)' - a"), /1 options \(2 to 4 allowed\)/);
    assert.match(bad("Q?\n- 'A (Recommended)' - a\n- 'B' - b\n- 'C' - c\n- 'D' - d\n- 'E' - e", null), /5 options/);
    assert.match(bad("Q?\n- 'A' - a\n- 'B' - b", null), /0 options marked \(Recommended\)/);
    assert.match(bad("Q?\n- 'A (Recommended)' - a\n- 'B (Recommended)' - b", null), /2 options marked \(Recommended\)/);
    assert.match(bad("Q?\n- 'A' - a\n- 'B (Recommended)' - b", null), /must be listed first/);
    assert.match(bad("- 'A (Recommended)' - a\n- 'B' - b", null), /no question/);
    assert.match(bad("Q?\n- A (Recommended) - a\n- 'B' - b", null), /not written as/);
    assert.match(bad(GOOD, 'no-such-ask'), /not a key of asks\.STATIC/);
    assert.match(bad(GOOD, null), /no id after/);
    assert.match(problemsOf(present(parseAskBlocks('```ask menu\nQ?\n- \'A (Recommended)\' - a')[0], 'the ask block')).join(), /never closed/);
});

test('a command file with CRLF line endings - a Windows checkout under Git\'s default autocrlf - parses as with LF', () => {
    const lf = fs.readFileSync(path.join(import.meta.dirname, '..', 'commands', 'configure.md'), 'utf8').replace(/\r\n/g, '\n');
    const crlf = lf.replace(/\n/g, '\r\n');
    assert.deepStrictEqual(parseAskBlocks(crlf), parseAskBlocks(lf));
    assert.deepStrictEqual(parseAskBlocks(crlf).flatMap(problemsOf), []);
});

test('the commands hold every ask block to the limits', () =>
{
    const root = path.join(import.meta.dirname, '..');
    let seen = 0;
    const walk = (d: string) => fs.existsSync(d) && fs.readdirSync(d, { withFileTypes: true }).forEach((e) =>
    {
        const p = path.join(d, e.name);
        if (e.isDirectory()) return walk(p);
        if (!p.endsWith('.md')) return;
        for (const b of parseAskBlocks(fs.readFileSync(p, 'utf8')))
        {
            seen++;
            assert.deepStrictEqual(problemsOf(b), [], p);
        }
    });
    walk(path.join(root, 'commands'));
    walk(path.join(root, 'skills'));
    assert.ok(seen >= 9, `${seen} ask blocks found; install.md has three, configure.md five, update.md one`);
});

test('the walks write what the step sets (`next.set`, the one location left) and make no call for an empty one', () => {
    const root = path.join(import.meta.dirname, '..');
    for (const file of ['install.md', 'configure.md'])
    {
        const text = fs.readFileSync(path.join(root, 'commands', file), 'utf8').replace(/\s+/g, ' ');
        assert.ok(text.includes('`next.set`'), `${file} names next.set`);
        assert.match(text, /When `next\.call` is empty, make no call/, `${file} skips an empty call`);
    }
});

test('install has no step for servers already set up', () => {
    const text = fs.readFileSync(path.join(import.meta.dirname, '..', 'commands', 'install.md'), 'utf8');
    assert.deepStrictEqual(text.split('\n').filter((l) => /^## /.test(l) && /already set up/.test(l)), []);
    assert.ok(!text.includes('existing.calls'));
});

test('the asks files and walk.ts import nothing of plan.ts, context.ts, pick.ts, change.ts, render.ts or command.ts: the shared readers (currentOf, logicalRoot) live in scripts/entries/, so there is no import cycle', () => {
    const plan = path.join(import.meta.dirname, '..', 'scripts', 'plan');
    const asks = fs.readdirSync(plan).filter((x) => /^(asks-.*|walk)\.ts$/.test(x));
    assert.ok(asks.length >= 8, `the asks split: ${asks.join(', ')}`);
    for (const f of asks)
        assert.doesNotMatch(fs.readFileSync(path.join(plan, f), 'utf8'), /^\s*(?:import|export)\b[^;]*?\bfrom\s+'(?:\.\/|\.\.\/plan\/)(plan|context|pick|change|render|command)\.ts'/m, f);
    assert.deepStrictEqual(logicalRoot('/work/shop/.alfred-tools/serena', { platform: 'darwin', project: '/work/shop', home: '/Users/me' }), { kind: 'project', rel: '.alfred-tools/serena' });
    assert.deepStrictEqual(logicalRoot('/Users/me/.alfred-tools/serena', { platform: 'darwin', project: '/work/shop', home: '/Users/me' }), { kind: 'home', rel: '.alfred-tools/serena' });
});

test('staticAsk fills a STATIC function\'s own placeholders', () => {
    assert.deepStrictEqual(STATIC['cursor-name-taken'].placeholders, ['<file>', '<name>']);
    const q = present(staticAsk('cursor-name-taken'), 'cursor-name-taken');
    assert.match(q.question, /^Cursor's <file> already has a server named <name> that alfred-tools did not write/);
    assert.deepStrictEqual(q.options.map((o) => o.label), ["Replace it with the plugin's (Recommended)", "Keep Cursor's own"]);
    // a function with no placeholders of its own still gets '<n>', '<m>', '<k>'
    assert.match(present(staticAsk('prereqMissing'), 'prereqMissing').question, /^<n> needs <m>, which is missing/);
    // install and configure both carry the block, and it is sound
    for (const cmd of ['install.md', 'configure.md'])
    {
        const blocks = parseAskBlocks(fs.readFileSync(path.join(import.meta.dirname, '..', 'commands', cmd), 'utf8')).filter((b) => b.id === 'cursor-name-taken');
        assert.strictEqual(blocks.length, 1, cmd);
        assert.deepStrictEqual(problemsOf(present(blocks[0], `${cmd}'s block`)), [], cmd);
    }
});

test('configure carries the apps question of a removal', () => {
    const blocks = parseAskBlocks(fs.readFileSync(path.join(import.meta.dirname, '..', 'commands', 'configure.md'), 'utf8')).filter((b) => b.id === 'removeApps');
    assert.strictEqual(blocks.length, 1);
    assert.deepStrictEqual(problemsOf(present(blocks[0], 'the block')), []);
    assert.deepStrictEqual(present(blocks[0], 'the block').options.map((o) => o.label), STATIC.removeApps.options.map((o) => o.label));
});

test('STATIC.prereqInstalled asks whether a prerequisite installed by hand is there now', () => {
    assert.deepStrictEqual(STATIC.prereqInstalled('playwright-chrome', 'Google Chrome'), {
        id: 'prereq-installed-playwright-chrome', header: 'Installed?', multiSelect: false, question: 'Is Google Chrome installed for playwright-chrome now?',
        options: [
            { label: 'Check again (Recommended)', description: 'run the prerequisite check again' },
            { label: 'Skip this tool', description: 'leave it out of the plan' } ] });
    assert.match(present(staticAsk('prereqInstalled'), 'prereqInstalled').question, /^Is <m> installed for <n> now\?$/);
});

test('the two ask texts are true for every choice of apps', () => {
    assert.strictEqual(STATIC.signInNow.options[1]?.description, 'its first start opens the browser; Claude Code gives that start 30 seconds, and /mcp reconnects it after');
    const { question } = cursorNameQuestion({ file: '/p/.cursor/mcp.json', name: 'serena', sameRow: true });
    assert.deepStrictEqual(question.options.map((option) => option.description), ['Cursor gets the plugin\'s entry; the old one is dropped, not saved', 'Cursor\'s entry stays as it is, and the plugin\'s serena is not set up for Cursor']);
});
