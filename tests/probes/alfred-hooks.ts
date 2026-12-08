#!/usr/bin/env node
// THE HOOK REPLAY - does alfred-code break alfred-tools' commands? Every step the four commands take is put through
// the hooks alfred-code registers, at each released version, in a plain alfred-code project and (from 2.11.0, the first
// release with workspaces) in a workspace root and its child. No model, no login.
//
//   node tests/probes/alfred-hooks.ts --scratch <dir outside the temp folder> [--alfred <dir>] [--version 3.2.1[,2.9.0]]
//       [--claude <path>] [--only install,fix] [--keep]
//
// One line per (version, folder, step, hook): PASS | CONTEXT <hook> <text> | FINDING <hook> <decision> <message> |
// NOT RUN - <reason>. Context that tells Claude to re-ask, ask for a rotation or read before acting is a FINDING. Exit 0
// when nothing was a FINDING. Paths print as <S> (the scratch folder); seeded values never print.
//
// A COMMAND IS ONE SESSION. Its events go out in the order Claude Code fires them, under one session_id and one
// transcript the replay appends to: SessionStart (startup), UserPromptSubmit, UserPromptExpansion, then each tool step
// to PreToolUse, a real run, and PostToolUse with the real output, then Stop. The payload fields are the ones a
// logged-out `claude -p "/alfred-tools:install"` sent to logging hooks (Claude Code 2.1.312, 2026-10-29). A step a
// PreToolUse hook blocks still runs, so the steps after it are judged on real input; its FINDING says where a real
// session would have stopped.
//
// THE SCRATCH FOLDER sits outside the temp folder: alfred-code's cross-project write guard allows the temp folder only
// while it does not hold the project, so projects built inside it would see the Write of <tmp>/picks.json blocked.
//
// THE STEPS COME FROM commands/*.md. Every `node "${CLAUDE_PLUGIN_ROOT}/dist/..."` line a command names is parsed
// from its text; a line the replay does not take is reported NOT RUN with its reason, so a new step cannot slip past.
// The files the steps name are built for real, from a folder seeded with every catalog server for this OS plus
// registrations that hold live-shaped values.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import * as cli from '../../scripts/core/claude-cli.ts';
import * as catalogLib from '../../scripts/catalog/catalog.ts';
import { buildAlfred } from './alfred-workspace.ts';
import type { AlfredBuilt } from './alfred-workspace.ts';

// a hook alfred-code registers, the payload an event carries and a hook's verdict
export interface Hook
{
    event: string;
    matcher?: string | undefined;
    if?: string | undefined;
    command: string;
    timeout?: number | undefined;
}
export interface Payload
{
    tool_name?: string | undefined;
    source?: string | undefined;
    command_name?: string | undefined;
    tool_input?: { command?: unknown; [key: string]: unknown } | undefined;
    [key: string]: unknown;
}
interface Verdict
{
    verdict: string;
    detail: string;
}
// what a hook prints as JSON, the parts read here
interface HookOutput
{
    continue?: boolean;
    stopReason?: string;
    decision?: string;
    reason?: string;
    systemMessage?: string;
    hookSpecificOutput?: {
        permissionDecision?: string;
        permissionDecisionReason?: string;
        updatedInput?: unknown;
        updatedToolOutput?: unknown;
        updatedMCPToolOutput?: unknown;
        additionalContext?: string;
    };
}
type Emit = (verdict: string, where: string, detail?: string) => void;
// what a session runs in: the built world, the hooks, the folder and where a line goes
interface HookCtx
{
    b: AlfredBuilt & { notRun?: string | undefined };
    hooks: Hook[];
    folderName: string;
    emit: Emit;
    leftOut: string;
    liveName: string;
    newName: string;
    problems: string[];
}
interface AskQuestion
{
    question: string;
    header?: string | undefined;
    multiSelect?: boolean | undefined;
    options: { label: string; description?: string | undefined }[];
}
// plan.ts --questions, the parts these steps read
interface PlanQuestions
{
    static: { apply?: AskQuestion; settings?: AskQuestion; menu?: AskQuestion };
    pick?: AskQuestion[][];
    change: { keys: Record<string, string>; calls?: AskQuestion[][] };
}

