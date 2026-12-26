// serena-config.ts - base_modes: [] in <SERENA_HOME>/serena_config.yml (spec D7, F9). The file holds Serena's
// auth_secret: the edit reads only the key it changes, touches no other byte and never prints the file.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as serenaConfig from '../scripts/apply/serena-config.ts';
import { projectsOf } from '../scripts/apply/serena-projects.ts';
import { inTreeLines, moveFolder, serenaFolderMove } from '../scripts/apply/serena-folder-move.ts';
import { plan } from '../scripts/plan/plan.ts';
import { gitInit } from './fix-helpers.ts';
import type { McpAddStep } from '../scripts/plan/types.ts';
import { MAC, inventoryFor, planOptions } from './plan-helpers.ts';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-serena-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let homeCount = 0;
const fileWith = (text: string) => { const d = path.join(tmp, `h${++homeCount}`); fs.mkdirSync(d); const f = path.join(d, 'serena_config.yml'); fs.writeFileSync(f, text); return f; };
const SECRET = 'auth_secret: s3cr3t-fixture';

test('the base-modes edit changes only base_modes and the secret line is byte-identical', () => {
    const text = `web_dashboard: false\nbase_modes:\n- interactive\n- editing\n${SECRET}\n`;
    const f = fileWith(text);
    assert.strictEqual(serenaConfig.baseModesState(f), 'set');
    const r = serenaConfig.emptyBaseModes(f);
    assert.strictEqual(r.changed, true);
    const after = fs.readFileSync(f, 'utf8');
    assert.strictEqual(after, `web_dashboard: false\nbase_modes: []\n${SECRET}\n`);
    assert.strictEqual((after.match(/base_modes: \[\]/g) || []).length, 1);
    assert.strictEqual(serenaConfig.baseModesState(f), 'empty');
    assert.deepStrictEqual(serenaConfig.emptyBaseModes(f).changed, false, 'a second run changes nothing');
    assert.ok(!r.detail.includes('s3cr3t'), 'the detail never quotes the file');
    // the inline form, indented items, CRLF and a mode of 600 kept
    const g = fileWith(`a: 1\r\nbase_modes: [interactive, editing]\r\n${SECRET}\r\n`);
    if (process.platform !== 'win32') fs.chmodSync(g, 0o600);
    serenaConfig.emptyBaseModes(g);
    assert.strictEqual(fs.readFileSync(g, 'utf8'), `a: 1\r\nbase_modes: []\r\n${SECRET}\r\n`);
    if (process.platform !== 'win32') assert.strictEqual(fs.statSync(g).mode & 0o777, 0o600);
    const h = fileWith(`base_modes:\n  - interactive\n  - editing\n\n${SECRET}\n`);
    serenaConfig.emptyBaseModes(h);
    assert.strictEqual(fs.readFileSync(h, 'utf8'), `base_modes: []\n\n${SECRET}\n`);
    // no key: appended once; no file: nothing written
    const k = fileWith(`${SECRET}\n`);
    assert.strictEqual(serenaConfig.baseModesState(k), 'absent');
    serenaConfig.emptyBaseModes(k);
    assert.strictEqual(fs.readFileSync(k, 'utf8'), `${SECRET}\nbase_modes: []\n`);
    const none = path.join(tmp, 'none', 'serena_config.yml');
    assert.strictEqual(serenaConfig.baseModesState(none), 'absent');
    assert.deepStrictEqual(serenaConfig.emptyBaseModes(none).changed, false);
    assert.ok(!fs.existsSync(none));
});

test('the base-modes edit prints nothing', () => {
    const f = fileWith(`base_modes:\n- interactive\n${SECRET}\n`);
    const out: string[] = [];
    const keep = { log: console.log, err: console.error, write: process.stdout.write, ew: process.stderr.write };
    console.log = (...a) => out.push(a.join(' '));
    console.error = (...a) => out.push(a.join(' '));
    process.stdout.write = (s) => { out.push(String(s)); return true; };
    process.stderr.write = (s) => { out.push(String(s)); return true; };
    try { serenaConfig.baseModesState(f); serenaConfig.emptyBaseModes(f); }
    finally { console.log = keep.log; console.error = keep.err; process.stdout.write = keep.write; process.stderr.write = keep.ew; }
    assert.strictEqual(out.join(''), '');
});

