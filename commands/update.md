---
description: "Update what is behind - installed plugins and pinned MCP servers - to releases at least 7 days old, and move servers an older alfred-tools set up to the way it passes data now, after one confirmation"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --questions --no-refresh), Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --questions --no-refresh *), Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --steps *)
---

Bring what is installed up to date: every plugin on this machine, the pinned MCP servers, the files copied into each
root folder (`mcp-headers.js`, `mcp-bridge.js`, `serena-context.yml`), and the way this plugin passes data to the
servers an older alfred-tools set up. The script finds what is behind and does the work; you paste what it prints and
ask. It takes no argument: one typed after the command changes nothing - say so.

## Rules

- **Nothing changes before one confirmation** (step 3). `--questions --no-refresh` and `--steps` read. `--check` reads
  too, after it refreshes the installed plugins' marketplaces; it changes no install. Only `--apply` changes one, and
  Claude Code asks permission for it - it is not in `allowed-tools` - except in auto mode, where its classifier decides.
  Step 2's ask is then the only confirmation: 'All of them' names what it runs, and step 3 states it.
- **The `claude` CLI is the only writer** of `.mcp.json` and the account file; the script calls it. Never edit those files.
- **Keys live in `.mcps-secrets` in the root folder**, filled by the user. Never ask for a key, and never read, print or
  edit a value or a sign-in token in `mcp-remote-v1/`: name the file and the name.
- **A pin moves only to a release at least 7 days old.** A newer, younger release is listed as held back, never offered.
  The rewrite keeps the registration's name, scope, args and env; only the pin and the cut-off beside it move. A rewrite
  at Project scope keeps `.mcp.json` in order: the catalog servers in the user's order, the user's own after them, no
  value changed.
- **A registration that matches no catalog row is the user's.** The script never looks at it. A server left on its own
  at install is listed as 'on its own - not checked' and never offered.
- **Every ask is data.** Ask exactly the options printed, in the order printed; `AskUserQuestion` adds 'Other' itself.
- This command never changes the plugin's own catalog (`${CLAUDE_PLUGIN_ROOT}/catalog/tools.json`): its pins move only
  with a plugin release.
- A rename, a move or a route change is not an update; that is `/alfred-tools:configure`. A change in how this plugin
  passes data to a server it set up is one (the user's ruling, 2026-11-12): the check runs every `/alfred-tools:fix`
  row marked `upgrade` in `${CLAUDE_PLUGIN_ROOT}/catalog/fixes.json` - keys, paths, the root's `.gitignore`, the
  `.mcp.json` order, the deny rules, `MCP_TIMEOUT`, retired plugins and servers, left files (each removal or move
  checked again when it runs) - offers what they find under 'New ways to pass data', and applies it with fix's code. A finding that needs the user - a key not filled yet, a folder to name - is a
  note naming `/alfred-tools:fix`, never an offer.

If a script fails to start with a `SyntaxError`, a `TypeError` that names a missing function, or an error naming a
`node:` module, stop and tell the user: alfred-tools needs Node 26.13 or newer - `node --version` shows yours.

## 1. What is behind

```
node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --check --data "${CLAUDE_PLUGIN_DATA}"
```

Claude Code asks the user before it runs this call, because the call refreshes the marketplaces - in auto mode its
classifier decides instead. If the call is denied, the command ends: say so and stop. Do not retry the call, and do
not refresh a marketplace in another way.

Paste the output verbatim in a fenced block. It refreshes the installed plugins' marketplaces, then lists, in
tables: plugins, MCP servers as
`current -> offered` with the release's age, 'Key helpers' (each copied file older than this plugin's, as
`<file> in <root>  N -> M`), and 'New ways to pass data', one line per server or
folder as `<fix id>: <what it found>`. Below them: plugins with no version to compare - a GitHub
source's own `plugin.json` is read first, and a note says why it could not be - each offered on its own, releases held back, what was skipped (a hosted URL has no
pin; a Docker image tag is not checked; a server on its own), and what could not be checked. Among the new ways to pass data,
`retired-plugin` offers to uninstall a plugin the catalog no longer lists, per plugin and scope, unless turned down
before; every other line there is an `upgrade` row the Rules name.