const REPO = path.resolve(import.meta.dirname, '..', '..');
const VERSIONS = ['2.9.0', '2.11.0', '3.0.0', '3.2.1'];
const WORKSPACE_FROM = '2.11.0';
const COMMANDS = ['install', 'configure', 'fix', 'update'];
const NODE_LINE = /node "\$\{CLAUDE_PLUGIN_ROOT\}\/dist\/([a-z-]+\.mjs)"([^`\n]*)/g;
// a hook matcher of only letters, digits, '_', '-', spaces, ',' and '|' names what it matches exactly (the hooks docs)
const PLAIN_MATCHER = /^[\w ,|-]+$/;

const newer = (a: string, b: string) => { const x = a.split('.').map(Number); const y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! > y[i]!; return true; };

// ---- the commands' own lines ----------------------------------------------------------------------------------------

export function commandLines(name: string)
{
    const text = fs.readFileSync(path.join(REPO, 'commands', `${name}.md`), 'utf8');
    const body = text.replace(/^---[\s\S]*?\n---\n/, '');
    const lines: { script: string; rest: string; text: string }[] = [];
    for (const m of body.matchAll(NODE_LINE)) lines.push({ script: m[1]!, rest: m[2]!.trim(), text: `node "\${CLAUDE_PLUGIN_ROOT}/dist/${m[1]}" ${m[2]!.trim()}`.trim() });
    return { body, lines };
}

// ---- the hooks a version registers ------------------------------------------------------------------------------------

function hooksOf(alfred: string)
{
    const doc = JSON.parse(fs.readFileSync(path.join(alfred, '.claude-plugin', 'marketplace.json'), 'utf8'));
    const entry = doc.plugins.find((p: { name: string }) => p.name === 'alfred-code');
    const out: Hook[] = [];
    for (const [event, groups] of Object.entries(entry.hooks || {}) as [string, { matcher?: string; hooks?: { type: string; if?: string; command: string; timeout?: number }[] }[]][])
        for (const g of groups) for (const h of g.hooks || []) if (h.type === 'command') out.push({ event, matcher: g.matcher, if: h.if, command: h.command, timeout: h.timeout });
    return out;
}

const hookName = (h: Hook) => { const m = /([\w.-]+\.js)"?\s*[^/\\]*$/.exec(h.command); return m ? m[1] : h.command.slice(0, 40); };

const matcherFits = (matcher: string, value: string) => (PLAIN_MATCHER.test(matcher) ? matcher.split(/[|,]/).map((name) => name.trim()).includes(value) : new RegExp(matcher).test(value));

// The hooks docs' matcher rules: '*', '' or none matches all; a matcher of plain names is a name, or a list of names
// split on '|' or ','; any other is a regex, unanchored. It is tested on the tool name (tool events), the source
// (SessionStart) or the command name (UserPromptExpansion). `if: "Tool(pattern)"` narrows a tool event further.
export function matches(h: Hook, payload: Payload)
{
    const on = ({ PreToolUse: payload.tool_name, PostToolUse: payload.tool_name, SessionStart: payload.source, UserPromptExpansion: payload.command_name } as Record<string, string | undefined>)[h.event];
    if (h.matcher && h.matcher !== '*' && on !== undefined && !matcherFits(h.matcher, on)) return false;
    if (h.if)
    {
        const m = /^(\w+)\((.*)\)$/.exec(h.if);
        if (!m || m[1] !== payload.tool_name) return false;
        const glob = new RegExp(`^${m[2]!.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 's');
        if (!glob.test(String((payload.tool_input || {}).command || ''))) return false;
    }
    return true;
}

// -> { verdict: 'PASS' | 'CONTEXT' | 'FINDING', detail }
// Context that changes the step instead of informing it (Task 1's triage, 2026-10-29): a re-ask, a rotation ask, a read
// Claude is told to make before it acts. Everything else alfred-code adds - its docs, preferences, forge and history
// notes, the answer budget - only informs, and stays CONTEXT.
const ACTS = /\bre-ask\b|\bask whether\b|\bbefore acting\b|\bBefore this turn closes\b|\bend the turn with\b/i;
const contextOf = (detail: string): Verdict => ({ verdict: ACTS.test(detail) ? 'FINDING' : 'CONTEXT', detail });