test('an alfred-code 2.x home is not edited', () => {
    const home = path.join(tmp, 'proj', '.alfred', 'serena', 'home');
    assert.deepStrictEqual(serenaConfig.editableHome(home, { platform: 'darwin' }).ok, false);
    assert.match(serenaConfig.editableHome(home, { platform: 'darwin' }).reason ?? '', /alfred-code's - base_modes is left/);
    assert.deepStrictEqual(serenaConfig.editableHome('C:\\work\\shop\\.alfred\\serena\\home', { platform: 'win32', home: 'C:\\Users\\me' }).ok, false);
    assert.deepStrictEqual(serenaConfig.editableHome(path.join(tmp, 'proj', '.alfred-tools', 'serena'), { platform: 'darwin' }), { ok: true, shared: false });
});

test('a Windows <profile>\\.serena home is edited and the plan carries the shared-file line', () => {
    assert.deepStrictEqual(serenaConfig.editableHome('C:\\Users\\me\\.serena', { platform: 'win32', home: 'C:\\Users\\me' }), { ok: true, shared: true });
    assert.deepStrictEqual(serenaConfig.editableHome('C:\\serena-home', { platform: 'win32', home: 'C:\\Users\\Jo Smith' }), { ok: true, shared: true });
    const entry = { command: 'uvx', args: [], env: { SERENA_HOME: 'C:\\Users\\me\\.serena' } };
    assert.strictEqual(serenaConfig.planNote(entry, { platform: 'win32', home: 'C:\\Users\\me' }), 'serena\'s settings at C:\\Users\\me\\.serena\\serena_config.yml are shared with any other Serena on this machine; base_modes: [] and project_serena_folder_location (each project\'s .serena folder under C:\\Users\\me\\.serena/projects) apply to all of them');
});

test('install\'s plan carries the base_modes line for each serena home kind', () => {
    const p = plan(inventoryFor(MAC, { pluginServers: [] }), { picks: { serena: { scope: 'project' } } }, planOptions('/h'));
    assert.deepStrictEqual(p.errors, []);
    const step = p.steps.find((s): s is McpAddStep => s.op === 'mcp-add');
    assert.ok(step);
    const home = step.entry.env?.['SERENA_HOME'];
    assert.ok(p.notes.includes(`serena's settings at ${home}/serena_config.yml: base_modes: [] after its first start, so its manual names only the tools it has; project_serena_folder_location puts each project's .serena folder under ${home}/projects`), p.notes.join('\n'));
    // an alfred-code 2.x home
    const alfred = { command: 'uvx', args: [], env: { SERENA_HOME: '/work/shop/.alfred/serena/home' } };
    assert.strictEqual(serenaConfig.planNote(alfred, { platform: 'darwin' }), 'serena\'s settings at /work/shop/.alfred/serena/home/serena_config.yml are alfred-code\'s - base_modes is left; its manual still names edit tools serena does not have');
    assert.strictEqual(serenaConfig.planNote({ command: 'uvx', args: [] }, { platform: 'darwin' }), null);
});

test('folderValue uses / and single quotes', () => {
    assert.deepStrictEqual(serenaConfig.folderValue('C:\\a\\.alfred\\serena'), { value: "'C:/a/.alfred/serena/projects/$projectFolderName'" });
    assert.deepStrictEqual(serenaConfig.folderValue("/home/o'neil/serena"), { value: "'/home/o''neil/serena/projects/$projectFolderName'" });
    const refused = serenaConfig.folderValue('/home/$me/serena');
    assert.ok('error' in refused && refused.error.includes('$'), JSON.stringify(refused));
});

test('writeMinimalConfig writes the three keys once', () => {
    const file = path.join(tmp, 'minimal', 'new-home', 'serena_config.yml');
    const first = serenaConfig.writeMinimalConfig(file, '/h/serena');
    assert.strictEqual(first.wrote, true);
    const text = `projects: []\nbase_modes: []\n${serenaConfig.FOLDER_KEY}: '/h/serena/projects/$projectFolderName'\n`;
    assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
    const second = serenaConfig.writeMinimalConfig(file, '/h/other');
    assert.strictEqual(second.wrote, false);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), text, 'a present file is left byte for byte');
    const refused = serenaConfig.writeMinimalConfig(path.join(tmp, 'minimal', 'dollar', 'serena_config.yml'), '/h/$x');
    assert.strictEqual(refused.wrote, false);
    assert.ok(!fs.existsSync(path.join(tmp, 'minimal', 'dollar', 'serena_config.yml')));
});