Above the tables, a line per server changed since alfred-tools wrote it: '<name> was changed outside alfred-tools'
(update starts from it as it is), or '<name> is on the list but not in Claude Code - run /alfred-tools:fix'. Last,
under 'Cursor (asked with the updates)', each root set up for Claude Code only while Cursor is on this machine.

Exit 3 with one line means the `claude` CLI is missing: say so and stop. When the last line is
`alfred-tools: everything current`, say that and stop. When it is `alfred-tools: nothing to update - Cursor can be
set up (asked next)`, go to step 2 and ask only the Cursor offer. When it is `alfred-tools: nothing to update - N wait(s) on
you first`, nothing can be offered yet: tell the user each note (a key to fill, a key file git would commit) and stop.
When it is `alfred-tools: nothing behind among what could be checked`, say that, name each 'Could not check' line, and
stop. A line under 'Could not check' - a registry that did not answer, or a pin the rewrite cannot move - is never
read as current: say so.

## 2. Which

```
node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --questions --no-refresh --data "${CLAUDE_PLUGIN_DATA}"
```

It prints `{ "offer": <ask>, "pick": [<calls>], "cursorOffers": [...], "cursorNameQuestions": [...] }` (the name
questions are handled in step 3). Ask the `offer` as printed; the order of the calls is the procedure after the Cursor
offer below:

```ask updateOffer
Update what is behind?
- 'All of them (Recommended)' - update everything offered
- 'Pick which' - choose among them
- 'Skip' - nothing changes
```

When only unchecked plugins remain, the printed `offer` leaves 'All of them' out and recommends 'Pick which'; ask what is
printed. 'Skip' ends the command. 'Pick which': ask each call in `pick` as printed (up to four multi-select questions of at
most four options) and collect the options picked. Each option's description is the offer id to pass on; a group of one
offer carries 'None of these' (description `none`), which passes nothing.