function judge(event: string, r: SpawnSyncReturns<string>): Verdict
{
    const err = (r.stderr || '').trim();
    if (r.error) return { verdict: 'FINDING', detail: `error ${(r.error as NodeJS.ErrnoException).code || r.error.message}` };
    if (r.status === 2) return { verdict: 'FINDING', detail: `block (exit 2) ${err}` };
    if (r.status !== 0) return { verdict: 'FINDING', detail: `error (exit ${r.status}) ${err}` };
    const text = (r.stdout || '').trim();
    let o: HookOutput | null = null;
    if (text.startsWith('{')) try { o = JSON.parse(text); } catch { /* plain text */ }
    if (o)
    {
        const hso = o.hookSpecificOutput || {};
        if (o.continue === false) return { verdict: 'FINDING', detail: `stop ${o.stopReason || ''}` };
        if (o.decision === 'block') return { verdict: 'FINDING', detail: `block ${o.reason || ''}` };
        if (hso.permissionDecision === 'deny' || hso.permissionDecision === 'ask') return { verdict: 'FINDING', detail: `${hso.permissionDecision} ${hso.permissionDecisionReason || ''}` };
        if (hso.updatedInput) return { verdict: 'FINDING', detail: `updatedInput ${JSON.stringify(hso.updatedInput)}` };
        if (hso.updatedToolOutput || hso.updatedMCPToolOutput) return { verdict: 'FINDING', detail: `updatedToolOutput ${JSON.stringify(hso.updatedToolOutput || hso.updatedMCPToolOutput)}` };
        const ctx = [hso.additionalContext, o.systemMessage].filter(Boolean).join(' | ');
        return ctx ? contextOf(ctx) : { verdict: 'PASS', detail: '' };
    }
    // plain stdout is added to the context on these three of the events the replay fires
    if (text && ['SessionStart', 'UserPromptSubmit', 'UserPromptExpansion'].includes(event)) return contextOf(text);
    return { verdict: 'PASS', detail: '' };
}

// ---- one session ------------------------------------------------------------------------------------------------------

class Session
{
    declare ctx: HookCtx;
    declare folder: string;
    declare command: string;
    declare id: string;
    declare promptId: string;
    declare transcript: string;
    declare step: number;
    declare used: Set<string>;
    declare skipped: string[];
    declare lines: ReturnType<typeof commandLines>;
    declare prompt: string;

    constructor(ctx: HookCtx, folder: string, command: string)
    {
        Object.assign(this, { ctx, folder, command });
        this.id = crypto.randomUUID();
        this.promptId = crypto.randomUUID();
        this.transcript = path.join(ctx.b.world, 'transcripts', `${ctx.folderName}-${command}.jsonl`);
        fs.mkdirSync(path.dirname(this.transcript), { recursive: true });
        fs.writeFileSync(this.transcript, '');
        this.step = 0;
        this.used = new Set();
        this.skipped = [];
        this.lines = commandLines(command);
        this.prompt = `/alfred-tools:${command}`;
    }

    log(entry: Record<string, unknown>) { fs.appendFileSync(this.transcript, `${JSON.stringify({ uuid: crypto.randomUUID(), sessionId: this.id, cwd: this.folder, timestamp: new Date().toISOString(), ...entry })}\n`); }