test('setProjectFolder changes only its line', () => {
    const value = "'/h/serena/projects/$projectFolderName'";
    const before = `# serena settings\r\nweb_dashboard: false\r\n${serenaConfig.FOLDER_KEY}: "$projectDir/.serena"\r\n# keep me\r\n${SECRET}\r\n`;
    const f = fileWith(before);
    if (process.platform !== 'win32') fs.chmodSync(f, 0o600);
    const r = serenaConfig.setProjectFolder(f, '/h/serena');
    assert.strictEqual(r.changed, true);
    assert.strictEqual(fs.readFileSync(f, 'utf8'), before.replace('"$projectDir/.serena"', value));
    if (process.platform !== 'win32') assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
    assert.ok(!r.detail.includes('s3cr3t'), 'the detail never quotes the file');
    assert.strictEqual(serenaConfig.setProjectFolder(f, '/h/serena').changed, false, 'a second run changes nothing');
    // no key: appended, with the file's line ending
    const g = fileWith(`a: 1\r\n${SECRET}`);
    assert.strictEqual(serenaConfig.setProjectFolder(g, '/h/serena').changed, true);
    assert.strictEqual(fs.readFileSync(g, 'utf8'), `a: 1\r\n${SECRET}\r\n${serenaConfig.FOLDER_KEY}: ${value}\r\n`);
    // a repeated key: the first is replaced, the second stays
    const h = fileWith(`${serenaConfig.FOLDER_KEY}: one\n${serenaConfig.FOLDER_KEY}: two\n`);
    serenaConfig.setProjectFolder(h, '/h/serena');
    assert.strictEqual(fs.readFileSync(h, 'utf8'), `${serenaConfig.FOLDER_KEY}: ${value}\n${serenaConfig.FOLDER_KEY}: two\n`);
    // no file: nothing is created; a home with $: nothing changes
    const none = path.join(tmp, 'none2', 'serena_config.yml');
    const missing = serenaConfig.setProjectFolder(none, '/h/serena');
    assert.strictEqual(missing.changed, false);
    assert.ok(missing.detail.includes('not found'));
    assert.ok(!fs.existsSync(none));
    const k = fileWith(`${SECRET}\n`);
    assert.strictEqual(serenaConfig.setProjectFolder(k, '/h/$x').changed, false);
    assert.strictEqual(fs.readFileSync(k, 'utf8'), `${SECRET}\n`);
});

test('folderState reads same, other and absent', () => {
    const home = "/h/o'neil/serena";
    const written = fileWith(`a: 1\n${SECRET}\n`);
    assert.strictEqual(serenaConfig.folderState(written, home), 'absent');
    serenaConfig.setProjectFolder(written, home);
    assert.strictEqual(serenaConfig.folderState(written, home), 'same');
    assert.strictEqual(serenaConfig.folderState(written, '/h/else'), 'other');
    assert.strictEqual(serenaConfig.folderState(fileWith(`${serenaConfig.FOLDER_KEY}: "$projectDir/.serena"\n`), home), 'other');
    assert.strictEqual(serenaConfig.folderState(fileWith(`${serenaConfig.FOLDER_KEY}: '/h/serena/projects/$projectFolderName' # mine\n`), '/h/serena'), 'same');
    assert.strictEqual(serenaConfig.folderState(path.join(tmp, 'none3', 'serena_config.yml'), home), 'absent');
});