An uninstall offer (`upgrade:retired-plugin:<id>~<scope>`) shown under 'Pick which' and left unpicked is a decline, and
so is one 'All of them' leaves out because alfred-code is set up (its label ends 'alfred-code also installs it, and this
removes it for both'): pass each as `--input retired-declined=<id>~<scope>,...` in step 3, and it is not offered again.
A removal offer (`upgrade:retired-server:<name>~<scope>`) left unpicked is a decline too: pass the
`retired-declined=<id>~<scope>` its note prints (kept per project at project and local scope, for every project at user
scope).
When nothing else was picked, step 3 runs with `none`. 'Skip' declines nothing.

Each question in `cursorOffers` is asked as printed, one per root, by this procedure:

1. Call 1: the update offer plus the first three Cursor offers whose `needs` is null, in printed order. With no update
   offer (`offer` is null), call 1 is the first four such Cursor offers.
2. The other Cursor offers whose `needs` is null: further calls of four or fewer, right after call 1, in printed order.
3. 'Skip' on the update offer: ask no further Cursor calls and pass none of the Cursor answers, those of call 1 included.
4. A Cursor offer whose `needs` names a list-import: ask it only after the updates are chosen, and only when that import
   is in what will be applied - 'All of them' includes it, and under 'Pick which' it must be picked. Otherwise do not ask
   it ('apply' refuses it).

```ask cursor-offer
Cursor is on this machine, and the <n> servers in <root> are set up for Claude Code only. Set them up for Cursor too?
- 'Set them up for Cursor too (Recommended)' - each server is written to Cursor's mcp.json, as configure's app change would do
- 'Not now' - nothing changes, and update does not ask again for this root
```

When a question's `Set them up` description names servers that move to one browser sign-in, say so with it: those
servers leave the plain `http` route for mcp-remote with its sign-in in the root's `sign-in/mcp-remote-v1/`, shared with
Cursor, and the user signs in once more before the next session starts.

Pass the answer as `--input <the question's id>=<value>`: the id is `cursor-offer:<root>`, the value is the question's
`answers` entry for the label picked (`set` or `declined`). 'Not now' is kept in that root's list and the offer is not
put again; configure's per-server question still adds Cursor at any time. Right after 'Set them up for Cursor too', ask
the questions in `cursorNameQuestions` whose id names a file of that root's servers, four per call - each is a name
Cursor's file already holds as the user's own - and pass each answer as `--input cursor-name:<name>@<file>=<value>`,
the id's part after `cursor-name-` and the value from its `answers`. A name with no answer stays Claude Code only and
the report names it.

## 3. Apply

State what will change - each `current -> offered`, and each new way to pass data as its line says - and, for an MCP
server, that its registration is removed and added again, so the server is briefly unregistered. Then get the steps
for the ids picked (comma-separated), or `all` for 'All of them':

```
node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --steps "<id,id | all | none>" --data "${CLAUDE_PLUGIN_DATA}" [<inputs>]
```

`<inputs>` are the answers: `--input retired-declined=<id>~<scope>,...`, `--input cursor-offer:<root>=set|declined`,
`--input cursor-name:<name>@<file>=replace|keep`. It prints `{ "steps": [{ "ids", "says" }], "notes" }`; repeat each
note. Run one call per step, in order, the Bash `description` its `says`, `<inputs>` on the first call only and
`--no-refresh` on the others:

```
node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --apply "<the step's ids>" --data "${CLAUDE_PLUGIN_DATA}" [<inputs> | --no-refresh]
```

Each removal - a retired plugin or server, a left helper file - is a step of its own, so auto mode judges it alone. A
blocked step is not retried or run another way: say so, run the next, and give the user its line to run as `! <line>`.

Each pin moved, and each new way to pass data, is written to every app its list entry names in the same run: the
list takes the registration as read back, and Cursor's `mcp.json` takes the list. A copy Cursor lacks, or one edited
there by hand, is left as it is and named ('<name>: Cursor's copy was changed by hand - left; run /alfred-tools:fix').
When Cursor's copy of a server changes, the report ends with 'Cursor asks you to approve <names> again - it re-asks
whenever an entry changes': tell the user Cursor will ask.

A `read-guard` offer covers every Claude Code config dir under the home that has this plugin installed (a second
`CLAUDE_CONFIG_DIR` such as `~/.claude-personal` included), not only the one this session runs in. For each other dir
the report prints `note: <dir>: read guard added - it keeps its own plugin data, so an update there may offer a declined
uninstall again`: repeat it in the summary, naming the dir. A `start-timeout` offer covers those dirs too - and every profile under the home for a project-scope or parent-folder server.

When a Cursor offer was taken, the report prints each plan note as `note   <text>` and, for each server moved onto the
shared sign-in, a line `<name>: now the shared sign-in in <root>/sign-in/mcp-remote-v1/ (Cursor added) - sign-in not done yet`:
repeat those lines in the summary to the user, say the route changed from `http` to the shared mcp-remote sign-in and
why (Cursor was added), and say the sign-in is still to do while the line says 'not done yet'. The offer's servers are
fetched in the same run's fetch file, like a pin move.

Run each with the Bash tool's `timeout: 600000`: a plugin update clones its marketplace. `all` is every
offer with a known newer version; an unchecked plugin runs only when its own id is given. Each update is read back: a
plugin from the plugin list, an MCP pin from the file the CLI wrote, a key helper
from its first line and digest, a new way to pass data by its detector run again. The new ways run first - a
registration's, then a file's - and a pin moved after them starts from what they wrote, so both changes stay and the
health check never starts a pin not fetched yet; their lines are fix's own, and one an earlier step already did reads
`already done by an earlier step in this run`. A failed MCP
rewrite puts the old registration back and prints the line that does it by hand if that fails too (`RESTORE BY HAND`):
give it to the user as written.
A key in it shows as `${ALFRED_TOOLS_KEPT}`, never its value: the user puts their key back there. Paste the output verbatim, then report each result as read back. Exit 1 ends on `alfred-tools: N not done - <ids>`: report only those as not done.
On a `RECHECK` line, drop the steps left and go back to step 1 in this same command (once).

A new pin is not in the runtime's cache yet, so an MCP update prints `Fetch next, in the background (...): <file>`. Run,
with the Bash tool's `run_in_background`:

```
node "${CLAUDE_PLUGIN_ROOT}/dist/fetch.mjs" "<file>"
```

<!-- shared:fetch -->

One server at a time, it downloads what the server launches into the runtime's cache and starts it once with no
30-second limit, then prints each server's status. Tell the user to restart only once it reports, and paste its output
verbatim when it finishes; say that a `warn` line changes nothing. When background runs are turned off, run it in the
foreground with `timeout: 600000`, and again if the limit stops it.

<!-- /shared:fetch -->

A first download can take minutes, and the new version's first-run work would otherwise run inside Claude Code's
30-second limit. A session start beside it downloads the same package at the same time (an npx server then fails at
every start with `ENOENT` until `/alfred-tools:fix` repairs it). After a `warn` line the registration is updated, and
its first start downloads the pin and may time out once. End with the restart line when the script prints one (new
servers load on the next session start; `/reload-plugins` for plugins): a key helper runs at each connect, so a run that
only rewrote helpers needs no restart. After it moves alfred-tools itself, tell the user to run update again after the restart.

For each server the report named as `now the shared sign-in ... sign-in not done yet`, and each shared sign-in a
`sign-in-name` or `atlassian-v2` upgrade moved, ask once fetch has reported (two npx starts at once break one); the scope is the offer's
`servers` entry's or the upgrade id's, and fetch's `skip` line names it too:

<!-- shared:sign-in -->

```ask signInNow
Sign in to <name> now?
- 'Sign in now (Recommended)' - opens your browser and waits up to five minutes; the sign-in is kept in the root and serves Claude Code and Cursor
- 'At the next session start' - its first start then opens the browser inside Claude Code's 30-second limit, and /mcp reconnects it after
```

Then, for 'Sign in now', run `node "${CLAUDE_PLUGIN_ROOT}/dist/sign-in.mjs" "<name>" "<scope>"` with the Monitor tool
(that line as `command`, a `description` naming the server, `timeout_ms: 330000`) - and tell the user the browser opens
and the sign-in has five minutes. Each stdout line it prints is an event, at most two:
`<name>: no browser opened - open this link to sign in: <link>` (relay the link at once and send a PushNotification
where the session has one; the client keeps waiting), then `<name>: signed in`, or `<name>: sign-in failed: <why>` (exit
1). Where Monitor is not available, run it with the Bash tool's `run_in_background: true` and `timeout: 330000` and Read
its output file for the link line. The sign-in returns to `http://localhost:<port>/oauth/callback` on the machine
running the client: over SSH, forward that port first with `ssh -L <port>:localhost:<port> <host>` (the port is in the
link's `redirect_uri`), or open the link in a browser on that machine. On a failure say why, and that the user can run
it again or let the first session start open the browser. 'At the next session start': say so, and that `/mcp`
reconnects the server after the browser sign-in.

<!-- /shared:sign-in -->

After a `signed in`, the summary reports that server's sign-in as 'sign-in done' (the report said 'not done yet'); any other answer or a failure keeps 'not done yet'.

A key helper that was edited by hand, or is newer than this plugin, is never rewritten here: the check names it, and
`/alfred-tools:fix` (`helper-stale`) handles it.

A serena bump on Windows needs nothing extra: this plugin does not patch serena's TypeScript launcher (a ruling in
`docs/sources.md`); if symbol tools fail after it, `/alfred-tools:fix` lists what it detects.