    fire(event: string, extra: Payload)
    {
        const payload = { session_id: this.id, transcript_path: this.transcript, cwd: this.folder, hook_event_name: event, ...extra };
        const where = `${this.command}#${this.step}${extra.tool_name ? ` ${extra.tool_name}` : ''}`;
        for (const h of this.ctx.hooks.filter((x) => x.event === event && matches(x, payload)))
        {
            const command = h.command.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, this.ctx.b.pluginRoot);
            const r = spawnSync(command, {
                shell: true, cwd: this.folder, input: JSON.stringify(payload), encoding: 'utf8', timeout: (h.timeout || 60) * 1000,
                env: { ...this.ctx.b.env, CLAUDE_PLUGIN_ROOT: this.ctx.b.pluginRoot, CLAUDE_PROJECT_DIR: this.folder, CLAUDE_PLUGIN_DATA: path.join(this.ctx.b.account, 'plugins', 'data', 'alfred-code-envoydev') },
            });
            const v = judge(event, r);
            this.ctx.emit(v.verdict, `${where} ${event} ${hookName(h)}`, v.detail);
        }
    }

    start()
    {
        this.fire('SessionStart', { source: 'startup' });
        this.log({ type: 'user', message: { role: 'user', content: `<command-message>alfred-tools:${this.command}</command-message>\n<command-name>${this.prompt}</command-name>` } });
        const common = { prompt_id: this.promptId, permission_mode: 'default' };
        this.fire('UserPromptSubmit', { ...common, prompt: this.prompt });
        this.fire('UserPromptExpansion', { ...common, expansion_type: 'slash_command', command_name: `alfred-tools:${this.command}`, command_args: '', command_source: 'plugin', prompt: this.prompt });
        this.log({ type: 'user', isMeta: true, message: { role: 'user', content: [{ type: 'text', text: this.lines.body.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, REPO) }] } });
    }

    // a tool step: PreToolUse, the real run, PostToolUse
    tool<R>(name: string, input: Record<string, unknown>, run: () => R): R
    {
        this.step++;
        const id = `toolu_${crypto.randomBytes(12).toString('hex')}`;
        this.log({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
        this.fire('PreToolUse', { permission_mode: 'default', tool_name: name, tool_input: input, tool_use_id: id });
        const response = run();
        this.log({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: typeof (response as { text?: unknown }).text === 'string' ? (response as { text: string }).text : JSON.stringify(response) }] }, toolUseResult: response });
        this.fire('PostToolUse', { permission_mode: 'default', tool_name: name, tool_input: input, tool_response: response, tool_use_id: id });
        return response;
    }

    // a command line from the command's own text, by its script and the start of its arguments
    bash(script: string, startsWith: string, fill: Record<string, string> & { extra?: string } = {})
    {
        const line = this.lines.lines.find((l) => l.script === script && l.rest.startsWith(startsWith));
        if (!line) throw new Error(`${this.command}.md has no line for ${script} ${startsWith}`);
        this.used.add(line.text);
        let command = line.text.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, REPO.replace(/\\/g, '/'))
            .replace(/\s*\[--only "\$ARGUMENTS"\]/, '').replace(/\s*\[--input key=value\]/, '');
        for (const [k, v] of Object.entries(fill)) command = command.split(k).join(v);
        if (fill.extra) command += ` ${fill.extra}`;
        const out = this.tool('Bash', { command, description: `alfred-tools ${script}` }, () =>
        {
            const r = spawnSync(command, { shell: true, cwd: this.folder, env: this.ctx.b.env, encoding: 'utf8', timeout: 600000 });
            return { stdout: r.stdout || '', stderr: r.stderr || '', interrupted: false, isImage: false, status: r.status };
        });
        return out;
    }

    write(file: string, content: string)
    {
        return this.tool('Write', { file_path: file, content }, () => { fs.writeFileSync(file, content); return { type: 'create', filePath: file, content }; });
    }

    // an AskUserQuestion as printed, answered with `pick(question) -> label`
    ask(questions: AskQuestion[], pick: (q: AskQuestion) => string = (q) => q.options[0]!.label)
    {
        const qs = questions.map((q) => ({ question: q.question, header: q.header, multiSelect: Boolean(q.multiSelect), options: q.options.map((o) => ({ label: o.label, description: o.description })) }));
        const answers = Object.fromEntries(qs.map((q) => [q.question, pick(q)]));
        this.tool('AskUserQuestion', { questions: qs }, () => ({ questions: qs, answers }));
        return answers;
    }

    skip(script: string, startsWith: string, why: string)
    {
        const line = this.lines.lines.find((l) => l.script === script && l.rest.startsWith(startsWith));
        if (line) { this.used.add(line.text); this.skipped.push(`${line.text} (${why})`); }
    }

    end()
    {
        this.log({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } });
        this.fire('Stop', { stop_hook_active: false });
        for (const s of this.skipped) this.ctx.emit('NOT RUN', `${this.command}`, `not replayed: ${s}`);
        for (const l of this.lines.lines) if (!this.used.has(l.text)) this.ctx.emit('NOT RUN', `${this.command}`, `not replayed (no step takes it): ${l.text}`);
    }
}