test('projectsOf reads a block or flow list of scalars and nothing else', () => {
    const file = path.join(tmp, 'projects-list.yml');
    fs.writeFileSync(file, "auth_secret: s3cr3t-fixture\nprojects:\n  - /a/one\n  - '/b/it''s'\n  # a comment\n  - \"/c/three\"  # trailing\nbase_modes: []\n- /not/listed\n");
    assert.deepStrictEqual(projectsOf(file), ['/a/one', "/b/it's", '/c/three']);
    fs.writeFileSync(file, "projects: [/x/one, '/y/two']\n");
    assert.deepStrictEqual(projectsOf(file), ['/x/one', '/y/two']);
    assert.deepStrictEqual(projectsOf(path.join(tmp, 'none.yml')), []);
});

test('projectsOf reads a quoted path that holds a # as the path, as folderState reads its key', () => {
    const file = path.join(tmp, 'projects-hash.yml');
    fs.writeFileSync(file, "projects:\n  - '/a/team #1'\n  - \"/b/x #2\"  # trailing\n");
    assert.deepStrictEqual(projectsOf(file), ['/a/team #1', '/b/x #2']);
    fs.writeFileSync(file, "projects: ['/c/y #3']\n");
    assert.deepStrictEqual(projectsOf(file), ['/c/y #3']);
});

test('configOf joins a POSIX home that holds a backslash pair the POSIX way, a drive or UNC home the Windows way', () => {
    assert.strictEqual(serenaConfig.configOf('/home/u/odd\\\\name'), '/home/u/odd\\\\name/serena_config.yml');
    assert.strictEqual(serenaConfig.configOf('C:\\serena-home'), 'C:\\serena-home\\serena_config.yml');
    assert.strictEqual(serenaConfig.configOf('\\\\server\\share\\serena'), '\\\\server\\share\\serena\\serena_config.yml');
});

test('inTreeLines names each listed project whose .serena folder stays in its tree, with the reason', () => {
    const kept = path.join(tmp, 'tree-kept');
    const bare = path.join(tmp, 'tree-bare');
    fs.mkdirSync(path.join(kept, '.serena'), { recursive: true });
    fs.mkdirSync(bare);
    const file = path.join(tmp, 'tree-projects.yml');
    fs.writeFileSync(file, `projects:\n  - ${kept}\n  - ${bare}\n  - ${path.join(tmp, 'tree-gone')}\n`);
    assert.deepStrictEqual(inTreeLines(file, '/h/serena/'), [`serena keeps using ${path.join(kept, '.serena')} - the project has no .git, so serena would lose the project`]);
});

// ---- serena-folder-move ----------------------------------------------------------------------------------------------
function movable(name: string)
{
    const project = path.join(tmp, name);
    gitInit(project);
    fs.mkdirSync(path.join(project, '.serena'));
    fs.writeFileSync(path.join(project, '.serena', 'project.yml'), `project_name: ${name}\n`);
    return { project, from: path.join(project, '.serena'), to: path.join(tmp, `home-${name}`, 'projects', name) };
}

test('serenaFolderMove renames the folder into the home and says to restart Claude Code', () => {
    const { project, from, to } = movable('fm-rename');
    const result = serenaFolderMove({ op: 'serena-folder-move', project, from, to, why: 'test' });
    assert.deepStrictEqual([result.ok, fs.existsSync(from), fs.readFileSync(path.join(to, 'project.yml'), 'utf8')], [true, false, 'project_name: fm-rename\n']);
    assert.match(result.detail, /restart Claude Code/);
});

test('serenaFolderMove re-checks at apply: a destination that appeared, and a tracked folder, stay with ok true', () => {
    const taken = movable('fm-taken');
    fs.mkdirSync(taken.to, { recursive: true });
    const first = serenaFolderMove({ op: 'serena-folder-move', project: taken.project, from: taken.from, to: taken.to, why: 'test' });
    assert.deepStrictEqual([first.ok, fs.existsSync(taken.from)], [true, true]);
    assert.match(first.detail, /is there already/);
    const tracked = movable('fm-tracked');
    assert.strictEqual(spawnSync('git', ['-C', tracked.project, 'add', '.serena']).status, 0);
    const second = serenaFolderMove({ op: 'serena-folder-move', project: tracked.project, from: tracked.from, to: tracked.to, why: 'test' });
    assert.deepStrictEqual([second.ok, fs.existsSync(tracked.from), fs.existsSync(tracked.to)], [true, true, false]);
    assert.match(second.detail, /git tracks files under/);
});

