// fetch.ts as a child process: its exit codes, its log and its lock.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { world, writeJson, tempOf, alive, FETCH_NPX as NPX, FETCH_UVX as UVX, stepOf } from './helpers.ts';
import { writeJob, fetchJob, realStart } from '../scripts/apply/fetch.ts';

const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'fetch.ts');

test('the CLI form: a real first start is answered and stopped; a failed fetch or start is a warning that changes nothing (exit 1); a bad file exits 2', () => {
    const w = world();
    try
    {
        const server = (mode: string) => ({ command: process.execPath, args: [path.join(import.meta.dirname, 'fake-mcp-server.ts'), mode] });
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { pw: server('answer'), bad: server('exit') } });
        const pw = { ...stepOf('pw', NPX, 'playwright-chrome'), scope: 'project' };
        const bad = { ...stepOf('bad', UVX, 'serena'), name: 'bad', scope: 'project' };
        const okFile = writeJob(path.join(w.dir, 'ok.json'), fetchJob(w.project, [pw], ['pw']));
        const ok = spawnSync(process.execPath, [SCRIPT, okFile], { encoding: 'utf8', env: w.env, timeout: 60000 });
        assert.strictEqual(ok.status, 0, `${ok.stdout}${ok.stderr}`);
        assert.deepStrictEqual(w.fetches().map((f) => f.runtime), ['npm'], 'the runtime on PATH, the fake one here');
        assert.match(ok.stdout, /1\. ok {5}@playwright\/mcp@0\.0\.83 is in the cache/);
        assert.match(ok.stdout, /1\. ok {5}'pw' answered its first start in \d+\.\ds/);
        assert.match(ok.stdout, /Done\. Restart Claude Code now/);
        const badFile = writeJob(path.join(w.dir, 'bad.json'), fetchJob(w.project, [pw, bad], ['pw', 'bad']));
        const run = spawnSync(process.execPath, [SCRIPT, badFile], { encoding: 'utf8', env: { ...w.env, FAKE_RUNTIME_FAIL: 'npm' }, timeout: 60000 });
        assert.strictEqual(run.status, 1);
        assert.match(run.stdout, /1\. warn {3}could not fetch @playwright\/mcp@0\.0\.83 for 'pw' \(exit 1: npm: fake failure\) - the registration stays/);
        assert.doesNotMatch(run.stdout, /starting 'pw'/, 'nothing fetched, nothing started');
        assert.match(run.stdout, /2\. ok {5}serena-agent@2\.1\.0 is in the cache/, 'the next one still runs');
        assert.match(run.stdout, /2\. warn {3}'bad' did not answer its first start \(exited 3 before answering: fake server: cannot start\)/);
        assert.match(run.stdout, /Done, with 2 warnings\./);
        assert.deepStrictEqual(w.writes(), []);
        writeJson(path.join(w.dir, 'other.json'), { version: 9 });
        assert.strictEqual(spawnSync(process.execPath, [SCRIPT, path.join(w.dir, 'other.json')], { encoding: 'utf8', env: w.env }).status, 2);
        assert.strictEqual(spawnSync(process.execPath, [SCRIPT, path.join(w.dir, 'missing.json')], { encoding: 'utf8', env: w.env }).status, 2);
    }
    finally { w.clean(); }
});

test('the CLI form exits 2 on a fetch file that holds JSON but no fetch job object', () => {
    const w = world();
    try
    {
        for (const text of ['null', '7', '[]'])
        {
            const file = path.join(w.dir, 'odd.json');
            fs.writeFileSync(file, `${text}\n`);
            const run = spawnSync(process.execPath, [SCRIPT, file], { encoding: 'utf8', env: w.env });
            assert.strictEqual(run.status, 2, `${text}: ${run.stderr}`);
            assert.match(run.stderr, /is not a fetch file of version/, text);
        }
    }
    finally { w.clean(); }
});

test('a first start that never answers is stopped at its limit, with everything it started', async () => {
    const w = world();
    try
    {
        const marker = path.join(w.dir, 'child.pid');
        // a server that starts a child of its own and never answers
        const entry = { command: process.execPath, args: ['-e', `const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});require('fs').writeFileSync(${JSON.stringify(marker)},String(c.pid));setInterval(()=>{},1000)`] };
        const started = await realStart(entry, { cwd: w.project, env: w.env, ms: 1500 });
        assert.strictEqual(started.ok, false);
        assert.match(started.why ?? '', /no answer in 1\.5s/);
        const pid = Number(fs.readFileSync(marker, 'utf8'));
        for (let i = 0; i < 20 && alive(pid); i++) await new Promise((resolve) => setTimeout(resolve, 100));
        assert.strictEqual(alive(pid), false, 'the server\'s own child is gone too');
    }
    finally { w.clean(); }
});

test('a first start that prints a JSON line that is no object reads on, and takes the answer after it', async () => {
    const w = world();
    try
    {
        const entry = { command: process.execPath, args: ['-e', `process.stdout.write('null\\n7\\n');process.stdin.once('data',()=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:1,result:{}})+'\\n'));setInterval(()=>{},1000)`] };
        const started = await realStart(entry, { cwd: w.project, env: w.env, ms: 10000 });
        assert.strictEqual(started.ok, true, started.why ?? '');
    }
    finally { w.clean(); }
});

test('fetch removes <tmp> when it ends', () => {
    const w = world();
    try
    {
        const temp = tempOf(w);
        const dir = temp.made();
        const file = writeJob(path.join(dir, 'fetch.json'), fetchJob(w.project, [], []));
        const run = spawnSync(process.execPath, [SCRIPT, file], { encoding: 'utf8', env: temp.env, timeout: 60000 });
        assert.strictEqual(run.status, 0, run.stdout + run.stderr);
        assert.ok(!fs.existsSync(dir), 'the folder the command shared is gone');
        // a fetch file in a folder this plugin did not make: left, and said
        const mine = writeJob(path.join(w.dir, 'mine', 'fetch.json'), fetchJob(w.project, [], []));
        const keptRun = spawnSync(process.execPath, [SCRIPT, mine], { encoding: 'utf8', env: temp.env, timeout: 60000 });
        assert.strictEqual(keptRun.status, 0, keptRun.stdout + keptRun.stderr);
        assert.ok(fs.existsSync(mine));
        assert.match(keptRun.stdout, /left as it is/);
    }
    finally { w.clean(); }
});

test('the fake server logs its tag and working folder when it starts, and only when asked', () => {
    const w = world();
    try
    {
        const log = path.join(w.dir, 'starts.log');
        const fake = path.join(import.meta.dirname, 'fake-mcp-server.ts');
        const init = `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n`;
        const run = spawnSync(process.execPath, [fake, 'answer', '--log', log, '--tag', 'p-api'], { cwd: w.dir, input: init, encoding: 'utf8', timeout: 5000 });
        assert.match(run.stdout, /"serverInfo"/, 'it still answers initialize');
        assert.strictEqual(run.status, 0, 'it exits when its stdin closes');
        assert.deepStrictEqual(fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)), [{ tag: 'p-api', cwd: fs.realpathSync(w.dir) }]);
        spawnSync(process.execPath, [fake, 'answer'], { cwd: w.dir, input: init, encoding: 'utf8', timeout: 1500 });
        assert.strictEqual(fs.readFileSync(log, 'utf8').trim().split('\n').length, 1, 'no --log, no line');
    }
    finally { w.clean(); }
});
