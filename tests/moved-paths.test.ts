// moved-paths: a value that lists paths or is written from the home, read and re-pointed by one parser.
import test from 'node:test';
import assert from 'node:assert';
import { mentionsIn, relocateEntry } from '../scripts/fix/moved-paths.ts';

const RELS = ['.alfred-tools'];
const posix = { platform: 'linux', project: '/home/u/code/new', home: '/home/u' };
const windows = { platform: 'win32', project: 'C:\\w\\new', home: 'C:\\Users\\u' };
const env = (value: string, move: { from: string; to: string }, machine: typeof posix) => relocateEntry({ command: 'x', env: { VALUE: value } }, move, machine).env?.['VALUE'];

const OLD = '/home/u/code/old';
const ROOT = `${OLD}/.alfred-tools`;
const NEW = '/home/u/code/new/.alfred-tools';
const SAMPLES: [string, string][] = [
    [`${ROOT}/x`, `${NEW}/x`],
    [`/usr/bin:${ROOT}/bin`, `/usr/bin:${NEW}/bin`],
    [`${ROOT}/a:/other/b:${ROOT}/c`, `${NEW}/a:/other/b:${NEW}/c`],
    [`~/code/old/.alfred-tools/x`, `${NEW}/x`],
    [`\${HOME}/code/old/.alfred-tools/x`, `${NEW}/x`],
    [`~/bin:~/code/old/.alfred-tools/x`, `~/bin:${NEW}/x`],
    [`${ROOT}/../.alfred-tools/x`, `${NEW}/x`],
    [`${ROOT}/x:`, `${NEW}/x:`],
    [`${ROOT}/x::/usr/bin`, `${NEW}/x::/usr/bin`],
    [`/usr/bin:$PATH:${ROOT}/x`, `/usr/bin:$PATH:${NEW}/x`],
];

test('each path of a value that names the old folder is re-pointed, and the rest keeps its text', () =>
{
    for (const [value, expected] of SAMPLES)
    {
        assert.deepStrictEqual([...new Set(mentionsIn(value, RELS, posix).map((mention) => mention.from))], [OLD], value);
        assert.strictEqual(env(value, { from: OLD, to: posix.project }, posix), expected, value);
        assert.deepStrictEqual(mentionsIn(expected, RELS, posix).filter((mention) => mention.from === OLD), [], value);
    }
});

test('a folder with a colon in its name stays whole, and a URL is not split', () =>
{
    const value = '/w/a:b/old/.alfred-tools/x';
    assert.deepStrictEqual(mentionsIn(value, RELS, posix).map((mention) => mention.from), ['/w/a:b/old']);
    assert.strictEqual(env(value, { from: '/w/a:b/old', to: posix.project }, posix), `${NEW}/x`);
    const url = `https://host${ROOT}/x`;
    assert.deepStrictEqual(mentionsIn(url, RELS, posix), []);
    assert.strictEqual(env(url, { from: OLD, to: posix.project }, posix), url);
});

test('on Windows a list is split at `;`, and a drive\'s colon is none', () =>
{
    const value = 'C:\\bin;C:\\w\\old\\.alfred-tools\\bin;D:/other';
    assert.deepStrictEqual(mentionsIn(value, RELS, windows).map((mention) => mention.from), ['C:\\w\\old']);
    assert.strictEqual(env(value, { from: 'C:\\w\\old', to: 'C:\\w\\new' }, windows), 'C:\\bin;C:\\w\\new\\.alfred-tools\\bin;D:/other');
    assert.strictEqual(env('~\\old\\.alfred-tools\\x', { from: 'C:\\Users\\u\\old', to: 'C:\\w\\new' }, windows), 'C:\\w\\new\\.alfred-tools\\x');
});

test('a move into a folder below the old one is made once: a second pass changes nothing', () =>
{
    const move = { from: '/w/project', to: '/w/project/app' };
    const machine = { ...posix, project: move.to };
    const value = '/w/project/.alfred-tools/x:/w/project/app/.alfred-tools/y';
    const next = '/w/project/app/.alfred-tools/x:/w/project/app/.alfred-tools/y';
    assert.strictEqual(env(value, move, machine), next);
    assert.strictEqual(env(next, move, machine), next);
    assert.deepStrictEqual(mentionsIn(next, RELS, machine).map((mention) => mention.from), [move.to, move.to]);
});

test('this project\'s own path stays whole where its folder\'s name ends in a colon', () =>
{
    const project = '/w/a:/proj';
    const machine = { ...posix, project };
    const value = `/usr/bin:${project}/.alfred-tools/bin`;
    assert.deepStrictEqual(mentionsIn(value, RELS, machine).map((mention) => mention.from), [project]);
    assert.strictEqual(env(value, { from: '/w/old', to: project }, machine), value);
});