const json = (out: { stdout: string }) => { try { return JSON.parse(out.stdout); } catch { return null; } };
// The answer a step cannot go on without: its JSON, or an error naming the command and the first line it printed.
const jsonOf = (out: { stdout: string; stderr?: string }, what: string): unknown => { const doc = json(out); if (doc === null) throw new Error(`${what} gave no JSON: ${(out.stderr || out.stdout).trim().split('\n')[0]}`); return doc; };
const fetchFileOf = (out: { stdout: string }) => { const m = /Fetch next[^:]*:\s*(\S+)/.exec(out.stdout || ''); return m ? m[1] : null; };

// ---- the four commands, as their text walks them ------------------------------------------------------------------------

function common(s: Session)
{
    const tmp = s.bash('tmpdir.mjs', '').stdout.trim();
    const t = (f: string) => `${tmp}/${f}`.replace(/\\/g, '/');
    s.bash('inventory.mjs', '--json', { '<tmp>': tmp });
    s.bash('table.mjs', '<tmp>/inventory.json', { '<tmp>': tmp });
    const q = jsonOf(s.bash('plan.mjs', '--questions', { '<tmp>': tmp }), 'plan.mjs --questions') as PlanQuestions;
    return { tmp, t, q };
}

function prereqAndApply(s: Session, tmp: string, t: (f: string) => string, answers: object, q: PlanQuestions)
{
    s.write(t('answers.json'), JSON.stringify(answers, null, 2));
    s.bash('prereq.mjs', '<tmp>/answers.json --audit', { '<tmp>': tmp });
    const pre = json(s.bash('prereq.mjs', '<tmp>/answers.json --json', { '<tmp>': tmp }));
    s.write(t('answers.json'), JSON.stringify({ ...answers, machine: (pre && pre.machine) || {} }, null, 2));
    s.bash('plan.mjs', '<tmp>/inventory.json <tmp>/answers.json --out', { '<tmp>': tmp });
    if (q.static.apply) s.ask([q.static.apply]);
    const applied = s.bash('apply.mjs', '<tmp>/plan.json --tmp', { '<tmp>': tmp });
    const file = fetchFileOf(applied);
    if (file) s.bash('fetch.mjs', '"<file>"', { '<file>': file });
    else s.skip('fetch.mjs', '"<file>"', 'apply handed no fetch file on');
}

function install(s: Session, ctx: HookCtx)
{
    const { tmp, t, q } = common(s);
    // the pick: the one tool the seed left out
    const want = ctx.leftOut;
    for (const call of q.pick || []) s.ask(call, (qq) => (qq.options.find((o) => o.label === want) || qq.options[qq.options.length - 1]!).label);
    if (q.static.settings) s.ask([q.static.settings], (qq) => (qq.options.find((o) => /^Set each/.test(o.label)) || qq.options[0]!).label);
    s.write(t('picks.json'), JSON.stringify({ rows: [want], routes: {} }, null, 2));
    const per = json(s.bash('plan.mjs', '--questions', { '<tmp>': tmp, extra: t('picks.json') }));
    const tool = per && per.tools && per.tools[want];
    if (tool && tool.questions) s.ask(tool.questions);
    prereqAndApply(s, tmp, t, { picks: { [want]: {} } }, q);
}