// a rename that fails as one across two devices does
const crossDevice = () => { throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); };

test('moveFolder copies and removes the source when the rename crosses devices (EXDEV)', () => {
    const { from, to } = movable('fm-crossDevice');
    assert.strictEqual(moveFolder(from, to, { rename: crossDevice }), null);
    assert.deepStrictEqual([fs.existsSync(from), fs.readFileSync(path.join(to, 'project.yml'), 'utf8')], [false, 'project_name: fm-crossDevice\n']);
    // an error that is not EXDEV is thrown as it is
    assert.throws(() => moveFolder(from, to, { rename: () => { throw Object.assign(new Error('denied'), { code: 'EACCES' }); } }), { code: 'EACCES' });
});

test('moveFolder never copies over what is at the destination: a file there stays and the source stays', () => {
    const broken = movable('fm-broken');
    fs.mkdirSync(path.dirname(broken.to), { recursive: true });
    fs.writeFileSync(broken.to, 'a file is in the way\n');
    assert.throws(() => moveFolder(broken.from, broken.to, { rename: crossDevice }));
    assert.ok(fs.existsSync(broken.from), 'the source stays');
    assert.strictEqual(fs.readFileSync(broken.to, 'utf8'), 'a file is in the way\n', 'what was already at the destination is not removed');
    // errorOnExist alone does not stop an overwrite: a folder already there keeps its file
    const taken = movable('fm-force');
    fs.mkdirSync(taken.to, { recursive: true });
    fs.writeFileSync(path.join(taken.to, 'project.yml'), 'mine\n');
    assert.throws(() => moveFolder(taken.from, taken.to, { rename: crossDevice }));
    assert.strictEqual(fs.readFileSync(path.join(taken.to, 'project.yml'), 'utf8'), 'mine\n');
});

test('moveFolder removes a copy that failed part-way into an empty destination', (t) => {
    const { from, to } = movable('fm-partial');
    fs.writeFileSync(path.join(from, 'zz-second.yml'), 'second\n');
    const copyFile = fs.copyFileSync;
    t.mock.method(fs, 'copyFileSync', (source: string, target: string, flags?: number) => {
        if (source.endsWith('zz-second.yml')) throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
        copyFile(source, target, flags);
    });
    assert.throws(() => moveFolder(from, to, { rename: crossDevice }), { code: 'ENOSPC' });
    assert.ok(!fs.existsSync(to), 'the partial copy is gone');
    assert.ok(fs.existsSync(path.join(from, 'project.yml')), 'the source is whole');
});

test('serenaFolderMove leaves a .serena that is itself a link', () => {
    const { project, from, to } = movable('fm-linked');
    const real = `${from}-real`;
    fs.renameSync(from, real);
    fs.symlinkSync(real, from, 'junction');
    const result = serenaFolderMove({ op: 'serena-folder-move', project, from, to, why: 'test' });
    assert.deepStrictEqual(result, { ok: true, detail: `left ${from} - it is a link, so the folder it points at stays where it is` });
    assert.deepStrictEqual([fs.lstatSync(from).isSymbolicLink(), fs.existsSync(to)], [true, false]);
});

test('serenaFolderMove reports a half move when the copy worked and the source could not be removed', () => {
    const { project, from, to } = movable('fm-half');
    const stuck = () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); };
    const result = serenaFolderMove({ op: 'serena-folder-move', project, from, to, why: 'test' }, { rename: crossDevice, remove: stuck });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.detail, `copied to ${to}; ${from} could not be removed - EBUSY: remove it by hand once serena is stopped`);
    assert.ok(fs.existsSync(path.join(to, 'project.yml')));
});