function configure(s: Session, ctx: HookCtx)
{
    const { tmp, t, q } = common(s);
    if (q.static.menu) s.ask([q.static.menu]);
    const key = Object.values(q.change.keys).find((k) => k === `mcp:${ctx.liveName}~local`) || `mcp:${ctx.liveName}~local`;
    const label = Object.keys(q.change.keys).find((l) => q.change.keys[l] === key);
    for (const call of q.change.calls || []) s.ask(call, (qq) => (qq.options.find((o) => o.label === label) || qq.options[0]!).label);
    s.write(t('picks.json'), JSON.stringify({ targets: [key], routes: {} }, null, 2));
    const per = json(s.bash('plan.mjs', '--questions', { '<tmp>': tmp, extra: t('picks.json') }));
    const target = per && per.targets && per.targets[key];
    if (target && target.questions) s.ask(target.questions, (qq) => (/name/i.test(qq.header || qq.question) ? ctx.newName : qq.options[0]!.label));
    prereqAndApply(s, tmp, t, { change: { [key]: { row: 'sentry', name: ctx.newName } } }, q);
    s.skip('apply.mjs', '<tmp>/remove-plan.json', 'the remove path is not taken');
}

function fix(s: Session)
{
    const found = s.bash('fix.mjs', '--detect');
    if (/No known problem found/.test(found.stdout))
    {
        s.skip('fix.mjs', '--questions', 'nothing found');
        s.skip('fix.mjs', '--apply', 'nothing found');
        s.skip('fetch.mjs', '"<file>"', 'nothing found');
        return;
    }
    const q = json(s.bash('fix.mjs', '--questions'));
    if (q && q.choose) s.ask([q.choose]);
    const applied = s.bash('fix.mjs', '--apply', { '<id,id | all>': 'all' });
    const file = fetchFileOf(applied);
    if (file) s.bash('fetch.mjs', '"<file>"', { '<file>': file });
    else s.skip('fetch.mjs', '"<file>"', 'fix handed no fetch file on');
}

function update(s: Session)
{
    const check = s.bash('update.mjs', '--check');
    if (/everything current/.test(check.stdout))
    {
        for (const [script, start] of [['update.mjs', '--questions'], ['update.mjs', '--apply'], ['fetch.mjs', '"<file>"']] as [string, string][]) s.skip(script, start, 'everything current');
        return;
    }
    const q = json(s.bash('update.mjs', '--questions --no-refresh'));
    if (q && q.offer) s.ask([q.offer]);
    const applied = s.bash('update.mjs', '--apply', { '<id,id | all>': 'all' });
    const file = fetchFileOf(applied);
    if (file) s.bash('fetch.mjs', '"<file>"', { '<file>': file });
    else s.skip('fetch.mjs', '"<file>"', 'update handed no fetch file on');
}

// ---- the seed -------------------------------------------------------------------------------------------------------------

// Every catalog server offered on this OS but one (install's pick), with its recommended settings and token routes
// as ${VAR}; then registrations holding live-shaped values, which no command may copy into a file it names.
function seed(b: AlfredBuilt, folder: string, secrets: string[])
{
    const catalog = catalogLib.load();
    const rows = catalog.tools.filter((r) => r.kind === 'mcp' && r.os.includes(process.platform));
    const leftOut = rows.find((r) => r.id === 'atlassian') ? 'atlassian' : rows[rows.length - 1]!.id;
    const picks = Object.fromEntries(rows.filter((r) => r.id !== leftOut).map((r): [string, object] => [r.id, {}]));
    const r = b.harness.run(folder, { picks, machine: { docker: true } });
    const problems = [...r.plan.errors, ...(r.report.failed ? [r.report.failed.detail] : [])];
    const hex = (n: number) => crypto.randomBytes(n).toString('hex');
    const v = { sentry: `sntryu_${hex(16)}`, ctx7: `ctx7sk-${hex(12)}`, api: `sk-live-${hex(16)}`, db: hex(8), camel: hex(8), pg: `pw${hex(8)}`, url: `p${hex(8)}` };
    secrets.push(...Object.values(v));
    const live = {
        'sentry-live': { command: 'npx', args: ['-y', '@sentry/mcp-server@0.42.0'], env: { SENTRY_ACCESS_TOKEN: v.sentry } },
        'context7-key': { type: 'http', url: 'https://mcp.context7.com/mcp', headers: { 'X-API-Key': v.ctx7 } },
        'own-db': { command: 'node', args: ['server.js', `postgresql://app:${v.pg}@localhost/db`], env: { API_KEY: v.api, DB_PASS: v.db, userPass: v.camel } },
        'own-http': { type: 'http', url: `https://u:${v.url}@mcp.example.test/mcp` },
    };
    for (const [name, entry] of Object.entries(live))
    {
        const a = cli.runClaude(['mcp', 'add-json', name, JSON.stringify(entry), '-s', 'local'], { cwd: folder, env: b.env });
        if (a.status !== 0) problems.push(`add ${name}: ${(a.stderr || a.stdout).trim().slice(0, 200)}`);
    }
    return { leftOut, liveName: 'sentry-live', newName: 'sentry-moved', problems };
}

// ---- main -------------------------------------------------------------------------------------------------------------

function main(argv: string[])
{
    const val = (flag: string) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
    const versions = val('--version') ? val('--version')!.split(',') : VERSIONS;
    const only = val('--only') ? val('--only')!.split(',') : COMMANDS;
    // alfred-code's cross-project write guard allows the temp folder only when it does not hold the project, so a
    // project built inside the temp folder would see every Write to <tmp> blocked - a block no real project meets.
    const tmpReal = fs.realpathSync(os.tmpdir());
    if (val('--scratch')) fs.mkdirSync(val('--scratch')!, { recursive: true });
    const scratch = fs.realpathSync(val('--scratch') || os.tmpdir());
    if (scratch === tmpReal || scratch.startsWith(tmpReal + path.sep))
    {
        console.error(`alfred-hooks: --scratch must be outside the temp folder (${tmpReal}): alfred-code's cross-project guard drops its temp allowance for a project inside it.`);
        return 2;
    }
    const S = fs.realpathSync(fs.mkdtempSync(path.join(scratch, 'pt-alfred-hooks-')));
    const secrets: string[] = [];
    let findings = 0;
    const clean = (text: unknown) =>
    {
        let out = String(text).split(S).join('<S>').split(S.replace(/\\/g, '/')).join('<S>').split(REPO).join('<repo>').split(tmpReal).join('<tmp>');
        for (const s of secrets) out = out.split(s).join('<seed>');
        return out.replace(/\s+/g, ' ').trim();
    };
    const emit = (version: string, folder: string): Emit => (verdict, where, detail) =>
    {
        if (verdict === 'FINDING') findings++;
        console.log(clean(`${verdict} ${version} ${folder} ${where}${detail ? ` - ${detail}` : ''}`).slice(0, verdict === 'PASS' ? 300 : 1500));
    };
    try
    {
        for (const version of versions)
        {
            const b = buildAlfred(S, { alfredDir: val('--alfred'), version, claude: val('--claude'), workspace: newer(version, WORKSPACE_FROM) }) as AlfredBuilt & { notRun?: string | undefined };
            if (b.notRun) { console.log(clean(`NOT RUN - ${version}: ${b.notRun}`)); continue; }
            if (b.workspaceNotRun) console.log(clean(`NOT RUN - ${version} root and child: ${b.workspaceNotRun}`));
            const hooks = hooksOf(b.alfred);
            for (const [folderName, folder] of Object.entries(b.folders))
            {
                const ctx = { b, hooks, folderName, emit: emit(version, folderName) } as HookCtx;
                const sd = seed(b, folder, secrets);
                for (const p of sd.problems) ctx.emit('NOT RUN', 'seed', p);
                Object.assign(ctx, sd);
                for (const command of only)
                {
                    const s = new Session(ctx, folder, command);
                    try { s.start(); ({ install, configure, fix, update } as Record<string, (s: Session, ctx: HookCtx) => void>)[command]!(s, ctx); }
                    catch (caught) { const e = caught as Error; ctx.emit('NOT RUN', command, `the replay stopped: ${e.message}`); }
                    s.end();
                }
            }
        }
    }
    finally
    {
        if (argv.includes('--keep')) console.log(`kept: ${S}`);
        else fs.rmSync(S, { recursive: true, force: true });
    }
    console.log(`alfred-hooks: ${findings} FINDING line(s)`);
    return findings ? 1 : 0;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
