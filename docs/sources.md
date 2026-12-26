# Sources - every external fact, with its URL and the date read

Records dated before 2026-11-14 were made under the plugin's former name and are written here as alfred-tools.

Read on 2026-10-27 (build session) unless a line says otherwise. A line is `CONFIRMED` when the vendor's page matches
the build brief, `CHANGED` when it does not (the catalog follows the page, not the brief), `MEASURED` when it was run
on this machine under an isolated `CLAUDE_CONFIG_DIR` and `HOME`. Registry facts (version, publish time) are the
registry's own answer on the same day. The age gate is 7 days: with today 2026-10-27, a release counts only if
published on or before 2026-10-20.

## Pins - registry state on 2026-10-27

| Package | Registry | Latest | Latest that is 7+ days old (the pin) | Note |
|---|---|---|---|---|
| `serena-agent` | PyPI | 2.1.0 (2026-10-19) | 2.1.0 | `requires_python` `>=3.11,<3.15` |
| `mcp-memory-service` | PyPI | 12.4.0 (2026-10-26) | 12.1.1 (2026-10-16) | 12.2.0 to 12.4.0 are all newer than 7 days |
| `macos-mcp` | PyPI | 0.4.6 (2026-09-08) | 0.4.6 | `requires_python` `>=3.11` |
| `windows-mcp` | PyPI | 0.8.8 (2026-10-10) | 0.8.8 | `requires_python` `>=3.14` |
| `@playwright/mcp` | npm | 0.0.83 (2026-09-28) | 0.0.83 | bin `playwright-mcp`, node `>=18` |
| `appium-mcp` | npm | 1.99.1 (2026-10-27) | 1.97.1 (2026-10-12) | 1.97.2 to 1.99.1 are all newer than 7 days |
| `@upstash/context7-mcp` | npm | 4.4.4 (2026-10-19) | 4.4.4 | bin `context7-mcp` |
| `@sentry/mcp-server` | npm | 0.42.0 (2026-09-25) | 0.42.0 | |
| `ghcr.io/github/github-mcp-server` | GitHub releases | v2.0.3 (2026-10-21) | v2.0.2 (2026-10-08) | project moved to a 2.x major on 2026-10-06 |
| `typescript-language-server` | npm | 6.0.2 (2026-10-09) | 6.0.2 | |
| `typescript` | npm | 7.0.2 (2026-10-26) | - | see 'typescript-lsp' |

Sources: `https://pypi.org/pypi/<package>/json` and `npm view <package> time --json`, read 2026-10-27.

## Pins - refresh on 2026-11-04

`npm run refresh-pins -- --write` moved two package pins, and their cut-off to `2026-11-04T23:59:59Z`. The GitHub
image tag was moved by hand, since the script does not look up Docker tags. With today 2026-11-04, a release counts
only if published on or before 2026-10-28. Every other pin is unchanged.

| Package | Was | Now (published) | Held back by the age gate |
|---|---|---|---|
| `mcp-memory-service` | 12.1.1 | 12.4.0 (2026-10-26) | 12.5.0 (2026-11-03) |
| `appium-mcp` | 1.97.1 | 1.99.1 (2026-10-27) | 1.99.2 (2026-11-01), 1.99.3 (2026-11-04) |
| `ghcr.io/github/github-mcp-server` | v2.0.2 | v2.0.3 (2026-10-21) | v2.1.0 (2026-11-03) |
| `@upstash/context7-mcp` | 4.4.4 | 4.4.4 | 4.5.0 (2026-11-03) |
| `@playwright/mcp` | 0.0.83 | 0.0.83 | 0.0.84 (2026-10-31) |
| `macos-mcp` | 0.4.6 | 0.4.6 | 0.4.7 (2026-11-02) |

- `mcp-memory-service` 12.4.0 - CONFIRMED from the wheel: extra `[sqlite]` exists, console script
  `memory = mcp_memory_service.cli.main:main` with the click command `server`, and `MCP_MEMORY_STORAGE_BACKEND`,
  `MCP_MEMORY_SQLITE_PATH` and `MCP_MEMORY_SQLITE_PRAGMAS` read in `mcp_memory_service/config/storage.py`; `numpy` and
  `sqlite-vec` are still core dependencies; `requires_python` `>=3.10`. The release notes for 12.2.0 to 12.4.0
  (https://github.com/doobidoo/mcp-memory-service/releases) say no migration and no re-embedding, and change no flag
  or default the row sets.
- `appium-mcp` 1.99.1 - CONFIRMED from the npm tarball: README and `dist` both name `SCREENSHOTS_DIR`,
  `PAGE_SOURCES_DIR`, `NO_UI`, `REMOTE_SERVER_URL_ALLOW_REGEX` and `ALLOW_REMOTE_APP_URLS` (now in `dist` too, so the
  setting takes effect at this pin); `engines.node` `>=22`. The release notes for 1.97.2 to 1.99.1
  (https://github.com/appium/appium-mcp/releases) cover iOS simulator internals, a page-source format, embedded-UI
  locators and a `videoScale` fix, with no changed flag or env. MEASURED: `npm audit` at the pin, by the walk's own two
  commands in an empty scratch folder, reports `{info 0, low 1, moderate 24, high 15, critical 0, total 40}` over 1206
  dependencies (was 3 critical and 17 high at 1.97.1).
- `ghcr.io/github/github-mcp-server` v2.0.3 - CONFIRMED:
  `docker manifest inspect ghcr.io/github/github-mcp-server:v2.0.3` succeeds; the release (https://github.com/github/github-mcp-server/releases/tag/v2.0.3) has the same binary asset
  names and changes no flag or tool name (bug fixes, `list_label` cursor pagination, Go 1.27.3).

## Pins - refresh on 2026-11-10

`npm run refresh-pins -- --write` moved four package pins (seven routes), and their cut-off to `2026-11-10T23:59:59Z`.
The GitHub image tag was moved by hand. With today 2026-11-10, a release counts only if published on or before
2026-11-03. Each new release was unpacked and read, never run (npm tarballs, the PyPI wheel, the image's manifest and
config); `serena-agent` 2.1.0, `windows-mcp` 0.8.8, `mcp-memory-service` 12.4.0 and `@sentry/mcp-server` 0.42.0 are
unchanged (every newer release is under 7 days old).

| Package | Was | Now (published) | Held back by the age gate |
|---|---|---|---|
| `@upstash/context7-mcp` | 4.4.4 | 4.5.0 (2026-11-03) | 4.5.1 (2026-11-06), 4.6.0 (2026-11-09) |
| `@playwright/mcp` | 0.0.83 | 0.0.84 (2026-10-31) | 0.0.85 (2026-11-09) |
| `appium-mcp` | 1.99.1 | 1.99.2 (2026-11-01) | 1.99.3 (2026-11-04) |
| `macos-mcp` | 0.4.6 | 0.4.7 (2026-11-02) | - |
| `ghcr.io/github/github-mcp-server` | v2.0.3 | v2.1.0 (2026-11-03) | - |
| `mcp-memory-service` | 12.4.0 | 12.4.0 | 12.5.0 and newer (12.7.0 2026-11-07) |
| `@sentry/mcp-server` | 0.42.0 | 0.42.0 | two releases, 0.49.0 (2026-11-07) the newest |
| `mcp-remote` (added 2026-11-12 for 0.4.0's bridge route) | - | 0.16.0 (2026-11-02) | 0.16.1 (2026-11-05) to 0.16.6 (2026-11-11) |

- `@upstash/context7-mcp` 4.5.0 - CONFIRMED from the tarball: `--api-key <key>` (`dist/index.js:52`), stdio the
  default, tools `query-docs` and `resolve-library-id` unchanged. New: an unfilled `${CONTEXT7_API_KEY}` placeholder now
  counts as no key (`dist/index.js:675-679`; before, it was sent and every call returned 401), and an opt-in
  `--research-preview`. Release notes:
  https://github.com/upstash/context7/releases/tag/%40upstash/context7-mcp%404.5.0 ('The HTTP transport is unchanged').
- `@playwright/mcp` 0.0.84 (bundles playwright-core 1.65.0-alpha-2026-10-30) - CONFIRMED from the tarball:
  `--browser` (chrome, firefox, webkit, msedge), `--no-webmcp`, `--user-data-dir`, `--output-dir`, `--executable-path`
  as documented; a relative `--user-data-dir` and `--output-dir` still resolve with `path.resolve` against the process
  cwd (`lib/coreBundle.js`, same code as 0.0.83); the 83 `browser_*` tool names are the same, `browser_run_code_unsafe`
  included. Two new opt-in flags, `--ignore-roots` and `--redact-url-params`. Release notes:
  https://github.com/microsoft/playwright-mcp/releases/tag/v0.0.84.
- `appium-mcp` 1.99.2 - CONFIRMED from the tarball: the only code change is the telemetry import order ('format for
  node 22'); `NO_UI`, `ALLOW_REMOTE_APP_URLS`, `REMOTE_SERVER_URL_ALLOW_REGEX`, `SCREENSHOTS_DIR` (relative from the
  cwd) and `PAGE_SOURCES_DIR` in the README and `dist`; `ANDROID_HOME` and `JAVA_HOME` are read by its dependency
  appium-adb (`build/lib/utils/helpers/sdk.js`), not by appium-mcp's own `dist`; `engines.node` `>=22`. MEASURED:
  `npm audit` at the pin, by the walk's two commands in an empty scratch folder (npm 11.6.1), reports
  `{info 0, low 1, moderate 23, high 15, critical 0, total 39}` over 1181 dependencies; 1.99.1 re-measured the same day
  gives the same, so the drop from 40 is the registry's transitive releases, not 1.99.2. Release notes:
  https://github.com/appium/appium-mcp/releases/tag/v1.99.2.
- `macos-mcp` 0.4.7 - CONFIRMED from the wheel (sha256 matches PyPI): console script `macos-mcp`, `serve` (a bare
  `macos-mcp` now runs it too), `ANONYMIZED_TELEMETRY` read at `__main__.py:152`, `requires_python` `>=3.11`, resolvable
  on Python 3.13 (`uv pip compile`, wheels only); tools App, Shell, Snapshot, Click, Type, Scroll, Move, Shortcut, Wait,
  Scrape, Desktop, Notification - the same 12 as 0.4.6; no `--exclude-tools` flag. Fixes only:
  https://github.com/CursorTouch/MacOS-MCP/compare/v0.4.6...v0.4.7.
- `ghcr.io/github/github-mcp-server` v2.1.0 - CONFIRMED: `docker manifest inspect` finds it (linux/amd64 and arm64);
  the image config keeps Entrypoint `/server/github-mcp-server`, Cmd `stdio`; `GITHUB_PERSONAL_ACCESS_TOKEN` is still
  the variable (`cmd/github-mcp-server/main.go`); the release asset names are unchanged; the two new issue-artifact
  tools sit behind a feature flag that is off by default. Release notes:
  https://github.com/github/github-mcp-server/releases/tag/v2.1.0.
- The `playwright-webmcp` fix compared a registration's pin against the catalog's pin as 'the version whose README
  documents --no-webmcp', so this move would have blocked every registration still on 0.0.83. Its floor is now the
  fixed 0.0.83 (`scripts/fixes/registration.js` `NO_WEBMCP_SINCE`).

## Pins - refresh on 2026-11-12

`npm run refresh-pins -- --write` moved two package pins, and their cut-off to `2026-11-11T23:59:59Z`. With today
2026-11-12, a release counts only if published on or before 2026-11-05. Each new release was unpacked and read, never
run (the npm tarball, the PyPI wheel, against the old pin's); every other pin is unchanged, each newer release under 7
days old.

| Package | Was | Now (published) | Held back by the age gate |
|---|---|---|---|
| `mcp-memory-service` | 12.4.0 | 12.5.0 (2026-11-03) | 12.8.0 (2026-11-11) and two more |
| `appium-mcp` | 1.99.2 | 1.99.3 (2026-11-04) | - |
| `@upstash/context7-mcp` | 4.5.0 | 4.5.0 | 4.6.0 (2026-11-10) and one more |
| `@playwright/mcp` | 0.0.84 | 0.0.84 | 0.0.85 (2026-11-09) |
| `@sentry/mcp-server` | 0.42.0 | 0.42.0 | 0.49.0 (2026-11-07) and one more |
| `mcp-remote` | 0.16.0 | 0.16.0 | 0.16.6 (2026-11-11) and five more |

- `mcp-memory-service` 12.5.0 - CONFIRMED from the wheel (sha256 `458f8901...` as PyPI lists it): console script
  `memory = mcp_memory_service.cli.main:main`, the click command `server` with the same options as 12.4.0, extra
  `[sqlite]`, `numpy` and `sqlite-vec` still core, and `MCP_MEMORY_STORAGE_BACKEND` and `MCP_MEMORY_SQLITE_PRAGMAS` read
  in `config/storage.py`. CHANGED: `requires_python` is now `>=3.11` (was `>=3.10`); the row runs Python 3.13. Two new
  migrations, both additive: `020_add_belief_embedding.sql` (`ALTER TABLE beliefs ADD COLUMN embedding BLOB DEFAULT
  NULL` and an index, with a rollback file) and `021_add_superseded_at.sql` (`ALTER TABLE memories ADD COLUMN
  superseded_at REAL`); no memory is re-embedded, and belief dedup is a dry run unless `MCP_BELIEF_DEDUP_APPLY=true`,
  which the row does not set. Release notes: https://github.com/doobidoo/mcp-memory-service/releases/tag/v12.5.0.
- `appium-mcp` 1.99.3 - CONFIRMED from the tarball, diffed against 1.99.2: one fix, an escaped quote in the locator
  uniqueness check (`src/locators/locator-generation.ts`, #606), and `@opentelemetry/*` `^0.223.0` -> `^0.300.0`; no
  flag, env or engine change (`engines.node` `>=22`); `NO_UI`, `ALLOW_REMOTE_APP_URLS` and
  `REMOTE_SERVER_URL_ALLOW_REGEX` still read in `dist`. MEASURED: `npm audit` at the pin, by the walk's two commands in an
  empty scratch folder, reports `{info 0, low 1, moderate 23, high 15, critical 0, total 39}` over 1177 dependencies.
  Release notes: https://github.com/appium/appium-mcp/releases/tag/v1.99.3.

## Pins - refresh on 2026-11-19

Moved by hand in the 2026-11-19 tools audit (`npm run refresh-pins` was not run): each pin to the newest release at
least 7 x 24 hours old, the script's own gate (`scripts/catalog/registry.ts`), its cut-off to `2026-11-19T23:59:59Z` as
the script would set it. `@upstash/context7-mcp` 4.7.0 (2026-11-12T09:04Z) and `windows-mcp` 0.8.9 (10:48Z) clear that
gate at those times on 2026-11-19, and were written in after 10:48Z. Release times are
the registries' own (`npm view <package> time --json`, `https://pypi.org/pypi/<package>/json`), read 2026-11-19. Each
new release was unpacked and read beside the old pin's, never run, and OSV (`https://api.osv.dev/v1/query`) knows no
vulnerability at any new pin.

| Package | Was | Now (published) | Held back by the age gate |
|---|---|---|---|
| `@upstash/context7-mcp` | 4.5.0 | 4.7.0 (2026-11-12) | 4.7.1 (2026-11-16) to 4.7.3 (2026-11-17) |
| `@playwright/mcp` | 0.0.84 | 0.0.85 (2026-11-09) | 0.0.86 (2026-11-18) |
| `@sentry/mcp-server` | 0.42.0 | 0.49.0 (2026-11-07) | 0.50.0 (2026-11-18) |
| `mcp-remote` | 0.16.0 | 0.16.6 (2026-11-11) | 0.16.7 (2026-11-19) |
| `mcp-memory-service` | 12.5.0 | 12.8.0 (2026-11-10) | 12.9.0 (2026-11-13) to 12.11.0 (2026-11-16) |
| `windows-mcp` | 0.8.8 | 0.8.9 (2026-11-12) | - |

Unchanged: `serena-agent` 2.1.0, `macos-mcp` 0.4.7 and `appium-mcp` 1.99.3 are the newest releases;
`ghcr.io/github/github-mcp-server` v2.2.0 (2026-11-16) is under the gate, so the image stays at v2.1.0.

- `@upstash/context7-mcp` 4.7.0 - CONFIRMED from the tarball, against 4.5.0: `--api-key` and `CONTEXT7_API_KEY` are
  still read in `dist/index.js` (:53, :70), and the tools `query-docs` and `resolve-library-id` are unchanged. New
  are the tools `query-code` and `get-upgrade-guide` (4.6.0) and a `page` argument (4.7.0), all an opt-in research
  preview the row does not turn on. Bin, `engines` and publisher are unchanged. `npm audit` at the pin: 1 moderate,
  0 high, over 104 dependencies. Release notes:
  https://github.com/upstash/context7/releases (4.5.1, 4.6.0, 4.7.0).
- `@playwright/mcp` 0.0.85 - CONFIRMED from the tarball: the README still documents `--browser`, `--no-webmcp`,
  `--user-data-dir`, `--output-dir`, `--executable-path` and `browser_run_code_unsafe`, with the same `browser_*` names
  as 0.0.84's; bin and `engines` unchanged. The release notes say 'CLI and environment paths remain relative to the
  working directory' (only config-file paths changed). `npm audit`: 0
  over 3 dependencies. https://github.com/microsoft/playwright-mcp/releases/tag/v0.0.85.
- `@sentry/mcp-server` 0.49.0 - read from the tarball: the package now comes from `getsentry/toolkit` and ships one
  bundled file, bin `sentry-mcp` -> `dist/sentry-mcp.cjs`, `engines.node` `>=22.15`, published by sentry-bot as
  before. CHANGED: the stdio variable is `SENTRY_AUTH_TOKEN`; `SENTRY_ACCESS_TOKEN` and `--access-token` are still
  read as deprecated aliases (`dist/sentry-mcp.cjs:3172-3176`; the README at https://github.com/getsentry/sentry-mcp:
  'still work but are deprecated: they act as `SENTRY_AUTH_TOKEN` and print a warning on stderr'). The row keeps
  `SENTRY_ACCESS_TOKEN`, the key's name in `.mcps-secrets` and in the registrations already written; moving to the
  new name needs a change that rewrites old registrations, and is open. `npm audit`: 0 (0.42.0 had 2 high via
  `@modelcontextprotocol/sdk`).
  Release notes: https://github.com/getsentry/sentry-mcp/releases (cli@0.46.0 to cli@0.49.0).
- `mcp-remote` 0.16.6 - CONFIRMED from the tarball: the bins `mcp-remote` and `mcp-remote-client` are unchanged, and
  everything `scripts/sign-in` reads is still in `dist` - the stderr lines 'Please authorize this client by
  visiting:', 'Could not open a browser automatically' and 'Browser opened automatically', `MCP_REMOTE_CONFIG_DIR`,
  `http-only`, `--auth-timeout` and the `/oauth/callback` redirect on 127.0.0.1. The commits between
  (https://github.com/punkpeye/mcp-remote/compare/v0.16.0...v0.16.6) are fixes, among them 'require https for the
  device grant (CVE-2026-108716), and keep credentials from following a redirect to another origin'. `npm audit`: 0
  over 81 dependencies. A real sign-in (matrix `sign-in`) stays NOT RUN.
- `mcp-memory-service` 12.8.0 - CONFIRMED from the wheel (sha256 `1671922f...` as PyPI lists it): console script
  `memory` and the click command `server` with the same parameters, extra `[sqlite]`, `Requires-Python` `>=3.11`;
  `MCP_MEMORY_STORAGE_BACKEND`, `MCP_MEMORY_SQLITE_PATH` and `MCP_MEMORY_SQLITE_PRAGMAS` still read; the ONNX model from
  the same `chroma-onnx-models` URL. One new migration, additive: `022_add_ontology_entries.sql` (a new table, with a
  rollback file). A changed default the row does not set: `MCP_TYPED_EDGES_ENABLED` is now `false`. Release notes:
  https://github.com/doobidoo/mcp-memory-service/releases (v12.6.0 to v12.8.0).
- `windows-mcp` 0.8.9 - CONFIRMED from the wheel (sha256 `e90e5b02...`): console script `windows-mcp`,
  `--exclude-tools` and `WINDOWS_MCP_EXCLUDE_TOOLS`, `ANONYMIZED_TELEMETRY`, `App`'s `launch_executable`,
  `Requires-Python` `>=3.14`; the tool names are 0.8.8's. The release adds 'Recover the control overlay after a missed
  ack timeout' (#606, https://github.com/CursorTouch/Windows-MCP/releases); the 0.9.0 pin's source confirms it -
  'windows-mcp 0.9.0 - the overlay recovers' below.

## Pins - refresh on 2026-12-08

Moved in the 2026-12-08 tools audit by `npm run refresh-pins`, the script's own gate (a release at least 7 x 24 hours
old, `scripts/catalog/registry.ts`), each moved route's cut-off to `2026-12-08T23:59:59Z` as the script sets it. The
GitHub image tag was moved by hand: the script reads no Docker tag. Release times are the registries' own
(`https://registry.npmjs.org/<package>`, `https://pypi.org/pypi/<package>/json`,
`https://api.github.com/repos/github/github-mcp-server/releases`), read 2026-12-08. Each new release was unpacked and
read beside the old pin's, never run. OSV (`https://api.osv.dev/v1/query`) knows no vulnerability at any new pin, nor
at the old ones.

| Package | Was | Now (published) | Held back by the age gate |
|---|---|---|---|
| `mcp-memory-service` | 12.8.0 | 13.1.0 (2026-11-27) | 13.2.0 (2026-12-01) to 13.2.2 (2026-12-04) |
| `@upstash/context7-mcp` | 4.7.0 | 4.9.2 (2026-12-01) | 4.9.3 (2026-12-03) to 4.9.7 (2026-12-07) |
| `@playwright/mcp` | 0.0.85 | 0.0.86 (2026-11-18) | - |
| `appium-mcp` | 1.99.3 | 2.1.3 (2026-12-01) | 2.1.4 (2026-12-02), 2.1.5 (2026-12-07) |
| `windows-mcp` | 0.8.9 | 0.9.0 (2026-11-22) | 0.9.1 (2026-12-02) |
| `@sentry/mcp-server` | 0.49.0 | 0.51.0 (2026-11-24) | 4.0.0 (2026-12-04) to 4.7.0 (2026-12-07) |
| `mcp-remote` | 0.16.6 | 0.17.2 (2026-11-28) | 0.17.3 (2026-12-03) to 0.18.0 (2026-12-07) |
| `ghcr.io/github/github-mcp-server` | v2.1.0 | v2.3.0 (2026-11-24) | - |

Unchanged: `serena-agent` 2.1.0 and `macos-mcp` 0.4.7 are the newest releases.

- `mcp-memory-service` 13.1.0 - CONFIRMED from the wheel (`mcp_memory_service-13.1.0-py3-none-any.whl`, sha256
  `8ff39166...` as PyPI lists it): console script `memory` and the click command `server`, whose `--http` is still an
  opt-in flag; extra `[sqlite]`, `Requires-Python` `>=3.11`; `MCP_MEMORY_STORAGE_BACKEND`, `MCP_MEMORY_SQLITE_PATH`,
  `MCP_MEMORY_SQLITE_PRAGMAS` and `MCP_MEMORY_ONNX_ALLOW_DOWNLOAD` still read; the ONNX model from the same
  `chroma-onnx-models` URL. 13.0.0 is a major release: five tools were renamed to the `memory_*` prefix with no alias
  (`commit_session_legacy`, `get_bootstrap_profile`, `get_onboarding_guide`, `get_quarantined_memories`,
  `unquarantine_memory`); this plugin names none of them. One new migration, `023_add_secondary_forwarded.sql` (a table
  for the hybrid hub, a backend the row does not use). 13.2.1 fixes a DNS-rebinding hole in the HTTP entry point
  (`--http`), which the row does not start. Release notes: https://github.com/doobidoo/mcp-memory-service/releases
  (v12.9.0 to v13.1.0). MEASURED 2026-12-08, in a scratch folder with its own uv cache, model cache and data path,
  never on real data: a database 12.8.0 made and wrote (schema 22) opened by 13.1.0 migrates to 23 at the first start,
  keeps its memory, and `memory server` answers `initialize` with 28 tools; opened by 12.8.0 again it reads the same
  memory, and 12.8.0's `memory check-db` reports the schema healthy - its runner applies only the migrations it ships
  and skips 023's row. 13.1.0 ships `rollback/023_add_secondary_forwarded.down.sql` (drops the table and its index);
  no `memory` command runs it, and going back to 12.8.0 does not need it.
- `@upstash/context7-mcp` 4.9.2 - CONFIRMED from the tarball: bin `context7-mcp`, `engines.node` `>=20.18.1`;
  `--api-key` and `CONTEXT7_API_KEY` are still read (`dist/index.js:707`), and an unexpanded `${CONTEXT7_API_KEY}` still
  prints 'Running without an API key' (`:710`). 4.8.0 moved the library version from the library ID to a `version`
  input of `query-docs`. `npm audit` at the pin: 0 (4.7.0 had 1 moderate), over 104 dependencies. From 4.9.4 (held
  back) a stdio server marks its tools `anthropic/alwaysLoad`; the hosted server already does (read 2026-12-08: a
  `tools/list` gives `resolve-library-id` and `query-docs` `_meta` `{"anthropic/alwaysLoad":true}`, and `initialize`
  gives 1,761 characters of server instructions). Release notes: https://github.com/upstash/context7/releases.
- `@playwright/mcp` 0.0.86 - CONFIRMED from the tarball: the README still documents `--browser`, `--no-webmcp`,
  `--user-data-dir`, `--output-dir`, `--executable-path` and `browser_run_code_unsafe`, with the same `browser_*` names
  as 0.0.85's; bin `playwright-mcp`, `engines.node` `>=20`. New are the extension-only `--session-name` and
  `--session-color`, which the row does not pass. `npm audit`: 0 over 3 dependencies.
  https://github.com/microsoft/playwright-mcp/releases/tag/v0.0.86.
- `appium-mcp` 2.1.3 - CONFIRMED from the tarball: bin `appium-mcp`; `NO_UI`, `ALLOW_REMOTE_APP_URLS`,
  `REMOTE_SERVER_URL_ALLOW_REGEX`, `SCREENSHOTS_DIR` and `PAGE_SOURCES_DIR` are still read in `dist`. 2.0.0 is a major
  release: WebDriver 10 and `engines.node` `>=22.23.4 <23 || >=24.22.1 <25 || >=26.12.1`
  (https://github.com/appium/appium-mcp/releases/tag/v2.0.0). This plugin's floor (Node 22.18 since 2026-12-26) is below
  that on each line: on 26.0.0 npm prints `EBADENGINE` and the server still starts (measured 2026-12-22). `npm audit`
  at the cut-off: 6 high, all through one advisory (`ws`, GHSA-37g9-w4hg-h9qr), 0 critical, over 1092 dependencies.
  1.99.3 at its own cut-off had 1 critical (`cross-spawn`, GHSA-ghv9-86vm-4v8m, command injection on Windows) and 20
  high over 1177.
- `windows-mcp` 0.9.0 - CONFIRMED from the wheel (sha256 `f9e464e2...`): console script `windows-mcp`, `serve`,
  `--exclude-tools` and `WINDOWS_MCP_EXCLUDE_TOOLS`, `ANONYMIZED_TELEMETRY` (`false` still skips its analytics), `App`'s
  `launch_executable`, `Requires-Python` `>=3.14`; the tool names are 0.8.9's. The one change is a snapshot fix
  (#615, https://github.com/CursorTouch/Windows-MCP/releases/tag/v0.9.0).
- `@sentry/mcp-server` 0.51.0 - CONFIRMED from the tarball: bin `sentry-mcp` -> `dist/sentry-mcp.cjs`, `engines.node`
  `>=22.15`, published by sentry-bot; `SENTRY_AUTH_TOKEN` is read, and `SENTRY_ACCESS_TOKEN` is still a deprecated alias
  (`dist/sentry-mcp.cjs:3169-3170`). `npm audit`: 0. The 4.x releases (4.0.0, 2026-12-04, onward) are under the gate;
  read them before the next move.
- `mcp-remote` 0.17.2 - CONFIRMED from the tarball: the bins `mcp-remote` and `mcp-remote-client` are unchanged, and
  everything `scripts/sign-in` and `mcp-bridge.js` rely on is still in `dist`: the stderr lines 'Please authorize this
  client by visiting:', 'Could not open a browser automatically' and 'Browser opened automatically',
  `MCP_REMOTE_CONFIG_DIR`, the `mcp-remote-v1` folder (`CONFIG_STORE_VERSION = 1`), `http-only`, `--auth-timeout`, the
  `/oauth/callback` redirect, and the `${NAME}` expansion of a header from the environment. 0.17.0 adds
  `--authorization-server` and `--skip-issuer-metadata-validation`, which the routes do not pass. `npm audit`: 0 over
  81 dependencies. A real sign-in (matrix `sign-in`) stays NOT RUN.
- `ghcr.io/github/github-mcp-server` v2.3.0 - CONFIRMED: the tag answers on ghcr.io (linux/amd64 and arm64), and the
  image config keeps Entrypoint `/server/github-mcp-server`, Cmd `stdio`; `GITHUB_PERSONAL_ACCESS_TOKEN` is still the
  variable (`cmd/github-mcp-server/main.go:70`, at the tag). The v2.2.0 and v2.3.0 notes name no change to `stdio` or
  the variable (https://github.com/github/github-mcp-server/releases). The binary fallback stays unpinned, as before.
- Sentry MCP 0.51.0 and github-mcp-server v2.3.0 answer `initialize` with a placeholder token - MEASURED 2026-12-10
  (matrix `starts`: Sentry on Windows, github on macOS): neither checks the token's value before it answers. So the `starts` cases run
  with a placeholder where the shell sets no real token; a tool call with it stays unmeasured.

## GitHub MCP server - github/github-mcp-server

- Remote URL `https://api.githubcopilot.com/mcp/` - CONFIRMED. README (https://github.com/github/github-mcp-server).
  The install guide writes it without the trailing slash.
- Bearer PAT header `Authorization: Bearer <PAT>` - CONFIRMED. Claude Code MCP docs
  (https://code.claude.com/docs/en/mcp): `claude mcp add --transport http github https://api.githubcopilot.com/mcp/ --header "Authorization: Bearer YOUR_GITHUB_PAT"`; fine-grained PAT advised.
- Docker route - CONFIRMED. README: `docker run -i --rm -e GITHUB_PERSONAL_ACCESS_TOKEN ghcr.io/github/github-mcp-server`.
  Claude Code guide (https://github.com/github/github-mcp-server/blob/main/docs/installation-guides/install-claude.md):
  `claude mcp add github -e GITHUB_PERSONAL_ACCESS_TOKEN=... -- docker run -i --rm -e GITHUB_PERSONAL_ACCESS_TOKEN ghcr.io/github/github-mcp-server`.
  Version tags are published by the Docker workflow (README); the tag names on ghcr.io were not listed by the page, so
  the catalog uses the release tag `v2.0.2` and the install check is `docker manifest inspect` (step 12, NOT RUN if
  Docker has no network).
- Release binary - CONFIRMED. Release v2.0.3 assets are `github-mcp-server_{Darwin,Linux,Windows}_{arm64,x86_64,i386}`
  (.tar.gz, .zip on Windows) plus a checksums file; stdio form `github-mcp-server stdio` (install guide JSON:
  `{"command":"github-mcp-server","args":["stdio"],"env":{"GITHUB_PERSONAL_ACCESS_TOKEN":"..."}}`).
- OAuth: the README documents OAuth for the remote server; the guide shows an OAuth form only for the local Docker
  route (`GITHUB_OAUTH_CALLBACK_PORT`). The catalog's remote route uses the `${GITHUB_PERSONAL_ACCESS_TOKEN}` bearer
  form (no token in any file), the vendor's documented Claude Code form.
- Latest release v2.0.3 published 2026-10-21T09:52:29Z (`gh release list -R github/github-mcp-server`): 6 days old, so
  the age gate holds the pin at v2.0.2 (2026-10-08). Moved to v2.0.3 on 2026-11-04 (see 'Pins - refresh on 2026-11-04').

## GitLab - hosted MCP server

- Endpoint `https://<host>/api/v4/mcp` (gitlab.com or a self-managed host) - CONFIRMED.
  https://docs.gitlab.com/user/model_context_protocol/mcp_server/ (the older `/user/gitlab_duo/...` path redirects).
- OAuth 2.0 Dynamic Client Registration - CONFIRMED; an admin can turn DCR off, then a pre-registered OAuth app is
  needed. A fine-grained PAT with the MCP resource and Execute permission also works (legacy tokens are rejected).
- The token header - read 2026-11-11, https://docs.gitlab.com/user/gitlab_duo/model_context_protocol/mcp_server/: the
  server accepts an OAuth token with the `mcp` scope, or 'A fine-grained personal access token with the MCP tool
  resource and the Execute permission'; legacy, project and group access tokens get `403 insufficient_scope`. The page
  does not state the header form.
  - Reported from a user's session, 2026-11-11, on a self-managed GitLab 19.5.3: `Authorization: Bearer <fine-grained
    token>` got HTTP 200 from 'Official GitLab MCP Server'; an unauthenticated call got 401 with
    `WWW-Authenticate: Bearer scope="mcp"`.
  - MEASURED 2026-11-11 on gitlab.com, `POST /api/v4/mcp` with no token: `HTTP/2 401` and `www-authenticate: Bearer
    realm="GitLab", scope="mcp", resource_metadata="https://gitlab.com/.well-known/oauth-protected-resource/api/v4/mcp"`.
  - So the catalog's remote route takes a key, `Bearer` with a fine-grained token, through the helper (0.3.0), with
    OAuth as the second way in.
- Version and tier: HTTP transport from GitLab 18.6; generally available in 19.5; Free tier since 19.2. A self-managed
  instance needs an administrator to allow MCP access at instance level. No feature flag.
- Claude Code form documented: `claude mcp add -s user --transport http GitLab https://<host>/api/v4/mcp`. The page warns
  a `local` entry with the same name wins over a `user` one.
- No local server from GitLab is documented - CONFIRMED (route is remote only).

## Atlassian - Rovo MCP server

- Endpoint - CHANGED. The brief's `https://mcp.atlassian.com/v1/...` is superseded: `https://mcp.atlassian.com/v2/mcp`
  is the recommended endpoint; `/v1/mcp` and `/v1/mcp/authv2` are 'still supported'. The `/v1/sse` endpoint stopped
  being supported after 2026-06-30. https://github.com/atlassian/atlassian-mcp-server and
  https://support.atlassian.com/atlassian-rovo-mcp-server/docs/getting-started-with-the-atlassian-remote-mcp-server/.
  Catalog: `https://mcp.atlassian.com/v2/mcp`.
- v1's end - read 2026-12-09, the same support page: 'On March 1, 2027 any existing utilization of v1 will automatically
  start to expose and utilize v2 tools. Any incompatible clients will need to clear cached `clientIds` or `.well-known`
  credentials to support continued authentication.' The README: 'v2 is now the recommended version. New setups should
  use `https://mcp.atlassian.com/v2/mcp`'. Neither page says anything about how an app is named beside the user on what
  it writes. So the `atlassian-v2` upgrade (0.13.2) moves a v1 entry to v2 (`scripts/fix/atlassian-v2.ts`).
- Claude Code form (both pages): `claude mcp add --transport http atlassian https://mcp.atlassian.com/v2/mcp`, then
  `/mcp` for OAuth. CONFIRMED (OAuth route).
- API token - read 2026-11-11,
  https://support.atlassian.com/atlassian-rovo-mcp-server/docs/configuring-authentication-via-api-token: the endpoint
  `https://mcp.atlassian.com/v2/mcp` serves both methods; a personal API token is sent as `Authorization: Basic
  <base64(email:api_token)>`, a service-account key as `Bearer <api_key>`; an org admin must enable API-token
  authentication; 'Some MCP tools may not be available when you use authentication via API token.' So the catalog's
  remote route takes a key, `Basic` with the value `email:api_token` (0.3.0), with OAuth as the second way in.
- The Claude Code MCP page has no Atlassian example.

## Sentry

- Remote `https://mcp.sentry.dev/mcp` (OAuth) - CONFIRMED. https://mcp.sentry.dev/ (docs.sentry.io/product/sentry-mcp/
  redirects there) and https://code.claude.com/docs/en/mcp: `claude mcp add --transport http sentry https://mcp.sentry.dev/mcp`, then `/mcp`.
  The remote also accepts `/mcp/{organizationSlug}/{projectSlug}`.
- Local stdio - CONFIRMED. https://github.com/getsentry/sentry-mcp: `npx @sentry/mcp-server@latest --access-token=...`;
  flags `--access-token`, `--host` (hostname only), `--insecure-http`, `--skills`, `--disable-skills`; env
  `SENTRY_ACCESS_TOKEN`, `SENTRY_HOST` (names from a page summary, not a direct quote). The catalog registered
  `npx -y @sentry/mcp-server@0.42.0` with `SENTRY_ACCESS_TOKEN=${SENTRY_ACCESS_TOKEN}` until 0.7.0 (today's pin: the
  'Pins' sections; today's variable: 'Sentry MCP server - SENTRY_AUTH_TOKEN').
- The hosted key - read 2026-11-10, https://github.com/getsentry/sentry-mcp (README): the hosted server takes
  `"Authorization": "Sentry-Bearer ${SENTRY_ACCESS_TOKEN}"` beside OAuth - 'Sentry-Bearer is intentionally separate from
  Bearer: Bearer is reserved for MCP OAuth access tokens'. So the hosted route's helper block uses the scheme
  `Sentry-Bearer` (0.2.0, D5), and 'Sign in with OAuth' stays its no-key choice. The hosted URL takes `?skills=` and
  `?disable-skills=` queries.
- The stdio variable - same README, same date: the stdio server now reads `SENTRY_AUTH_TOKEN`; `--access-token` /
  `SENTRY_ACCESS_TOKEN` 'still work but are deprecated'. The catalog's pin 0.42.0 kept `SENTRY_ACCESS_TOKEN`, the
  server's contract at that version (D9: the server's own variable keeps its name); since 0.7.0 the local route passes
  `SENTRY_AUTH_TOKEN`, which every pin from 0.48.0 reads ('Sentry MCP server - SENTRY_AUTH_TOKEN').
- Scoping by path (0.4.0's bridge, F1) - read 2026-11-11, https://mcp.sentry.dev/ and https://github.com/getsentry/sentry-mcp
  (README): the hosted server takes `/mcp/{organizationSlug}` and `/mcp/{organizationSlug}/{projectSlug}`, also under
  `/sse`; no header names the organization. The key goes in `Authorization: Sentry-Bearer <token>`. The page: 'Scoping
  to a project is recommended when possible'. So a per-project organization has to be in the URL, which
  `headersHelper` cannot change.
- The names (F5) - read 2026-11-11, https://docs.sentry.io/cli/configuration/: sentry-cli's own names for the
  organization and project are `SENTRY_ORG` and `SENTRY_PROJECT`. The bridge route uses them as its default names.
- A key at connect (F6) - MEASURED 2026-11-11 and again 2026-11-12 with curl (a JSON-RPC `initialize`, protocol
  `2025-06-18`, `Accept: application/json, text/event-stream`): with no `Authorization` header, `initialize` gets HTTP
  401 at `/mcp/sentry` and at an organization that does not exist; with the made-up header `Sentry-Bearer
  pt-invalid-token-000` both answer 200; a `tools/call` of `whoami` then answers HTTP 200 with `isError: true` and
  '**Authorization Expired** - Sentry rejected the stored access token for this session. Please re-authorize to
  continue.' (2026-11-11 also measured `/mcp` and a project that does not exist: the same.) So a wrong key or slug
  never reaches mcp-remote as a 401 and opens no browser; it shows at the first tool call. The README agrees: 'With
  `Sentry-Bearer`, the worker does not store, validate, exchange, or refresh the upstream token'.

## Context7 - upstash/context7

- Remote `https://mcp.context7.com/mcp` - CONFIRMED.
- Header - CHANGED. The docs use `Authorization: Bearer YOUR_API_KEY`, not `Context7-API-Key`
  (https://context7.com/docs/resources/all-clients, README https://github.com/upstash/context7:
  'pass your API key via the `Authorization: Bearer YOUR_API_KEY` header'). The old `Context7-API-Key` header could not
  be re-confirmed, so the catalog follows the page. The key is recommended, not required (README: 'API Key
  Recommended ... higher rate limits'; the API guide says no key means low rate limits).
- Local `npx -y @upstash/context7-mcp --api-key YOUR_API_KEY` - CONFIRMED (flag). CORRECTED 2026-11-10: the README
  also documents a `CONTEXT7_API_KEY` environment variable (`--api-key` takes precedence) - read in the 4.5.0 tarball,
  and already in 4.4.4's README. The local row registered the key as an arg built from `${CONTEXT7_API_KEY}` until 0.7.0;
  since then it passes it in the environment ('context7 - the key in the environment').

## Claude Code - alwaysLoad, and context7's marked tools (read and measured 2026-12-08, Claude Code docs, context7 hosted 4.9.8)

- **The server field** (https://code.claude.com/docs/en/mcp, 'Defer a server's tools', read 2026-12-08): 'To keep all of a
  server's tools behind tool search, set `"alwaysLoad": false` in that server's entry in your MCP configuration. That
  includes tools that the server's author has marked to load upfront. If you leave `alwaysLoad` out, those marked tools
  load upfront. Requires Claude Code v2.1.287 or later.' The same page: 'The `alwaysLoad` field is available on all
  server types' ('Exempt a server from deferral'), and `true` makes startup wait for the server's tools.
- **The tool mark** (same page, 'Mark a tool to load upfront or stay deferred'): a tool sets `"anthropic/alwaysLoad": true`
  in its `_meta`; `true` 'loads upfront'.
- **context7's hosted server marks both tools** (measured 2026-12-08, `tools/list` against `https://mcp.context7.com/mcp`,
  server version 4.9.8): `resolve-library-id` (1,864 characters of description) and `query-docs` (1,055) each carry
  `_meta` `{ "anthropic/alwaysLoad": true, "antigravity/alwaysLoad": true }`.
- **Its npm package does not** (read from the `@upstash/context7-mcp@4.9.2` tarball, 2026-12-08): no `alwaysLoad` and no tool
  `_meta` in `dist`. The default there is already deferred, so only the hosted route carries `"alwaysLoad": false`
  (`catalog/tools.json`, 0.11.0; the audit's text said hosted and local).
- **`claude mcp add-json` keeps the field** (measured 2026-12-08, Claude Code 2.1.339, a throwaway `HOME` and
  `CLAUDE_CONFIG_DIR`): `add-json -s project context7 '{"type":"http","url":"https://mcp.context7.com/mcp","alwaysLoad":false}'`
  printed `Added http MCP server context7 to project config`, exit 0, and `.mcp.json` holds `"alwaysLoad": false` as given.
- **Cursor never gets it:** Cursor's and Grok Build's MCP pages, read the same day, name no such field, so the Cursor
  write leaves it out of every entry (`forCursor`, `scripts/cursor/cursor-mcp.ts`).
- The 0.11.0 `context7-always-load` row adds the field to an installed hosted registration that lacks it, and leaves one
  that holds it, either value.

## Claude Code - MCP registration (`claude mcp`) and `.mcp.json`

- `claude mcp add-json <name> '<json>' [-s local|project|user]`, `remove <name> [-s <scope>]`, `get <name>` - CONFIRMED.
  https://code.claude.com/docs/en/mcp (scope default `local`). MEASURED on Claude Code 2.1.311: `add-json` prints
  `Added stdio MCP server <name> to <scope> config`; `-s project` writes `<project>/.mcp.json`.
- Where the scopes are stored - MEASURED with `CLAUDE_CONFIG_DIR` set: the CLI writes `$CLAUDE_CONFIG_DIR/.claude.json`
  (local scope under `projects["<realpath of the project>"].mcpServers`, user scope under top-level `mcpServers`) and
  creates `$CLAUDE_CONFIG_DIR/backups/.claude.json.backup.<ms>`. The real `~/.claude.json` kept its mtime. The project key
  is the real path (macOS `/tmp` resolves to `/private/tmp`), so `scripts/account.js` must `realpath` the project.
  The docs page does not say where `CLAUDE_CONFIG_DIR` puts the file; the measurement does.
- The project key by OS - MEASURED. macOS, Claude Code 2.1.312, 2026-10-29: `add-json -s local` from a folder typed
  `work/shop` whose disk name is `Work/Shop` stored the key as the real path in the disk's case, the same string
  `fs.realpathSync.native` returns - so macOS needs no case fold, and a fold would be wrong on a case-sensitive volume.
  Windows 11 VM, Claude Code 2.1.309, 2026-10-26 (alfred-code `docs/workspace-layering-evidence.md`, 'Release 2 - MCP
  probes', A7 and A8): the key is the cwd AS TYPED, `\` written as `/`, the typed case kept - `C:\mcpw\keys\child` is
  stored as `C:/mcpw/keys/child` and `C:\MCPW\KEYS\CHILD` as `C:/MCPW/KEYS/CHILD`. Node's realpath gives backslashes
  there, so `account.js` `projectEntry` matches a win32 key by its `/` form, the typed cwd first, then any case.
- Variable expansion in `.mcp.json` - CONFIRMED. Syntax `${VAR}` and `${VAR:-default}`, in `command`, `args`, `env`,
  `url`, `headers`. An unset variable with no default loads as the literal `${VAR}` text. MEASURED: `add-json` stores
  `${HOME}`, `${FOO:-bar}`, `${TOK}` literally, in `.mcp.json` and in the account file.
  A variable set to empty - READ in the CLI's own expander (Claude Code 2.1.322, the native binary, 2026-11-10): a
  variable that is set gives its value, an empty one included, and `${VAR:-default}` takes the default only when VAR is
  unset. `scripts/entries.js` `expandVars` follows it, for fix and fetch alike. The same expander reads Claude Code's
  own credential variables (its API key, OAuth token, OTEL settings, base URLs) as empty toward a server.
  `CLAUDE_PROJECT_DIR` is set in the spawned server's environment, not Claude Code's, so referencing it in a project
  `.mcp.json` `command` or `args` needs `${CLAUDE_PROJECT_DIR:-.}`. The page does not say `${CLAUDE_PLUGIN_ROOT}`
  expands in a project `.mcp.json` (it is documented for plugin-provided servers only); the design rejects that route
  either way, and no registration uses it.
- The stdio server's working directory is not stated on the page. Step 12 measures it per local row.
- OAuth for a remote server: `/mcp` in a session, or `claude mcp login <name>` - CONFIRMED. Project-scope servers need
  the approval prompt in interactive sessions (`claude mcp reset-project-choices` clears it) - CONFIRMED.
- Windows `cmd /c` for npx - CHANGED, NOT DOCUMENTED. The current MCP page has no such rule (all 228 pages in
  https://code.claude.com/llms.txt and the changelog were searched). The changelog entry for 2.1.119 reads: 'Windows:
  removed false-positive "Windows requires 'cmd /c' wrapper" MCP config warning'
  (https://code.claude.com/docs/en/changelog.md). The hooks doc says exec form on Windows cannot spawn `.cmd` shims
  (https://code.claude.com/docs/en/hooks.md). The `windows-npx-cmd` rule is therefore kept as a precaution (it is a
  no-op where npx would have run anyway) but is NOT proved: it needs the Windows VM (NOT RUN here), and the catalog marks
  it `documented: false`.

## Claude Code - time limits behind the fetch step (read 2026-10-27)

- `MCP_TIMEOUT` - 'Timeout in milliseconds for MCP server startup (default: 30000, or 30 seconds)' - CONFIRMED
  (https://code.claude.com/docs/en/env-vars.md). MEASURED on 2.1.311: `claude mcp get` on appium's registration before
  any npx install printed 'Failed to connect ... timed out after 30000ms'; memory's first uvx start answered after about
  180 s (`tests/matrix/starts.test.js`). So the first start of an unfetched package route times out.
- memory's first start - MEASURED on macOS arm64, 2026-10-27, throwaway home: the package fetch (`uvx ... --help`) took
  6 s, then start 1 answered `initialize` after 110.0 s, start 2 after 2.1 s, start 3 after 2.3 s. Start 1 fills
  `~/.cache/mcp_memory/onnx_models/all-MiniLM-L6-v2` from `https://chroma-onnx-models.s3.amazonaws.com/all-MiniLM-L6-v2/onnx.tar.gz`
  (`mcp_memory_service/embeddings/onnx_embeddings.py` in the 12.1.1 wheel). With only the package fetch, `claude mcp
  get` still printed '✘ Failed to connect' and the next start took 72.8 s. Hence `fetch.js` starts each server once
  after its fetch: after that first start the macOS matrix's starts answered in 0.7 s (serena) to 2.6 s (playwright).
- After the fetch alone (no first start yet), `claude mcp get` printed '✔ Connected' for serena, context7, playwright-chrome,
  appium and macos-control on macOS (matrix, 2026-10-27); appium, flaky before (1 start in 3), answered in 2.2 s.
- Bash tool limits - CONFIRMED (https://code.claude.com/docs/en/tools-reference.md, 'Timeout and output limits'):
  `BASH_DEFAULT_TIMEOUT_MS` two minutes and the ceiling ten minutes out of the box; a foreground command that reaches
  its timeout is moved to the background, not stopped, unless `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` or bare mode;
  a background command has no time limit in an interactive local session and 30 minutes (2 hours at most) in an
  unattended one (v2.1.285+). Hence `apply.js` stays short and `fetch.js` starts in the background.
- MEASURED on npm 11.6.1: an npx first install killed partway (as the 30 s health check kills it) heals on the next run;
  two first installs of the same package running at once left `_npx/<hash>` without its `package.json` and the start
  failed with `ENOENT` (a local repro, not shipped). Hence `fetch.js` runs one fetch at a time and the commands ask
  for the restart only after it reports.
- MEASURED on npm 11.6.1, macOS, 2026-11-10 (a throwaway `npm_config_cache`): an `_npx/<hash>` folder without its
  `package.json` does not heal - the second and the third `npx -y semver@7.6.3` both failed with `ENOENT ... Could not
  read package.json` (exit 254). The folder's name is libnpmexec's: `sha512` of the package specs, sorted and joined by
  a newline, hex, the first 16 characters (`node_modules/libnpmexec/lib/index.js` in npm 11.6.1; `semver@7.6.3` ->
  `efc2fc194987058d`, the folder npx made). `fetch.js`'s `npm exec --yes --package <spec>` names the same folder. Hence
  fix row `npx-cache-entry`, which removes that one folder and fetches the package again.
- MEASURED on npm 10.9.2 and 11.6.1, macOS, 2026-11-10 - where that cache is: both refuse `npm config get cache` (and
  with `--json`): 'The cache option is protected, and can not be retrieved in this way', exit 1. `npm config ls -l`
  prints every source's `cache` as a JSON string, the one in force as `cache = "<folder>"` and each other commented out,
  `; cache = "<folder>" ; overridden by env` (a project `.npmrc`'s value was overridden by `npm_config_cache` in the
  environment, so the environment comes first). `npm config list --json` printed no `cache` key once a `.npmrc` or the
  environment set one. npm printed a UUID-shaped part of a path as `***` (the throwaway cache's path held one). So the
  fix reads the registration's own `npm_config_cache`, then the environment's, then `ls -l`, and takes a value with `***`
  as unknown. End to end, real npm 11.6.1 on a throwaway cache: the broken folder's start exit 254 -> found -> removed ->
  the fetch step exit 0 -> found no more -> `npx -y semver@7.6.3 1.2.3` printed `1.2.3`, exit 0.

## Claude Code - plugin CLI

Docs: https://code.claude.com/docs/en/plugins/cli-reference.md and https://code.claude.com/docs/en/plugins/marketplace-reference.md.

- `--scope` takes `user|project|local` (`update` also `managed`). `install` default scope `user`; `uninstall`
  (aliases `remove`, `rm`), `enable`, `disable`, `update` take `-s/--scope`; `enable` auto-detects local, project, user.
  `update` without `--scope` picks the most specific (v2.1.281+). CONFIRMED.
- `enable` over enabled and `disable` over disabled exit 1 - CONFIRMED (docs) and MEASURED (2.1.311):
  `Failed to enable plugin ... already enabled at project scope`, exit 1.
- `install` over an installed plugin - the docs describe only the same-scope case ('already installed', exit 0).
  MEASURED on 2.1.311, which matches `docs/plugin-cli-evidence.md` S28: (d) same scope, enabled: `already installed`, exit
  0, nothing changed; (c) same scope, disabled: `Successfully installed`, `enabledPlugins` flips `false` to `true`;
  (b) a different scope: a second row (`project` and `user` both listed). The evidence file stands.
- `plugin list --json` - CONFIRMED. One object per installation: `id`, `version`, `scope`, `enabled`, `installPath`;
  optional `readFromFolder`, `folderVersion`, `installedAt`, `lastUpdated`, `projectPath`, `projectEnabled`,
  `mcpServers`, `errors`, `notes`. `version` is the installed version only. `list --json --available` returns
  `{installed, available}` where `available` holds only plugins NOT installed. MEASURED the same shape. So the
  marketplace's newer version is NOT in `list --json`: the update script reads it from the marketplace clone
  (`marketplace list --json` gives `installLocation`; the entry's relative `source` folder holds `plugin.json`, whose
  `version` wins over the entry's). For an entry sourced from another repo with no `version`, the available version is
  unknown without fetching: `claude plugin update` is itself the check (`already at the latest version`, exit 0).
- `marketplace add <source> [--scope user|project|local]`, `marketplace list [--json]`, `marketplace update <name>`
  (a name is required, v2.1.287+), `marketplace remove` (removes the plugins installed from it) - CONFIRMED.
- `github` plugin source in a marketplace entry - CONFIRMED: `{"source":"github","repo":"owner/repo","ref":"<branch or
  tag>","sha":"<40 hex>"}`, `ref` and `sha` optional, `sha` wins. `git-subdir` takes `url` and `path`. Verbatim example:
  `{"name":"formatter","source":{"source":"github","repo":"your-org/formatter","ref":"v2.0.0","sha":"a1b2..."}}`.
- An entry may omit `version`; when entry and `plugin.json` both set one, `plugin.json` wins and validate warns -
  CONFIRMED (manifest reference, https://code.claude.com/docs/en/plugins-reference).
- Marketplace name `envoydev` - ALLOWED (not reserved; names allow letters, digits, `.`, `_`, `-`).
- `--plugin-dir <path>` - CONFIRMED and MEASURED in `claude --help`: 'Load a plugin from a directory or .zip for this
  session only', repeatable; it overrides an installed plugin of the same name; the plugin lists as `<name>@inline`,
  scope `session`, and `claude plugin list` shows it only when the flag precedes the subcommand.
- `claude plugin validate <path> [--strict] [--json]` - exit 0 pass, 1 fail (or warning with `--strict`), 2 validator
  error. It warns on a `CLAUDE.md` at the plugin root (manifest reference). MEASURED on 2.1.311 (2026-10-27): with the
  file at `.claude/CLAUDE.md` instead, `--strict` passes with nothing to report, and the memory docs list
  `./.claude/CLAUDE.md` as a project-instructions location equal to `./CLAUDE.md`
  (https://code.claude.com/docs/en/memory.md), so the repo kept its rules there until 2026-11-15.
  MEASURED on 2.1.325 (2026-11-15): `--strict` passes with an `AGENTS.md` at the plugin root and still fails with a
  root `CLAUDE.md`; Claude Code reads `AGENTS.md` only while the repo has no `CLAUDE.md`, `.claude/CLAUDE.md` or
  `CLAUDE.local.md` (same page, 'AGENTS.md'), so the rules are `AGENTS.md` at the root and none of the three exists. The same run's plugin-directory
  checks want a square PNG icon (512-2048 px, under 2 MB, at `.claude-plugin/icon.png` or named by `icon` in
  plugin.json) and no `.DS_Store`; Claude Code ignores the icon, Anthropic's directory reads it
  (https://code.claude.com/docs/en/plugins-reference.md, 'Directory listing fields').
- Those directory checks only report under plain `--strict`: MEASURED on 2.1.311, a folder holding a `.DS_Store`
  printed the finding and still exited 0. `--profile directory` makes them count, and with `--strict` their warnings
  fail (`claude plugin validate --help`); the validator itself advises running it 'on a fresh checkout', since it reads
  the folder on disk while a submission holds only what is committed. MEASURED: on the folder with a `.DS_Store` it
  exits 1; on a copy of `git ls-files --cached --others --exclude-standard` it exits 0; on that copy without the icon
  it exits 1 with ICON_MISSING. `npm run validate` (`tests/validate-plugin.js`) is that copy, at that profile.
- The icon - Material Symbols `home_repair_service`, rounded, filled
  (`symbols/web/home_repair_service/materialsymbolsrounded/home_repair_service_fill1_48px.svg`) from
  https://github.com/google/material-design-icons at commit 10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7 (2026-10-23),
  read 2026-10-27. License: Apache 2.0 (the repo's LICENSE); its README: 'Feel free to remix and re-share these icons
  ... We'd love attribution in your app's about screen, but it's not required.' Credited in the README. Drawn white
  (#f4f7f6) at 0.8 scale, centred, with a soft shadow, on a #14857c to #0b3b38 diagonal gradient; rendered to 1024 px
  with headless Chrome.
- `claude plugin details <name>`: name, version, source, component inventory, projected token cost - CONFIRMED.
- Official marketplace - MEASURED: `claude plugin marketplace add anthropics/claude-plugins-official` registers it
  under the name `claude-plugins-official` (a built-in `anthropic-plugin-directory` is listed beside it and is a
  different marketplace). Docs: a fresh interactive session registers `claude-plugins-official` itself; a headless or
  fresh config dir may lack it (`Marketplace "claude-plugins-official" not found`), so the plan adds it when
  `marketplace list` does not show it.

## LSP plugins

- `typescript-lsp` and `csharp-lsp` are in `claude-plugins-official` - CONFIRMED and MEASURED in the clone
  (`.claude-plugin/marketplace.json`): both version 1.0.0, `strict: false`, `lspServers` inline. `typescript-lsp`
  runs `typescript-language-server --stdio` for ts, tsx, js, jsx, mts, cts, mjs, cjs; `csharp-ls` runs `csharp-ls` for
  `.cs`. https://github.com/anthropics/claude-plugins-official/tree/main/plugins/typescript-lsp and `.../csharp-lsp`.
- TypeScript install line - CHANGED. The plugin README says `npm install -g typescript-language-server typescript`
  and pins no major. `typescript-language-server`'s own README says `npm install -g typescript-language-server typescript@6`
  (https://github.com/typescript-language-server/typescript-language-server). The brief's `typescript@6` is CONFIRMED:
  `typescript@7.0.2` (latest, 2026-10-26) has no `tsserver.js` (its `lib/` holds `version.cjs`, `getExePath.js`,
  `tsc.js`; native binaries come from `@typescript/typescript-<platform>`), and the server resolves
  `require.resolve('typescript')` then `tsserver.js` in that folder (`src/tsServer/versionProvider.ts`). So the plugin
  README's unpinned line installs a TypeScript the server cannot use: the `typescript-lsp-ts7` fix row stands.
  TypeScript 7 announcement: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/ (2026-07-08).
- `typescript-language-server` 6.0.2 - `engines.node >=22.22.2` (6.0.0 changelog: 'Node.js >=22.22.2 is required') -
  CONFIRMED, as the brief says. No peer dependencies; bin `lib/cli.mjs`.
- `csharp-ls` install: `dotnet tool install --global csharp-ls`, or `brew install csharp-ls` on macOS - CONFIRMED.
  The plugin README says '.NET SDK 6.0 or later'; the brief's '.NET 10 SDK' is alfred-code's own pin and is checked by
  the prerequisite script against `dotnet --version` (see the catalog `prereqs.note`).
- `csharp-ls` update: `dotnet tool update -g <id>` (alias `--global`) updates a global tool to the latest stable version -
  CONFIRMED, read 2026-10-27: https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-tool-update . The update command
  prints `dotnet tool update --global csharp-ls` and runs nothing; a copy installed with Homebrew is updated with brew,
  which is not verified here.

## claude-hud

- https://github.com/jarrodwatts/claude-hud - marketplace `claude-hud`, plugin `claude-hud`, install
  `claude plugin marketplace add jarrodwatts/claude-hud` then `claude plugin install claude-hud@claude-hud` - CONFIRMED.
  Update: `claude plugin marketplace update claude-hud`, then `claude plugin update claude-hud@claude-hud`.
- Latest release v0.15.0 (2026-11-02, the newest on 2026-11-10); before it v0.13.1 (2026-10-26), v0.13.0 (2026-10-24),
  v0.12.1 (2026-10-21). The alfred-code row was verified on 0.12.1.
- Re-read on 0.15.0 (2026-11-10; the tag tarball and this account's cached 0.15.0 are identical, never run): it runs
  from TypeScript, so `dist/config.js`, `dist/claude-config-dir.js`, `commands/configure.md` and `scripts/setup.mjs` are
  gone, and `/hud` replaces `/claude-hud:setup` and `/claude-hud:configure` (CHANGELOG). `src/config.ts`
  `DEFAULT_CONFIG` holds all 12 of the row's keys with the names, types and defaults of 0.13.1 (0.14.0 adds only
  `display.showLaunchDir`, off); `migrateLegacyLayout` still migrates a legacy `layout` only while `lineLayout` is
  absent; `src/schema.ts` gives `compact` as a single line and `showSeparators` as a rule in compact only; the config
  file is still `<config dir>/plugins/claude-hud/config.json` (`collector.mjs` `claudePaths`). The refresh advice moved
  from the README to `src/schema.ts:119`: a `refreshInterval` on the `statusLine` entry, 30 seconds or more on Windows Git
  Bash. `install.mjs` `buildCommand` writes the 0.11 launcher lines bar Bun's optional `--env-file`, and
  `hud-statusline.js` `classify()` reads all four (darwin, linux, Git Bash, PowerShell) as current. The row's
  `verified` names 0.15.0; its keys and values are unchanged.
- `dist/config.js` `DEFAULT_CONFIG` at tag v0.13.1 (dist is committed) - CONFIRMED to hold every key the ported row
  sets: `lineLayout` ('expanded' by default), `showSeparators`, `display.{showConfigCounts, showSkills, showMcp,
  showAgents, showTools, showCost, showEffortLevel, showPromptCache}` (all false by default),
  `gitStatus.{showAheadBehind, showFileStats}` (false by default). Step 8 re-read all 12 catalog keys against that file
  and against the installed 0.12.1 `dist/config.js`: every one present in both, and `migrateLegacyLayout` is still there
  (what `chosen_by` relies on). The row's `verified` line now names 0.13.1 (2026-10-27). The `why` strings were reworded
  to stand without alfred-code's internals; keys and values are as ported.
- README 'Auto-Refresh': a `refreshInterval` (seconds) on the `statusLine` entry keeps countdowns ticking while idle;
  setup does not write it. On Windows the README warns short intervals can make Git Bash fail (`add_item ... failed,
  errno 1`) and advises none or 30 seconds or more. NOTE for the port: the row's `refreshInterval: 5` is the
  alfred-code value; it stays as ported (the user's ruling is to port, not redesign) and the Windows caveat is printed in
  the walk when the OS is Windows.
- claude-hud 0.13.x ships its own setup (`scripts/setup.mjs install`, commands `setup` and `configure`) that writes the
  `statusLine` entry with a launcher copied to `<config dir>/plugins/claude-hud/statusline.mjs`. The ported
  `hud-statusline.js` writes the entry itself, add-only, as in alfred-code; if both ran, the add-only rule keeps the
  first. Not a design change.

## serena - oraios/serena

- Issue #311 - CHANGED. https://github.com/oraios/serena/issues/311 is CLOSED (completed, 2025-07-29), with no linked PR.
  The maintainer's comment: 'The analysis above is incorrect, there's no need to do anything windows specific for the TS
  langserver. The tests on windows run through in CI'. The closing fix was commit `c5fe377693d` (an install check made
  on a directory instead of the executable). The reporter's symptom was a 'typescript-language-server executable not
  found' assertion; the `WinError 193` theory was the reporter's own. So the build brief's premise - that #311 records a
  cmd.exe failure on the extensionless shim - is NOT what the issue says. See 'Decision - serena-windows-ts-shim' below.
- Code at the pin - MEASURED by reading the serena-agent 2.1.0 wheel (downloaded to an empty scratch folder, never run):
  `solidlsp/language_servers/typescript_language_server.py` `_create_launch_command` still reads
  `return [core_path, "--stdio"]`, `core_path` being `<tsserver dir>/node_modules/.bin/typescript-language-server`. The
  launch goes through `solidlsp/util/subprocess_util.py`: `subprocess.Popen(cmd, ..., shell=True)` with
  `oslex.join(cmd)`, so on Windows it reaches cmd.exe. cmd.exe resolves a path with no extension through PATHEXT
  (`.CMD`), which is why the unpatched launch may work; that is NOT RUN (no Windows here). The same `shell=True` path is
  why an unquoted `SERENA_HOME` with a space or `/` is cut (the `serena-windows-home` row), consistent with alfred-code's
  launcher header.
- Related: #368 closed; PR #369 ('TypeScript, Intelephense server initialization on Windows under Claude Code') was closed
  unmerged; #368 was a hang and a `bash.exe` quoting error, not the shim.
- `SERENA_HOME` ('defaults to ~/.serena ... set the SERENA_HOME environment variable',
  `docs/02-usage/050_configuration.md`; `serena/config/serena_config.py` reads it) - CONFIRMED.
- `SERENA_USAGE_REPORTING=false` (same doc; `serena/agent.py` returns early on it) - CONFIRMED.
- Flags in 2.1.0 `serena/cli.py` `start-mcp-server`: `--context`, `--project-from-cwd` ('nearest ancestor containing
  .serena/project.yml or .git'; cannot combine with `--project`), `--enable-web-dashboard <bool>`, `--agent-interface
  tools|REPL` - CONFIRMED. `serena/config/client_setup.py` itself emits `--context=claude-code --project-from-cwd`.
- PyPI 2.1.0 `requires_python` `>=3.11,<3.15`, uploaded 2026-10-19 - CONFIRMED (so 3.13 is inside the range).
- `project_serena_folder_location` in serena 2.1.0 - CONFIRMED, read 2026-11-18 at the tag:
  https://github.com/oraios/serena/blob/v2.1.0/docs/02-usage/050_configuration.md ('Per-Project Serena Folder Location':
  the setting takes `$projectDir` and `$projectFolderName`; the default is `$projectDir/.serena`; the value is the
  project's serena folder itself, the one that holds `project.yml`, so `<home>/projects/$projectFolderName` puts
  `project.yml` at `<home>/projects/<folder>/project.yml`).
  - S2, `src/serena/config/serena_config.py` `get_project_serena_folder`: the configured path is used when it is a
    folder, else an in-project `.serena` when that exists, else the configured path is created. An unknown `$name`
    raises `SerenaConfigError` (so a home holding `$` is refused by the plugin).
  - S1, same file, `SerenaConfig.from_config_file`: a missing key takes its dataclass default (and counts a migration);
    an unset `auth_secret` is generated; `projects` is the one key whose absence raises ('`projects` key not found in
    Serena configuration'). So a file of `projects: []`, `base_modes: []` and the key loads, and serena saves it
    again when any migration was counted.
  - `src/serena/cli.py` `find_project_root`: walks up from the working folder to the nearest ancestor holding
    `.serena/project.yml` or `.git` (a folder or a worktree pointer file). A folder with neither has no serena project,
    so the matrix case runs `git init` first, and a non-git workspace root has none.
  - Matrix `starts: serena-project-folder` (tests/matrix/starts.test.ts; Project scope, a git-initialised throwaway
    folder, a throwaway `HOME`): MEASURED 2026-11-18 on darwin: passes. The minimal file is written before the first
    start; fetch.ts's first start and one `initialize` start then answered; `<home>/projects/<folder>/project.yml`
    exists, `<folder>/.serena` does not, the key reads 'same' after serena saved the file, and serena had filled the
    other keys (`auth_secret` among them, the file 246 lines). Linux and Windows: NOT RUN.

## Playwright MCP - microsoft/playwright-mcp 0.0.83 (pinned from 0.0.84 on; today's pin: the 'Pins' sections)

- https://github.com/microsoft/playwright-mcp/blob/main/README.md - CONFIRMED options: `--browser` (chrome, firefox,
  webkit, msedge), `--executable-path`, `--no-webmcp` ('do not collect or expose the tools that a page registers through
  the WebMCP API'), `--output-dir`, `--secrets`, `--user-data-dir` ('If not specified, a temporary directory will be
  created').
- Relative paths - read from the bundled playwright-core (`lib/coreBundle.js`): `--user-data-dir` is
  `path.isAbsolute(p) ? p : path.resolve(p)` and `--output-dir` is `path.resolve(...)`, so a relative value resolves
  against the MCP process's cwd, not against the MCP roots. A relative root is safe only if the server starts in the
  project directory; step 12 measures that per row.
- Persistent profile - read 2026-11-11, https://github.com/microsoft/playwright-mcp: 'A persistent profile can only be
  used by one browser instance at a time'. With an absolute `--user-data-dir` (0.3.0), every session under the project
  folder opens the same profile, so a second session at once cannot launch its browser.

## appium-mcp

- Env table (README in the 1.97.1 tarball and on main) - CONFIRMED for `SCREENSHOTS_DIR` (relative paths resolve from the
  cwd), `PAGE_SOURCES_DIR`, `NO_UI`, `REMOTE_SERVER_URL_ALLOW_REGEX`, `ANDROID_HOME`. `ALLOW_REMOTE_APP_URLS` is in the
  README but the string was not found in the 1.97.1 `dist`, so it may be a no-op at that pin; it stays (harmless).
- `JAVA_HOME` - NOT FOUND in appium-mcp's docs or dist. It is Appium's own Android toolchain variable (the alfred-code
  `mobile-launch.js` header measured the need), so `appium-sdk-env` keeps it, recorded as not documented by appium-mcp.
- `npm audit` for an npx-only package - MEASURED: in an empty scratch project `npm install --package-lock-only
  --ignore-scripts appium-mcp@1.97.1` then `npm audit --json` works and reports `metadata.vulnerabilities` of
  `{info 0, low 1, moderate 1, high 17, critical 3, total 22}` over 1191 dependencies (2026-10-27). Nothing was
  executed. The walk's pre-apply audit uses exactly these two commands in a temp folder.
- Latest 1.99.1 (2026-10-27) is under the age gate; 1.97.1 (2026-10-12) is the pin. Moved to 1.99.1 on 2026-11-04
  (see 'Pins - refresh on 2026-11-04').

## Desktop servers

- windows-mcp 0.8.8 (https://github.com/CursorTouch/Windows-MCP): `serve`; `--exclude-tools "A,B"` after `serve` (env
  `WINDOWS_MCP_EXCLUDE_TOOLS`); tools App, PowerShell, FileSystem, Registry, Process, Clipboard, Notification, Snapshot,
  Screenshot, Scrape, Click, Type, Scroll, Move, Shortcut, Wait, WaitFor, MultiSelect, MultiEdit, ControlStatus,
  DisplayInventory; `ANONYMIZED_TELEMETRY=false`; Python 3.14+; `App` has `launch` and `launch_executable` modes - all
  CONFIRMED.
- macos-mcp 0.4.6 (https://github.com/CursorTouch/MacOS-MCP; PyPI points at jeomon/MacOS-MCP, which redirects there):
  `serve`; tools App, Shell, Snapshot, Click, Type, Scroll, Move, Shortcut, Wait, Scrape, Desktop, Notification
  (`Desktop`, which creates Mission Control Spaces, was missing from this list until 2026-11-10; the pin is 0.4.7); no
  `--exclude-tools` flag (a config file `[tools] exclude = [...]` instead); `ANONYMIZED_TELEMETRY=false`; Python >=3.11 -
  CONFIRMED.

## memory - doobidoo/mcp-memory-service

- 12.1.1 is the pin (12.4.0 is latest, newer than 7 days). Extras `[sqlite]` exists; console script `memory`
  (`memory = mcp_memory_service.cli.main:main`) with the click subcommand `server`; README `claude mcp add memory --
  memory server` - CONFIRMED. Env `MCP_MEMORY_STORAGE_BACKEND=sqlite_vec`, `MCP_MEMORY_SQLITE_PATH`,
  `MCP_MEMORY_SQLITE_PRAGMAS` (docs example `journal_mode=WAL,busy_timeout=15000`) - CONFIRMED.
- CHANGED: `numpy>=1.24.0` and `sqlite-vec` are core dependencies in 12.1.1, so `--with numpy` is redundant. The catalog
  drops it. 12.4.0's notes change none of the above. Moved to 12.4.0 on 2026-11-04 (see 'Pins - refresh on
  2026-11-04').
- The first start downloads the ONNX embedding model before it answers `initialize` - MEASURED 2026-11-18 on 12.5.0:
  `mcp_memory_service/embeddings/onnx_embeddings.py` fetches
  `https://chroma-onnx-models.s3.amazonaws.com/all-MiniLM-L6-v2/onnx.tar.gz` (83,178,821 bytes) into
  `~/.cache/mcp_memory/onnx_models/` unless `MCP_MEMORY_ONNX_ALLOW_DOWNLOAD=0`. On a 170 KB/s link that took 490 s by
  `curl`, so the first start in `fetch.ts` (600 s) and the matrix case `starts: memory` time out there; the
  registration stays and the next session start tries again. The missing `torch` / `sentence-transformers` the server
  prints at start is a warning only - the `[sqlite]` extra embeds through `onnxruntime`.

## uv and npm

- `uvx --python <req>` and `--exclude-newer <RFC 3339 timestamp>` (also `UV_EXCLUDE_NEWER`) - CONFIRMED
  (https://docs.astral.sh/uv/reference/cli/, https://docs.astral.sh/uv/guides/tools/). The page read was the `uv run`
  section; `uvx` taking the same flag is the one inferred point, and the matrix runs `uvx ... --help` to prove it.
- `npm_config_before` for npx - the npm docs describe `before` for `npm install` only. MEASURED on npm 11.6.1: with
  `npm_config_before=2026-08-30T00:00:00Z`, `npx -y @playwright/mcp@latest --version` printed 0.0.79; with
  `2026-09-10T00:00:00Z`, 0.0.80 (releases 0.0.79 on 2026-08-06, 0.0.80 on 2026-09-01, 0.0.81 on 2026-09-14). CONFIRMED.

## Catalog changes after step 1

| Row | Brief | Catalog now | Source |
|---|---|---|---|
| context7 | header `Context7-API-Key` | `Authorization: Bearer ${CONTEXT7_API_KEY}`; local `npx -y @upstash/context7-mcp@4.4.4 --api-key ${CONTEXT7_API_KEY}` | all-clients page |
| github | image tag `<tag>` | `ghcr.io/github/github-mcp-server:v2.0.2` (v2.0.3 is 6 days old); remote bearer `${GITHUB_PERSONAL_ACCESS_TOKEN}` | releases, README |
| gitlab | path `/api/v4/mcp` | same; needs GitLab 18.6+ and an admin-enabled MCP setting on self-managed | GitLab docs |
| atlassian | `/v1/...` | `https://mcp.atlassian.com/v2/mcp` | Atlassian README |
| sentry | `@sentry/mcp-server@<pin>` | 0.42.0 | npm |
| memory | `--with numpy` | dropped (core dependency) | PyPI metadata |
| appium | 1.97.1 | 1.97.1 (age gate holds it; latest is 1.99.1) | npm |
| windows-npx-cmd | 'Claude Code's MCP docs ask for' `cmd /c` | kept as an unproved precaution, `documented: false`, Windows VM NOT RUN | changelog 2.1.119 |
| serena-windows-ts-shim | 'upstream #311' | left out - see 'Decision - serena-windows-ts-shim' | issue, wheel |

## Decision - serena-windows-ts-shim

The brief put the shim patch in three places: the install plan on Windows (pre-warm, then patch), the serena bump in the
update skill, and `/alfred-tools:fix`. Its stated reason was serena #311. Verified in step 1: #311 is closed as an
incorrect analysis, there is no upstream fix to wait for, and the 2.1.0 launch runs through `shell=True`/cmd.exe, which may
resolve the extensionless shim itself. Nothing proves the patch is needed or that it is not: only a Windows run of an
unpatched 2.1.0 does, and the patch edits a file in uv's cache.

**Ruled by the user, 2026-10-27: leave it out.** Not in the install plan, not in the update command, not in the fix command.
The row stays in `catalog/fixes.json` with `hold` and this evidence, and `fix.js` lists it as 'Held, not checked'. If a
Windows run of an unpatched serena shows the failure, the row becomes a detector in `scripts/fixes/` and the three
places follow; until then nothing here writes to uv's cache.

## Step 12 - temp-project matrix (measured 2026-10-27, Claude Code 2.1.311, macOS arm64, isolated HOME and CLAUDE_CONFIG_DIR)

`npm run matrix` (`tests/matrix/`), the real `claude` CLI against a throwaway home and account, each result read back
from the file the CLI wrote.

- **projectScope measurement - NOT RUN** (superseded 2026-11-10: `projectScope` is gone, and `locations.relative` is set
  from 'Relative data folders - the probe', below). Every local row keeps `projectScope: false`, the only value the brief allows
  without a measurement. Measuring a row means starting its server from the project root and from a subfolder and then
  driving a tool call (the browser, desktop and memory servers create their data folders on first use, not at start), and
  a tool call needs a signed-in session that the isolated account does not have. A relative `--user-data-dir` or
  `SERENA_HOME` resolves against the server's working directory, which Claude Code sets to the directory it was started
  in, so from a subfolder it splits the data. Left for the live check on the user's account.
- **`uvx --python 3.13 --exclude-newer 2026-10-20T23:59:59Z --from serena-agent@2.1.0 serena --help`** - exit 0 on uvx
  0.13.4 (scratch `UV_CACHE_DIR`), so the pin-plus-cut-off form the catalog writes is accepted.
- **Windows rows** (windows-control, serena-windows-home, windows-npx-cmd, windows-arm-python): the plan and detectors
  run with a simulated platform and the CLI rewrite is the real one; a real Windows machine is the user's live check.
  windows-control itself is NOT RUN on macOS.
- **Start check after fetch.js** (`tests/matrix/starts.test.js`, 2026-10-27, Claude Code 2.1.311): each local row
  installed, fetched and started once by `fetch.js`, `claude mcp get` read, then started again and timed against the
  30-second limit. macOS arm64: serena 0.6 s, memory 1.9 s (its first start inside `fetch.js` took 138 s), context7
  0.6 s, playwright-chrome 0.7 s, appium 1.5 s, macos-control 1.3 s, each '✔ Connected'; matrix 53 pass, 0 fail, 4 NOT
  RUN (windows-control: not darwin; sentry and github local: no token). Linux aarch64 (Docker `node:22` with uv 0.13.4
  and the same CLI): serena 0.6 s, memory 1.1 s, context7 0.9 s, playwright-chrome 0.7 s, appium 1.6 s,
  typescript-language-server answered; unit tests 218 pass, matrix 50 pass, 0 fail, 7 NOT RUN (macos-control and
  windows-control: not linux; sentry local: no token; github local: no docker in the container; csharp-ls: not
  installed there). Windows: NOT RUN - the user's VM.

## Platforms - macOS, Linux and Windows (measured 2026-10-29)

Each OS ran `npm test`, the hook replay (`node tests/probes/alfred-hooks.js`, alfred-code v2.9.0, v2.11.0, v3.0.0 and
v3.2.1) and `npm run matrix`, each in a throwaway home and account. Every machine here is ARM: Windows on x64 is NOT RUN,
and Linux x64 ran only under emulation.

- **macOS arm64** (Claude Code 2.1.312, uv 0.13.4): npm test 240, 239 pass, 0 fail, 1 skip (no alfred-code checkout
  beside the scratch copy); `npm run validate` pass; matrix 57, 53 pass, 0 fail, 4 NOT RUN (windows-control x2: not
  darwin; sentry and github local: no token). The hook replay is the next section's.
- **Linux aarch64** (Docker `node:22.23.3`, Claude Code 2.1.312, uv 0.13.4, git 2.39.5): npm test 240, 239 pass, 1 skip
  (PL7: no claude-hud in the container's plugin cache); matrix 57, 50 pass, 0 fail, 7 NOT RUN (macos-control x2 and
  windows-control x2: not linux; sentry local: no token; github local: docker not on PATH; csharp-ls not on PATH); the
  hook replay 1845 PASS, 0 FINDING, 50 NOT RUN (`fetch.js` with no fetch file handed on, `hud-statusline.js --check`
  with claude-hud not picked).
- **Linux x64, emulated** (the same versions in a `linux/amd64` image under Docker Desktop's Rosetta): npm test 240,
  228 pass, 2 skip, 10 fail - all ten `plugin-settings.test.js` argument-error cases, for one reason: Rosetta writes
  `$HOME/.cache/rosetta` for every x64 process (`HOME=<empty> node -e 0` leaves it), and those cases assert the throwaway
  home stays empty. Each one's exit 2 and message passed first. Not a result for x64 hardware.
- **Windows 11 on ARM64** (a Parallels VM driven by `prlctl exec`, which runs as SYSTEM; node 22.23.3, Claude Code
  2.1.309 as the native `claude.exe`; uv 0.13.4 installed for this run at the user's word, with
  `https://astral.sh/uv/0.13.4/install.ps1` into the machine PATH):
  - npm test, the first run of the unit suite on Windows: 25 of 240 failed, all from the test world. A spawn of `claude`
    looks for a `.exe` or `.com` only, so it ran the real `claude.exe` instead of the `claude.cmd` shim;
    `tests/helpers.js` now leaves a PATH folder holding a real `claude`, `npm`, `uvx` or `docker` `.exe` or `.com` out of
    a test's PATH, and `claude-cli.js` takes its `cmd.exe` route to the shim. Eight more tests were shaped for POSIX or
    x64 and now expect each platform's own result: serena's data folder on Windows is `<home>\.serena`
    (serena-windows-home); a home path inside the add-json JSON has its backslashes escaped; a bare
    `spawnSync('claude')` cannot reach a `.cmd`; ARM64 Windows gets the x64 Python build (windows-arm-python); a
    darwin-shaped seed on Windows also meets serena-windows-home. After: 240, 235 pass, 0 fail, 5 skip (three POSIX-only tests by design, no
    alfred-code checkout beside the copy, PL7: no claude-hud in the cache). D6's test (local servers found
    under the key Claude Code writes on Windows) passes.
  - matrix 58, first run: 45 pass, 4 fail, 9 NOT RUN. The two serena data-folder checks failed on the POSIX shape above
    (2/2 after the fix); `starts: appium` got no answer after a 346 s fetch on a VM another workload loaded, and that
    run's cleanup hit EBUSY - alone, appium answered in 12.6 s, '√ Connected'. With uv: serena answered in 3.7 s on the
    x64 Python build and memory in 3.8 s, each '√ Connected'; windows-control fetched `windows-mcp==0.8.8` and exited
    'No active interactive desktop for physical input control', since SYSTEM has no desktop (`fetch.js` warned and kept
    the registration, as it should). NOT RUN: macos-control x2 (not darwin), the windows-control start (no interactive
    desktop), sentry local (no token), github local (docker not on PATH), typescript-language-server and csharp-ls (not
    on PATH).
  - the hook replay: 1881 PASS, 40 NOT RUN (the two kinds above) and 5 FINDING, all `error ETIMEDOUT` at v2.11.0 solo
    (forge-session.js x2, docs-session.js x2, guard-answer.js) under that load; the v2.11.0 rerun (solo, root and child;
    install, configure and fix) gave 486 PASS, 0 FINDING, 12 NOT RUN.
  - Windows x64: NOT RUN - no x64 machine. An x64 node under the VM's emulation still reads ARM64 from
    `PROCESSOR_ARCHITECTURE`, as `isWindowsArm` means it to, so the x64 choices (`--python 3.13`, not the x64 build) are
    covered only by unit tests on a simulated platform.

0.1.3 - the workspaces branch (inherited servers, key files, the `claude.cmd` quoting, the final review's fixes), on
the same machines:

- **macOS arm64:** npm test 282, 281 pass, 0 fail, 1 skip (the Windows-only `claude.cmd` round trip); matrix 62, 58
  pass, 0 fail, 4 NOT RUN (windows-control x2: not win32; sentry and github local: no token); the hook replay 1884 PASS,
  0 FINDING, 40 NOT RUN; the workspace checks W1-W4 pass.
- **Linux aarch64:** npm test 282, 280 pass, 0 fail, 2 skip (the `claude.cmd` round trip; PL7); matrix 62, 55 pass, 0
  fail, 7 NOT RUN (macos-control x2 and windows-control x2: not linux; sentry local: no token; github local: docker not
  on PATH; csharp-ls not on PATH); W1-W4 pass; the hook replay 1845 PASS, 0 FINDING, 50 NOT RUN.
- **Linux x64, emulated:** npm test 282, 270 pass, 2 skip, 10 fail - the same ten Rosetta `.cache` cases as above;
  matrix 62, 55 pass, 0 fail, 7 NOT RUN, as aarch64; the hook replay as aarch64.
- **Windows 11 on ARM64** (Claude Code 2.1.309, uv 0.13.4): npm test 282, 275 pass, 0 fail, 7 skip (three POSIX-only
  tests, PL7, the reserved-names test and the two key-engine contract tests: no alfred-code git checkout beside the copy -
  W4 reads the real engine of each release on Windows instead); matrix 62, 55 pass, 0 fail, 7 NOT RUN (macos-control x2:
  not darwin; the windows-control start: no interactive desktop; sentry local: no token; github local: docker not on
  PATH; typescript-language-server and csharp-ls: not on PATH); W1-W4 pass; appium answered its first start in 5.9 s,
  '√ Connected'. The hook replay at v3.2.1 (solo, root and child; install, configure, fix and update): 573 PASS, 0
  FINDING, 12 NOT RUN. Its first run, beside the Linux legs, had one `error ETIMEDOUT` (v3.2.1 child, SessionStart
  `docs-session.js`) in 1884 PASS; alone it passed.
- Found by the first 0.1.3 runs and fixed before these: the `claude.cmd` quoting (Windows; the Windows section below).
  The rest were test shapes: a temp-folder check that matched any `tmp` in a path (Linux and Windows), the account file
  read by the Windows project key, and the probe reading its scratch folder's real path before making it.

## alfred-code hooks over the commands (measured 2026-10-29, Claude Code 2.1.312, macOS arm64)

`node tests/probes/alfred-hooks.js --scratch <S>` replays every step of the four commands (each
`node "${CLAUDE_PLUGIN_ROOT}/scripts/..."` line parsed from `commands/*.md`, the writes of `<tmp>/picks.json` and
`<tmp>/answers.json`, every ask) through the hooks the `alfred-code` entry of each release's
`.claude-plugin/marketplace.json` registers, as one session per command: SessionStart, UserPromptSubmit,
UserPromptExpansion, PreToolUse / real run / PostToolUse per step, Stop. The payload fields are the ones a logged-out
`claude -p "/alfred-tools:install"` sent to logging hooks. Each release is installed by the real CLI into its own
isolated account (every release names its marketplace `envoydev`), its projects set up by its own installer: a plain
project at every release; a workspace root and its child from v2.11.0, the first release with workspaces (v2.11.0 joins
the child with `workspace.js register`, its own matrix's way; v3.0.0 on answers `workspace.js role`). The folder is
seeded with every catalog server for the OS plus registrations holding live-shaped values (a sentry token, a context7
`X-API-Key` header, an own server's `API_KEY`, `DB_PASS`, `userPass` and a connection-string password, a userinfo URL).

**The scratch folder sits outside the temp folder.** alfred-code's `guard-cross-project-write.js` (v3.2.1) allows the
temp folder only while the temp folder does not hold the project (`allowRoots` drops a root that contains it), so a
project built inside it saw every Write of `<tmp>/picks.json` blocked - a block no real project meets. The probe refuses
a `--scratch` inside the temp folder.

Counts as the run printed them; the probe now also prints the two step-changing contexts below as FINDING.

| Release | Folders | PASS | CONTEXT | FINDING | NOT RUN |
|---|---|---|---|---|---|
| v2.9.0 | solo | 152 | 18 | 10 | 4 |
| v2.11.0 | solo, root, child | 534 | 66 | 30 | 12 |
| v3.0.0 | solo, root, child | 534 | 66 | 30 | 12 |
| v3.2.1 | solo, root, child | 534 | 66 | 30 | 12 |

Every release and every folder gave the same FINDINGs, all on the live values (D2):

- `shell-guards.js` PreToolUse, `block (exit 2)` - 'this command runs a script FILE (`node <script>`) and names
  `<tmp>/inventory.json`, which holds a credential under `registrations.<n>.entry.env.SENTRY_ACCESS_TOKEN` - nothing
  ran': install `table.js` (step 3), `plan.js --questions` (4, 8), `plan.js` (14); configure `table.js` (3),
  `plan.js --questions` (4, 9), `plan.js` (14), and `apply.js` naming `<tmp>/plan.json` (16, `steps.0.entry.env`).
- `guard-stop-contract.js` Stop, `block (exit 2)` after configure - 'A credential appears to have entered this
  session': configure's `plan.js` printed the `claude mcp add-json sentry-moved '...'` line it would run with the live
  token in it (`sntryu_`, the guard's `SECRET_SHAPE`). Beside it, at the next ask, `guard-stop-contract.js` PreToolUse
  added 'A credential-shaped value has already entered this session's tool results ... ask whether to rotate it'.
- `guard-stop-contract.js` AskUserQuestion PreToolUse (additionalContext, configure steps 6 and 7) - 'This ask named
  remote or job state that no remote-aware read in this turn backed. Read it fresh (`git fetch` ...) before acting':
  the route ask '<tool>: remote or local?' with its 'Remote' option. The guard's `REMOTE_STATE_RE` (v3.2.1 :2528)
  matches a bare `remote`, which in alfred-tools names the hosted route, not git state. Counted as a FINDING: it
  sends Claude to fetch and re-ask.

The rest of the CONTEXT lines only inform and are recorded as PASS: `docs-session.js`, `preferences-session.js`,
`forge-session.js`, `memory-session.js` and `history-session.js` at SessionStart, `guard-answer.js`'s answer budget at
UserPromptSubmit. `fix` and `update` passed whole at every release. NOT RUN in every install and configure session:
`fetch.js "<file>"` (the replayed apply handed no fetch file on) and `hud-statusline.js --check` (claude-hud not
picked).

**After the fix (same day, same releases and folders).** Every file a command line names carries a credential value as
`${ALFRED_TOOLS_KEPT}` (`scripts/kept.js`), which the guard's `isPlaceholder` reads as no value, and `apply.js` takes
the real one back from the registration in its own process; the route is worded 'hosted' in every ask. The full replay
gave 1864 PASS, 0 `shell-guards.js` blocks, no Stop block and no rotation ask; its only FINDINGs were the remote-state
note on configure's change pick ('remote route, pin ...'), and a configure replay after that word changed gave 631 PASS
and 0 FINDING at every release. The NOT RUN lines are the same two as before (no fetch file handed on, claude-hud not
picked).

## Claude Code - .mcp.json in parent folders (measured 2026-10-29, Claude Code 2.1.312, macOS arm64)

The docs say only that a project `.mcp.json` sits 'at your project's root directory'
(https://code.claude.com/docs/en/mcp, read 2026-10-29); they say nothing of parent folders or subfolders.
`node tests/probes/mcp-tree.js` measures it with the real CLI in a throwaway home and account, logged out, no model:
`HOME` is `<S>/<variant>/home`, a `.mcp.json` sits above `HOME` (`p-above`), in `HOME` (`p-home`), in `ws` (`p-ws`,
`dup` tagged `ws`) and in `ws/api` (`p-api`, `dup` tagged `api`); `ws/api` and `ws/web` are git repos, and `ws` is one
in variant A and not in variant B. Every server is `tests/fake-mcp-server.js`, which logs its tag and working folder when
it starts. A session is a logged-out `claude -p hi`: the docs say `-p` 'loads project-scoped servers without asking'
(same page), and its stdio servers start before the login stop - but only the first batch of
`MCP_SERVER_CONNECTION_BATCH_SIZE` ('Maximum number of local MCP servers (stdio) to connect in parallel during startup
(default: 3)', https://code.claude.com/docs/en/env-vars), so the probe sets it to 20. The probe refuses to run unless
`claude auth status` says `"loggedIn": false`.

RESULT lines (folders relative to `HOME`):

- control: `-p` from `ws/api` started `[api, p-above, p-api, p-home, p-ws]`.
- M1, the same in both variants: from `ws` and `ws/web` `mcp list` names and `-p` starts `p-above`, `p-home`, `p-ws`,
  `dup` (`ws`); from `ws/api` and `ws/api/src` it adds `p-api` and `dup` is `api`. Every project server lists as
  '⏸ Pending approval'. The servers start in the session's folder (`ws/api/src` from `ws/api/src`), not in the folder
  of the file that names them.
- M2: `dup` started from `ws/api` and `ws/api/src` is `api`; `claude mcp get dup` in `ws/api` shows the `api` entry,
  'Project config (shared via .mcp.json)'.
- M3: with `dup` added at local scope in `ws/web`, the local one starts there and lists '✔ Connected'; the `ws` one
  does not start.
- M4: from `ws/api/src`, `add-json -s project` writes a new `ws/api/src/.mcp.json`; `-s local` keys the entry
  `ws/api`, the repo root, and `mcp list` shows it connected from `ws/api/src` and from `ws/api`. From `ws/web/sub`:
  `ws/web/sub/.mcp.json` and the key `ws/web`; from `ws/notes` inside `ws`'s repo (variant A): `ws/notes/.mcp.json`
  and the key `ws`. From `ws/notes` in no repo (variant B): `ws/notes/.mcp.json` and the key `ws/notes`, which `ws`
  does not list.
- M5: from a symlink to `ws/api`, the list and the starts are those of `ws/api`, the servers start in `ws/api`, and
  `-s local` keys `ws/api`.
- M6: `ws/.mcp.json` as `{ not json`: from `ws/api`, `mcp list` exits 0, prints '[Failed to parse] Project config
  (shared via .mcp.json)', and lists and starts the other files' servers; only that file's are lost.
- M7, `p-ws` from `ws/web` (a repo root), each state with `ws/web` trusted, then untrusted, through
  `projects["<ws/web>"].hasTrustDialogAccepted`, the docs' manual route (https://code.claude.com/docs/en/permissions):
  nothing set - pending both ways; `enabledMcpjsonServers` in the account file's `ws/web` entry, or in
  `ws/web/.claude/settings.local.json` - connected trusted, pending untrusted; the same in `ws/.claude/settings.local.json`
  - pending both ways (a parent folder's settings approve nothing); `disabledMcpjsonServers` in the account file's
  `ws/web` entry or in `ws/web/.claude/settings.local.json` - rejected both ways, and `mcp list` leaves the server out
  (`claude mcp get` says '✘ Rejected (see disabledMcpjsonServers in settings)'; the docs say list shows it);
  `enableAllProjectMcpServers` in the user `settings.json` - connected both ways. `claude mcp reset-project-choices`
  ('approvals and rejections stored for this project have been reset') cleared `enabledMcpjsonServers` from both the
  account file's entry and `ws/web/.claude/settings.local.json`, so the interactive prompt's choices live there. The MCP
  page agrees: in an untrusted folder only the user settings, managed settings and `--settings` approve, and 'A
  `disabledMcpjsonServers` entry in any settings file still rejects the server'.

The facts the inventory encodes:

```text
walk: filesystem-root
nearest-wins: yes
local-over-inherited: yes
symlink: real
subfolder-project-file: cwd
subfolder-local-key: git-root (no repo: cwd)
approval: rejected - disabledMcpjsonServers in the user settings, the folder's settings or its account entry (trusted or not)
approval: approved - enableAllProjectMcpServers or enabledMcpjsonServers in the user settings (trusted or not)
approval: approved - enabledMcpjsonServers or enableAllProjectMcpServers in the folder's settings or account entry, folder trusted
approval: pending - otherwise, a parent folder's settings included
(the folder is the repo root, or the session folder in no repo; trust is its account entry's hasTrustDialogAccepted)
```

Linux and Windows (measured 2026-10-29, the same probe): Linux aarch64 (Docker `node:22.23.3`, Claude Code 2.1.312)
gave all 31 RESULT lines as macOS did. Windows 11 on ARM64 (Claude Code 2.1.309, the native `claude.exe`; M5's link is
a directory junction) gave 30 of them; in the 31st, M5, the servers start in the junction's own path (`../link`), not
in `ws/api`, while `-s local` still keys `ws/api`. The 21 lines the inventory encodes (above) are identical on all
three. Linux x64 and Windows x64: NOT RUN - no x64 machine.

## alfred-code key files and `claude mcp add-json` (read 2026-10-29)

D7 (key files, `scripts/keys.js`) rests on these:

- alfred-code's key engine is `stack/hooks/secret-chain.js`, which its installer copies into a project's
  `.claude/hooks/` (`HOOK_ENGINES`, `scripts/install/alfred-code.js:106` at v2.11.0, `:107` at v3.0.0 and v3.2.1; not
  in v2.9.0). It exports `{ SECRET_FILES, readStore, storesOf, valuesOf, masker, chainOf }` (v2.11.0 `:138`, v3.0.0 and
  v3.2.1 `:109`); `chainOf(start, { env })` (v2.11.0 `:124`, v3.0.0 and v3.2.1 `:95`) returns `{ stores, values, from,
  notes }`: the project's store, then each linked workspace member's, nearest value first, a key an `ignore secret`
  line names dropped. It requires only `./layout.js` beside it, which requires only Node's own modules.
  `SECRET_FILES` is `.secrets`, then `.sensitive-data`; at each place the chain reads the first that exists, under the
  data root `layout.dataRootOf` reports (`.alfred` unless a `DATA_PATH` setting moves it).
- The store grammar is `layout.js` `readDotenv` (v3.2.1 `:443`, `DOTENV_LINE` `:417`): `KEY=value`, an optional
  `export `, one pair of matching quotes dropped from the trimmed value, `#` and `;` lines and blank lines comments, a
  BOM deciding UTF-16. `keys.js` `readDotenv` reads the same grammar for `.alfred-tools/.secrets` and an engine-less
  `.alfred` store.
- `tests/keys.test.js` requires the real engine of v2.11.0 and v3.2.1 from their tags and reads a project store through
  it (the contract test); a release that drops or changes `chainOf` is a named error and the registration keeps
  `${VAR}`.
- `claude mcp add-json --help` (Claude Code 2.1.312, isolated home): `Usage: claude mcp add-json [options] <name>
  <json>`, options `--client-secret` and `-s, --scope`. The MCP docs' 'Add MCP servers from JSON configuration'
  (https://code.claude.com/docs/en/mcp, read 2026-10-29) show only `claude mcp add-json <name> '<json>'`. No stdin or
  file form exists, so `apply.js` passes the filled entry as the argument: the key is visible in the process list while
  that one call runs, and in nothing a command prints or names.
- The same page, 'Credential variables that read as empty': 'In a remote server's `url` and `headers`, Claude Code
  reads credential variables from your environment as empty rather than expanding them' - Claude Code's own
  credentials, cloud provider credentials and others such as `HTTPS_PROXY` and `NPM_TOKEN`; 'A name outside this set,
  such as `API_KEY`, expands as written.' `CONTEXT7_API_KEY` and `GITHUB_PERSONAL_ACCESS_TOKEN` are outside the named
  set, so a project-scope `${VAR}` header still expands; a remote route written at local or user scope holds the key
  itself and expands nothing.

## Windows - the claude.cmd route (measured 2026-10-29, Windows 11 on ARM64, node 22.23.3)

npm installs Claude Code on Windows as `claude.cmd`, which Node spawns only through `cmd.exe`; `claude-cli.js` falls
back to that route on ENOENT or EINVAL (the native `claude.exe` is spawned directly and never takes it). The line is read
twice by cmd.exe - once for `cmd /d /s /c`, again for the shim's `%*` - and then by the C runtime of the node the shim
starts. Through an npm-shaped shim (`@"<node>" "%~dp0\echo.js" %*`) the old quoting (`"..."`, a quote as `""`) cut a JSON
value holding `\"` short, let cmd.exe expand `%PATH%`, and broke a path ending in a backslash; Task 6's key test with a
key holding `%^"` failed 'Invalid JSON' on it.

`cmdArg` now quotes each argument by the argv rules - a run of backslashes before a quote doubled plus one, before the
closing quote doubled, others kept
(https://learn.microsoft.com/en-us/cpp/c-language/parsing-c-command-line-arguments, read 2026-10-29), written as a loop,
linear in the argument - then caret-escapes each cmd.exe metacharacter ``()[]%!^"`<>&|;, *?`` twice, cross-spawn's
`escapeArgument` for a shim, in the 7.x line (the `cross-spawn@7.0.6` tarball, `lib/util/escape.js`, re-read 2026-12-08; the
repo is `https://github.com/moxystudio/node-cross-spawn`, and `master` no longer has `lib/` - see 'cross-spawn 8.0.0' below).
All 14 measured values - a JSON quote, `%VAR%`, carets, `&` and `|`, runs of backslashes before a quote and the end, an empty
argument, Unicode - came back unchanged (`tests/claude-cli.test.js`).

The command name is read once and stays bare (2026-11-18, from how Node builds the line, not a new measurement): with
`shell: true` Node runs `cmd.exe /d /s /c "<line>"`, so cmd looks the program up from the first token and only the
ARGUMENTS get the second read, by the shim's `%*`. A caret-escaped name (`^"npm^"`) names no program. `runClaude`'s
fallback has always written `claude` bare; `spawnArgs` (`scripts/core/cmd-line.ts`, used by fetch and sign-in) does the
same and drops a `cmd /c` in front. NOT RUN: a real Windows run of fetch and of sign-in through `spawnArgs`.

One read or two (2026-11-18): the second caret level is right only for a `.cmd` or `.bat` shim, which reads the line again
through `%*`. A real `.exe` such as `uvx` or `docker` gets the one cmd.exe read, so two levels would reach its argv as
`^--help^` and every Windows `uvx` or `docker` fetch would fail. `spawnArgs` therefore uses `cmdArg` (two levels) when
the command name is `npm`, `npx`, `pnpm` or `yarn` or ends in `.cmd` or `.bat`, and `cmdArgOnce` (one level) otherwise.
Source: cross-spawn's `escapeArgument(arg, doubleEscapeMetaChars)` escapes the metacharacters once and again only when the
flag is set, and `parse.js` sets it only for a cmd-shim, never for a `.com` or `.exe` (the `cross-spawn@7.0.6` tarball,
`lib/util/escape.js` and `lib/parse.js`, read 2026-11-18, re-read 2026-12-08: `needsDoubleEscapeMetaChars` is true only for a
resolved `node_modules/.bin/<name>.cmd`).
The shim test now goes by the resolved file, as cross-spawn does (2026-11-18): a name that is `npm` but resolves to a
Volta `npm.exe` is a real program and would break under two levels. `resolveOnPath` (`scripts/core/cmd-line.ts`) finds
the file the way cmd.exe does - the PATH directories in order, each PATHEXT extension in turn (default
`.COM;.EXE;.BAT;.CMD`), `PATH` and `PATHEXT` found in any case with the last matching key winning, the spawn cwd tried first for a
bare name, a relative name taken from that cwd, quotes on a PATH entry stripped - and fetch and sign-in pass `spawnArgs` its answer: a `.cmd` or `.bat` is a shim, any other file
is not. The name rule (`npm`, `npx`, `pnpm`, `yarn`, `*.cmd`, `*.bat`) stays as the fallback when the name resolves to
no file. NOT RUN: a real Windows run of a `uvx` or `docker` fetch through `cmdArgOnce`, and of a Volta `npm.exe`.

**cross-spawn 8.0.0 (npm `latest` since 2026-11-29; read from the tarball and the registry, 2026-12-08).** `npm view cross-spawn`
dist-tags: `latest` 8.0.0 (published 2026-11-29T05:12Z), `7x` 7.1.2 (2026-11-29T03:57Z), `6x` 6.0.10; the 7.0.6 this file read
first is from 2024-11-18. The repository is still `https://github.com/moxystudio/node-cross-spawn` (the registry's
`repository.url`), but the sources moved from `lib/` to `src/` (`src/parse.js`, `src/util/escape.js`, `src/util/validate.js`). The
scheme changed: a `.bat` or `.cmd` (`/\.(?:bat|cmd)$/i`) gets `escapeBatchArgument` - each argument quoted, a quote doubled, `%`
neutralised, and no caret escapes at all ('Instead of escaping meta chars with ^, we rely on double quotes ... the same
approach taken by Rust after BatBadBut (CVE-2024-24576)'); any other command run through cmd.exe gets `escapeArgument`, the
metacharacters caret-escaped once, never twice. So the two-level caret escape this plugin writes for a shim (`cmdArg`,
`scripts/core/cmd-line.ts`) is cross-spawn 7.x's, and no longer what cross-spawn does. NOT CHANGED here: the code; whether a Windows
`.cmd` shim reads a caret-escaped or a quoted line correctly was measured only for the 7.x form (2026-11-18, section above).

## Windows - 0.4.0 (measured 2026-11-12, Windows 11 on ARM64, Claude Code 2.1.309, node 22.23.3)

The released 0.4.0 (`2e6e0ea`), cloned from GitHub into the Parallels VM and run through `prlctl exec` (SYSTEM):

- A headersHelper runs with `CLAUDE_CODE_MCP_SERVER_NAME` set, so helper 4 sends the key: a stand-in helper registered
  at user scope was run once per `claude mcp get`, with the server's name and URL in its environment, and its header
  reached the stub. At project scope it ran only once the account trusted the folder under the key `C:/x/proj` (the
  folder with `/`, as `account.js` `projectEntry` reads it); a trust entry under `C:\x\proj` left the folder untrusted
  and the helper unrun. The matrix's `trust()` wrote the `\` key until this run, which failed K1-K4, K6, W4 and X7.
- `claude mcp get` prints `Status: × Failed to connect` (and `√ Connected`) where macOS prints `✘` (and `✔`); the
  `Issue:` line for a refused key is word for word the macOS one, so `apply.REFUSED` matches it. `fetch.js` passes the
  Status line on as written.
- Git for Windows installs with `core.autocrlf=true` in its system gitconfig, so a clone - `claude plugin install`'s
  included - checks out CRLF except where `.gitattributes` says `eol=lf` (only `scripts/copied/mcp-headers.js`). A CRLF
  `mcp-bridge.js` is the same bridge: `roots.js` and lint compare through `digestOf`, and its first-line pattern
  takes a CR.
- npm test on a CRLF clone: 529, 513 pass, 1 fail, 15 skip (8 darwin-fixture tests NOT RUN on a Windows host, the
  7 skipped before); the one failure, the catalog's serialize check reading CRLF, was fixed and its file re-run there
  (4 of 4). Matrix on an LF clone: 79, 69 pass, 0 fail, 10 NOT RUN (macos-control x2: not darwin; the
  windows-control start: no interactive desktop for SYSTEM; sentry local: no token; github local: docker not on PATH;
  typescript-language-server and csharp-ls: not on PATH; W2, W4 with alfred-code and W5: no alfred-code 3.2.1 beside
  the copy). B1 started the bridge for real, followed a changed slug after a restart and served a child folder.
- The first run's other failures were test shapes, fixed in the tests: helper commands expected in `\` (the apply writes
  `/` on win32, `entries.js` `shellArg`), SYSTEM's `TEMP` of `C:\WINDOWS\TEMP` against the real `C:\Windows\Temp`
  (the runs set `TEMP` to a folder of the right case), CRLF in the ask-block parser and two file checks, and fresh
  serena still expecting 0.2.0's `<home>\.serena`.

## windows-mcp 0.9.0 - the overlay recovers (read 2026-12-08)

The catalog pins 0.9.0. Read from the wheel at https://pypi.org/project/windows-mcp/0.9.0/
(`windows_mcp-0.9.0-py3-none-any.whl`, sha256 `f9e464e2e3edc48daee67f51568a15a1b283a4efd84caece5bd433dfed6c1682`,
uploaded 2026-11-22):

- `windows_mcp/desktop/control_overlay.py` `change()` (`:309`) still waits `_ACK_TIMEOUT_SECONDS` (3.0, `:34`). On a miss it
  puts the prior state back, sets `self.missed_ack = True` and raises 'AI control indicator did not acknowledge state
  change' (`:357-376`) - it no longer sets `self.error`, and the comment says it leaves 'the thread runnable for a later
  change()'.
- The overlay thread clears `missed_ack` once the latest state is applied (`:541-543`: 'Once the latest state is on
  screen, a later attempt may take a lease again').
- `is_healthy()` (`:671`) needs `missed_ack` clear and `self.error` None (`:680-685`). `self.error` is set only when the
  overlay thread itself fails (`:549-552`), and that one still lasts for the process.
- No mutex or single-instance guard anywhere in the package.

So a missed confirmation fails that one call and the next applied state heals the server; two windows-mcp on one desktop
still each hook input and draw an overlay, so the `windows-mcp-one-per-desktop` advice stays, with its symptom moved to
0.9.0's. Not reproduced: two servers would drive the signed-in desktop of the test VM.

## windows-mcp 0.8.8 - the sticky overlay failure (read 2026-10-29)

The `windows-mcp-one-per-desktop` fix row (advice only) rests on the 0.8.8 wheel from
https://pypi.org/project/windows-mcp/0.8.8/ (sha256 matching PyPI's; 0.8.8, uploaded 2026-10-10, is the newest release)
and https://github.com/CursorTouch/Windows-MCP:

- `windows_mcp/desktop/control_overlay.py` `change()` (`:237`) waits `timeout=3.0` (`:276`) for the overlay thread to
  apply a state; on a miss it sets `self.error` (`:281`) under the comment 'Make the failure sticky so health checks can
  never grant a new AI lease with an invisible indicator'. The overlay thread's own failure sets it too (`:375`).
  Nothing clears it.
- `is_healthy()` (`:469`) needs `indicator.error is None` (`:477`).
- `windows_mcp/desktop/control.py` `_recover_after_rehook` (`:412`) leaves the `unavailable` state only when the health
  probe passes (`:421`), as does the lease check (`:540`).
- `windows_mcp/__main__.py` starts the overlay once in the server's lifespan and hands the controller its health probe
  (`:336-337`); it stops it only at shutdown (`:348`).
- No mutex or single-instance guard anywhere in the package.

So one missed confirmation leaves that server process 'unavailable' for its life, while `/mcp` shows it connected
(stdio); a new Claude Code session starts a new process. A second windows-mcp on the same desktop (each with its
low-level input hooks and overlay window) is the likely trigger - not reproduced: the test VM's `prlctl exec` has no
signed-in desktop.

alfred-code launches windows-mcp from plugins: its v2.9.0 `.claude-plugin/marketplace.json` lists `windows-control`
(mcpServers `windows-control`) and `windows-desktop` ('RETIRED in 2.4.0 - renamed windows-control', mcpServers
`windows-desktop`), both through `desktop-launch.js` with `windows-mcp==0.8.8`; v2.10.0 is the last to list them,
v2.11.0 lists neither, and alfred-tools is first listed in v3.0.0 - so no marketplace version lists both. A plugin
whose id the marketplace dropped stops loading and says so only in `plugin list --json`'s `errors`
(`docs/plugin-cli-evidence.md` S13, S25), so `inventory.windowsMcpServers` counts these plugins only enabled and with no
`errors` (a stale marketplace clone still loads them), beside the registrations that start here (M2, M3, M7 above).

Measured 2026-10-29 on this change (0.1.4, after its review fix): macOS arm64, Claude Code 2.1.312 - `npm test` 289: 288 pass, 1 skip;
`npm run matrix` 63: 59 pass, 0 fail, 4 NOT RUN (the win32-only windows-control cases; github and sentry local need
their keys). Windows 11 on ARM64, Claude Code 2.1.309, node 22.23.3, uv 0.13.4 - `npm test` 289: 282 pass, 0 fail, 7
skip; `npm run matrix` 63: 56 pass, 0 fail, 7 NOT RUN (the macos-control cases; windows-control's start, no interactive
desktop; sentry's key; github's docker; the two LSP binaries). The matrix case 'fix windows-mcp-one-per-desktop' passes
on both: two real registrations are reported once, blocked, asked nothing, and left byte-identical. Linux NOT RUN (the
user's ruling: the row is win32-only and its logic is OS-independent). The live two-server state is NOT RUN: no
interactive desktop on the test VM.

## Claude Code - a plugin off for one project, and this folder's own .mcp.json approval (measured 2026-10-30, Claude Code 2.1.312, macOS arm64)

A throwaway `HOME` and `CLAUDE_CONFIG_DIR`, a directory marketplace `mk` with three one-command plugins (`pp`, `qq`,
`rr`). Each probe starts a logged-out session in the folder named (`claude -p hi --output-format stream-json
--verbose`) and reads its `init` event's `plugins` for the plugin's name.

- P1: `pp` installed `--scope user` (user `settings.json` `enabledPlugins` `true`); the project's
  `.claude/settings.json` `{ "enabledPlugins": { "pp@mk": false } }` - not loaded, its command absent; the same in
  `.claude/settings.local.json` - not loaded; the user setting stays `true`; `plugin list --json` there reads
  `enabled: false`.
- P2: the project's `settings.json` `false` and `settings.local.json` `true` - loaded.
- P3: `claude plugin disable pp@mk --scope project` - 'Successfully disabled plugin: pp (scope: project)', the
  project's `settings.json` `false`, user `true`; in a fresh project `--scope local` - its `settings.local.json`
  `false`, user `true`, not loaded there. `qq` installed `--scope project` (`settings.json` `true`) with
  `settings.local.json` `false` - not loaded; `rr` installed `--scope local` (`settings.local.json` `true`) with
  `settings.json` `false` - loaded.
- P4: a git repository with a folder `sub`, `pp` at user scope, the session started in `sub`: the repository root's
  `.claude/settings.local.json` `false` - not loaded (in the root too); `sub/.claude/settings.local.json` `false` - not
  loaded; the root's `.claude/settings.json` `false` - loaded; `sub/.claude/settings.json` `false` - not loaded.
  `claude plugin disable pp@mk --scope local` run in `sub` writes the root's `.claude/settings.local.json`.
- P5: in `sub`, the root's `settings.local.json` `false` over `sub`'s `settings.local.json` `true` - not loaded; the
  root's `true` over `sub`'s `settings.local.json` `false` and `settings.json` `false` - loaded.
- P6: an install row whose own scope's file holds no key. `rr` (`--scope local`) with its `settings.local.json`
  emptied: the project's `settings.json` `true` - loaded, `false` - not loaded, no key anywhere - not loaded (`plugin
  list --json` reads `enabled: false`). `qq` (`--scope project`) with no key in the project's files: user `true` -
  loaded, user `false` - not loaded, no key anywhere - not loaded. `pp` (`--scope user`) with user `false` and a
  project's `settings.json` `true` - loaded there.
- M8: a server in the session folder's own `.mcp.json`, by M7's rules: nothing set - `claude mcp list` '⏸ Pending
  approval'; `disabledMcpjsonServers` in `.claude/settings.local.json` - `claude mcp get` '✘ Rejected (see
  disabledMcpjsonServers in settings)'; `enableAllProjectMcpServers` in the user `settings.json` - started ('Failed to
  connect' for a server that exits at once).

So a plugin loads by the first boolean `enabledPlugins[<id>]` in: the trust root's `settings.local.json` (the git root,
else the folder), the session folder's `settings.local.json`, its `settings.json`, then the user settings - whatever
scope its install row is at (P6); no key anywhere - not loaded. The first three are the file list the approvals above
read (M7). The inventory keeps it as `enabledHere` beside `enabled` (the install scope's own reading, which configure
and update act on); only `windowsMcpServers` reads it, with the folder's own server's `approval` (M8), and counts one
plugin id once, at its nearest install row - one id can hold rows at two scopes (`docs/plugin-cli-evidence.md` S28).

Measured 2026-10-30 on this change (0.1.5, after its review fix): macOS arm64, Claude Code 2.1.312 - `npm test` 296: 295
pass, 1 skip; `npm run matrix` 63: 59 pass, 0 fail, 4 NOT RUN (the win32-only windows-control cases; github and sentry
local need their keys). Windows 11 on ARM64, Claude Code 2.1.309, node 22.23.3, uv 0.13.4 - `npm test` 296: 289 pass, 0
fail, 7 skip; `npm run matrix` 63: 56 pass, 0 fail, 7 NOT RUN (the macos-control cases; windows-control's start, no
interactive desktop; sentry's key; github's docker; the two LSP binaries) - the same NOT RUN set as 0.1.4, by name.
Linux NOT RUN (the 0.1.4 ruling carried over: the change is path joins and JSON reads, OS-independent). A2 (a pending
project server beside a same-name user or parent server) NOT RUN: no catalog route writes a project-scope windows-mcp.

## Relative data folders - the probe (measured 2026-11-10, macOS arm64)

`tests/probes/relative-root.js` (node 24.11.0, darwin arm64): each row launched as `plan.js` builds it at project scope,
its data folder `.alfred-tools/<name>`, over stdio, from a throwaway folder `R` and then from `R/child`, under a
throwaway HOME. The pins: serena-agent 2.1.0 (uvx, Python 3.13, cut-off 2026-10-20), mcp-memory-service[sqlite] 12.4.0
(cut-off 2026-11-04), @playwright/mcp 0.0.83 with Google Chrome (`--headless` added for the run), appium-mcp 1.99.1.

```text
RESULT serena root pass R/.alfred-tools/serena/serena_config.yml
RESULT serena child pass R/child/.alfred-tools/serena/serena_config.yml
RESULT memory root pass R/.alfred-tools/memory/memory.db
RESULT memory child pass R/child/.alfred-tools/memory/memory.db
RESULT playwright-chrome root pass R/.alfred-tools/playwright-chrome/Local State
RESULT playwright-chrome child pass R/child/.alfred-tools/playwright-chrome/Local State
RESULT appium root fail - no device
RESULT appium child fail - no device
```

- serena writes `serena_config.yml` into `SERENA_HOME` at start, memory creates `memory.db` at start, and Playwright
  writes the profile's `Local State` once `browser_navigate` opens the browser. A pass means the file landed under
  `<the folder it started in>/.alfred-tools/<name>` and no other new copy appeared under HOME or `R`. The four
  Playwright rows share the package and its `path.resolve`, so the Chrome run stands for msedge, firefox and webkit.
- appium-mcp 1.99.1 writes nothing without a device (`appium_screenshot` answers an error with no session), so its flag
  rests on its source, read and not run (O3): `dist/utils/paths.js:12-21`, `resolveScreenshotDir()`, joins a relative
  `SCREENSHOTS_DIR` with `process.cwd()`; `dist/tools/interactions/page-source-file.js:12` resolves `PAGE_SOURCES_DIR`
  with `path.resolve`, against the cwd. Its README says the same (the env table, and 'relative paths are resolved from
  the current working directory'). Read from the npm tarball `appium-mcp@1.99.1`
  (https://www.npmjs.com/package/appium-mcp/v/1.99.1; repository https://github.com/appium/appium-mcp) on 2026-11-10.
- Set from it in `catalog/tools.json`: `locations.relative: true` for serena, memory, the four Playwright rows and appium,
  pinned in `tests/catalog.test.js`. A pin bump of any of them runs the probe again (`--list` prints the tool names the
  calls rely on).
- Windows: NOT RUN (the user's Windows VM). Linux: NOT RUN. serena on Windows is unaffected: at project scope its home is
  written `${USERPROFILE}\.serena`, never relative.
- A data folder written relative lands in each folder Claude starts in, a child or a subfolder included (the M1 and M4
  measurements above); fix row `data-folder-ignore` keeps such a folder out of git where nothing else does.

## alfred-code's folder - what the location rules read (read 2026-11-10, alfred-code 3.9.2)

- Set up in a project: alfred-code enabled for it (`scripts/inventory.js`, `alfredCodeEnabled`) and
  `<project>/.alfred/.gitignore` there. alfred-code writes that file as its data root's one ignore
  (`stack/mcp/data-root.js:162`, `dataIgnoreText`): `*` (or `/*` when the docs live under the root) and `!/.gitignore`,
  plus `!/.variables` at project and user scope. Nothing else under `.alfred` is re-included but the docs folder, so
  `.alfred/<name>` stays out of git. If a later release re-includes more, the 'kept out of git by alfred-code' description
  and matrix case W5 are wrong: run W5 again on a version bump of alfred-code.
- Its own entries under `.alfred`, never a data folder (`scripts/entries.js`, `ALFRED_ENTRIES`): `docs`, the docs root
  (`stack/hooks/layout.js:978`); `state` and `statistics` (`:41-42`); `workspace`, the workspace link file (`:328`); and
  `flow`, a 2.x folder its migration still reads (`:113`). The registration name rule allows no leading dot, so
  `.secrets` and `.variables` cannot collide.
- In 0.1.x a key in its store reached a registration only at local and user scope (apply.js, through its engine); 0.2.0
  reads that store for names only ('alfred-code 3.9.2 - the secret guard and the stop hook', below). No MCP server
  reads the store itself (the key report of 2026-11-10: a project-scope `${GITHUB_PERSONAL_ACCESS_TOKEN}` unset in the
  environment sent a bare 'Bearer ', and GitHub answered 400).

## Claude Code - headersHelper (read 2026-11-10, https://code.claude.com/docs/en/mcp; Claude Code 2.1.322)

What 0.2.0's `mcp-headers.js` (D4) and the fix rows `key-to-helper`, `helper-missing`, `helper-stale` and
`root-ignore` rest on.

- From the docs: `headersHelper` applies to `http`, `sse` and `ws` servers; stdio is not listed. The command must write
  a JSON object of string pairs to stdout; Claude Code runs it in a shell and gives up after 10 seconds; its headers
  override static `headers` of the same name. It runs on each connection, at session start and on reconnect, and again
  after a 401 or 403 before one retry; the server is marked as needing authentication only if that retry fails too. An
  `Authorization` header from it is the server's credential, with no OAuth fallback.
- Working directory, from the docs: a project `.mcp.json` or a local-scope server - 'the project directory the server
  is declared in'; user scope - the configuration directory, `~/.claude` unless `CLAUDE_CONFIG_DIR` is set. Before
  v2.1.238 the helpers of user-scope, managed and claude.ai connector servers ran from the directory Claude Code
  started in. The docs give no first release for `headersHelper` itself.
- Environment, from the docs: the helper gets `CLAUDE_CODE_MCP_SERVER_NAME` and `CLAUDE_CODE_MCP_SERVER_URL`. For a
  server in a project `.mcp.json` Claude Code removes every variable whose name looks like a credential (`TOKEN`,
  `SECRET`, `PASSWORD`, `KEY`, `AUTH`) - 'have the script read its credential from a file or a credential store'. That
  is why the helper reads `.mcps-secrets` and D9 refuses a setting with such a name.
- First release of the two variables - read 2026-11-11, https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md,
  under 2.1.85: 'Added `CLAUDE_CODE_MCP_SERVER_NAME` and `CLAUDE_CODE_MCP_SERVER_URL` environment variables to MCP
  `headersHelper` scripts'. Helper 2 prints a header only when the name is set, so a run by hand prints `{}`; 2.1.85 is
  well before the 2.1.238 trust rule the helper already needs, so no supported Claude Code loses its key. MEASURED
  2026-11-11 by `tests/probes/headers-helper.js` on helper 2 (Claude Code 2.1.322, macOS arm64): 14 of 14 pass - the
  header reached the stub at project, local and user scope, so the name is set even where credential-like variables
  are removed.
- Trust, from the docs: for a project `.mcp.json` or local-scope server the helper runs only after the trust dialog is
  accepted for the project directory the server is declared in; a parent folder's trust does not count; until then the
  server connects with its static `headers` alone. `projects["<path>"].hasTrustDialogAccepted` in the account file is
  that trust - `fix.js` notes it (`trusted` in the inventory).
- Measured by `tests/probes/headers-helper.js` (Claude Code 2.1.322, macOS arm64, a throwaway HOME and
  `CLAUDE_CONFIG_DIR`, a stub HTTP MCP server recording whether each request's `Authorization` equals a fake value):
  `claude mcp add-json` stores `headersHelper` unchanged at project, local and user scope; `claude mcp get` ran the helper
  and the header reached the server for all three; the helper ran in the declaring project folder for project and local
  scope, and in the configuration folder for user scope; a helper path that does not exist, and an untrusted folder,
  left the server connecting without the header; a session started in a child folder of the declaring folder connected
  without the header and did not run the helper - with the root trusted, with the child trusted too, and with the root
  a git repository. Not measured: an interactive session in that child.
- M1 - MEASURED 2026-11-11 by the probe case `child-root-absolute` (Claude Code 2.1.322, macOS arm64): a project
  registration whose `headersHelper` names the helper by absolute path, in a session started in a child folder of the
  declaring folder (the root trusted), connected without the header and did not run the helper - the same as the
  relative form. So `asks.PARENT_HELPER_IN_CHILD` is `false`: an absolute path does not carry a parent's key into a
  child session.

- `${VAR}` in a registration (0.4.0, F2) - read 2026-11-11, https://code.claude.com/docs/en/mcp: `.mcp.json` expands
  `${VAR}` and `${VAR:-default}` in `command`, `args`, `env`, `url` and `headers`, from the environment Claude Code
  starts with - not from a file. `headersHelper` changes headers only. So neither puts a value from `.mcps-secrets`
  into a hosted server's URL; 0.4.0's bridge does.

## mcp-remote 0.16.0 (read 2026-11-12, never run)

What 0.4.0's `mcp-bridge.js` (F4) rests on. https://www.npmjs.com/package/mcp-remote and
https://github.com/geelen/mcp-remote; the published tarball of 0.16.0 (`npm pack mcp-remote@0.16.0`), unpacked and read.

- The registry: 0.16.0 published 2026-11-02T05:25:09Z; bin `mcp-remote: dist/proxy.js`, `mcp-remote-client:
  dist/client.js`. Every newer release (0.16.1 2026-11-05 to 0.16.6 2026-11-11) was under 7 days old on 2026-11-12, so
  the pin is 0.16.0 with cut-off `2026-11-11T23:59:59Z`.
- `--header Name:Value` (`parseHeaderLine`, `^([A-Za-z0-9_-]+):\s*(.*)$`) - each value then goes through
  `substituteEnvVars`, which replaces `${NAME}` from mcp-remote's own environment and logs 'Replacing ${NAME} with
  environment value in header ...' - the variable's name, never its value. The log line 'Using custom headers:' joins
  `Object.keys(headers)`: the header names only. So the bridge passes `Authorization:${<variable>}` on the command line
  and the value in the environment.
- The README's own advice is the same: `"Authorization:${AUTH_HEADER}"` with `"AUTH_HEADER": "Bearer <auth-token>"` in
  `env` - 'spaces OK in env vars' - because some Windows clients do not escape spaces in `args`; and it warns that a
  credential in the process arguments can be read from the process list.
- `--transport` takes `sse-only`, `http-only`, `sse-first` or `http-first`; the bridge passes `http-only`.
- A URL that is not HTTPS exits 1 ('Non-HTTPS URLs are only allowed for localhost or when --allow-http flag is
  provided'): `http:` is allowed only for `localhost` and `127.0.0.1`, or with `--allow-http`, which the bridge never
  passes.
- No flag turns its OAuth fallback off: a 401 starts a browser sign-in. The bridge never sends a request with no
  `Authorization` header - a missing key exits before `npx` starts - and Sentry answers 200 to any `Sentry-Bearer` key
  at connect (F6, under 'Sentry').

## Claude Code - a refused key (measured 2026-11-11, Claude Code 2.1.322, macOS arm64)

- Measured by `tests/matrix/field-fixes.test.js` X7 and a scratch probe beside it: a throwaway HOME and
  `CLAUDE_CONFIG_DIR`, github's hosted route registered at local scope against the stub in `tests/fake-mcp-http.js`, the
  folder trusted, the key filled in `.alfred-tools/.mcps-secrets`, then `claude mcp get github` and `claude mcp list`.
- The helper's header reached the stub in every keyed case. What `claude mcp get` printed:
  - the stub answering 401 with `WWW-Authenticate: Bearer`: `Status: ✘ Failed to connect` and `Issue: Server rejected
    the Authorization header minted by the configured headersHelper (HTTP 401). Check that the helper command returns a
    valid credential for this MCP endpoint — OAuth fallback is disabled when the helper supplies Authorization. Error
    detail: ...`;
  - 403: the same, with `(HTTP 403)`;
  - 500: `Issue: HTTP 500: Error POSTing to endpoint:`;
  - the stub closed: `Issue: ECONNREFUSED: Unable to connect. Is the computer able to access the url?`;
  - no key filled, so the helper printed `{}`, and a 401 from a stub with no OAuth metadata: `Issue: Dynamic Client
    Registration rejected (HTTP 401):`. What a real server that offers OAuth shows there is not measured; the
    reconnect line's 'needs authentication' rests on the docs (`docs/sources.md` 'Claude Code - headersHelper').
- The `Status:` line is `✘ Failed to connect` in every failing case, so it cannot name a refused key; the `Issue:` line
  can. `apply.REFUSED` matches 'Server rejected the Authorization header minted by the configured headersHelper (HTTP
  401)' or '(HTTP 403)' and nothing else. `claude mcp list` prints the same reason after an em dash.
- Once in six keyed runs, the first `claude mcp get` in a fresh world printed the `Status:` line with no `Issue:` line,
  and `claude mcp list` no line for the server; X7 asks a second time when the first answer has no reason. A read-back
  that meets that answer prints the reconnect line and no refused line.

## Claude Code - the plugin's data folder and its install folder (2026-11-10)

- `${CLAUDE_PLUGIN_DATA}` - read 2026-11-10, https://code.claude.com/docs/en/plugins-reference: it is
  `~/.claude/plugins/data/<id>/`, 'created on first reference and kept across plugin updates', substituted 'anywhere in
  the Markdown body' of command content, not present in the Bash tool's environment, and deleted when the plugin is
  uninstalled from the last place it is installed (unless `--keep-data`). So the four commands write
  `--data "${CLAUDE_PLUGIN_DATA}"` on each script call (lint-checked), and the roots map `roots.json` lives there; lost
  on uninstall, the commands fall back to the standard roots and those a managed registration points into (D6).
- `installPath` in `claude plugin list --json` - measured 2026-11-10, Claude Code 2.1.322, a throwaway HOME and
  `CLAUDE_CONFIG_DIR` with a local marketplace of one plugin holding an `.mcp.json`: each row carries `installPath`, the
  versioned cache folder `<config>/plugins/cache/<marketplace>/<plugin>/<version>`, which holds the plugin's `.mcp.json`;
  the row also lists the plugin's `mcpServers` and, for a directory source, `readFromFolder`. `scripts/inventory.js`
  reads the servers from `installPath` (its `.mcp.json` and the manifest's `mcpServers`); the inventory on that
  throwaway found the plugin's hosted server and matched it to the context7 row.

## Claude Code - claude.ai connectors as tool names (seen 2026-11-10)

- A claude.ai connector the session has loaded shows as tools named `mcp__claude_ai_<Name>__<tool>`, spaces in the
  name written as `_` (a session here listed `Context7`, `Notion`, `Microsoft_Learn` and `Claude_Docs`). install passes
  those names as `plan.js --questions --connectors <Name>,<Name>` (D6). Not seen: the names claude.ai gives the GitHub,
  GitLab, Atlassian and Sentry connectors, so a name matches a row when, lower-cased with all but letters and digits
  removed, it starts with the row id ('Atlassian_Rovo' matches atlassian). A connector this session has not loaded is
  not seen; the first question says so.

## alfred-code 3.9.2 - the secret guard and the stop hook (read 2026-11-10, `../alfred-code`)

- The secret guard hard-blocks a command that names `.secrets` or `.sensitive-data` under its data root
  (`stack/hooks/guard-secret-value.js:237`); other files with credential-shaped names are shown masked.
  `.mcps-secrets` is not in that list, so the plugin's own key file is not guarded by it - which is why no command
  line names a key file and `mcp-headers.js` reads the file in its own process. Revisit when alfred-code adds
  `.mcps-secrets` to its list.
- The stop hook rejects a question whose text tells the user to type into Other (`stack/hooks/guard-stop-contract.js:1530`,
  `OTHER_RE` = `\b(?:in|into|via|through|using) (?:the )?['‘’]?Other\b|\btype (?:it|them|\w+) (?:in|into)\b[^.]{0,20}\bOther\b`)
  and one without exactly one '(Recommended)' option; 'a typed value is asked in plain prose that ends the turn'.
  `tests/ask-texts.js` copies the pattern and `tests/lint.js` holds every question the walk can put, and every line of
  a command, to it and to the phrase 'under Other', which it does not match.
- `.alfred/.gitignore` ignores everything in `.alfred` but itself and a few named files
  (`stack/mcp/data-root.js:122-185`), so a file this plugin puts in an `.alfred` root - the key file, the helper, the
  record - is never committed, and the plugin writes no `.gitignore` there. A teammate's clone then lacks the helper a
  project-scope server names; fix row `helper-missing` writes it.

## Cursor and Serena - one list, both apps (measured and read 2026-11-12 and 2026-11-13)

The facts the 0.5.0 design rests on (`docs/superpowers/specs/2026-11-13-one-list-both-clients-design.md`, F1-F15,
machine-local). Measured under a throwaway `HOME` and `CLAUDE_CONFIG_DIR` unless a line says read. Versions: Claude
Code 2.1.309-2.1.323, Cursor CLI 2026.11.11-b912975, Serena 2.1.0, mcp-remote 0.16.0; macOS arm64 unless a line names
Windows 11 ARM64.

- **F1 - Cursor's files** (read 2026-11-13, `https://cursor.com/docs/context/mcp`). Project `.cursor/mcp.json` and
  global `~/.cursor/mcp.json`, both `{"mcpServers": {...}}`. The page names no other file, no `.mcp.json` and no
  setting that points elsewhere.
- **F2 - A symlinked `.mcp.json`** (measured 2026-11-13, Claude Code 2.1.323, macOS). `claude mcp list` reads through
  it. `claude mcp add-json -s project` and `claude mcp remove -s project` fail with `SymlinkWriteRefusedError: Refusing
  to write through symlink`, and the target is unchanged.
- **F3 - A hard-linked `.mcp.json`** (same run). After `claude mcp add-json -s project` the file has a new inode and
  one link, and the other name keeps the old content: the CLI writes a new file over the old.
- **F4 - Windows links** (measured 2026-11-12, Windows 11 ARM64, Developer Mode off, a standard user). `fs.symlinkSync`
  fails with EPERM, and `mklink` says 'You do not have sufficient privilege'.
- **F5 - Cursor CLI reads Claude Code's entry shape** (measured 2026-11-12, Cursor CLI 2026.11.11, macOS and Windows 11
  ARM64).
  - Accepted as written: `type: "stdio"` with `command`, `args`, `env`, and `type: "http"` with `url`.
  - Stdio servers start in the project folder.
  - Expanded in `env`: `${HOME}`, `${USERPROFILE}`, `${env:NAME}` and `${NAME:-default}`. Not expanded:
    `${workspaceFolder}`.
  - Ignored with no error: `headersHelper`, so a hosted keyed entry connects with no key.
  - Re-asked: a server's approval (`agent mcp enable`), whenever its entry changes.
- **F6 - The bridge in both apps** (measured 2026-11-12, both OSes). One entry, `node <root>/mcp-bridge.js <url>
  <KEY> <SCHEME> mcp-remote@0.16.0`, ran under Cursor CLI and Claude Code 2.1.309 and 2.1.322. The key from
  `.mcps-secrets` reached a stub server on every `/mcp` request (24 of 24 under Cursor, 10 of 10 under Claude Code).
  Only mcp-remote's OAuth discovery request (`/.well-known/...`) went without it. The URL there was a plain one with no
  `{NAME}` segment.
- **F7 - Serena 2.1.0 tool allow-list** (measured 2026-11-13, macOS, uvx with the catalog's cut-off). A context with
  `fixed_tools: [initial_instructions, get_symbols_overview, find_symbol, find_referencing_symbols,
  find_implementations, find_declaration]` exposes exactly those six. `find_referencing_symbols` on a TypeScript
  function found its use in another file. The context template says `fixed_tools` cannot be combined with
  `excluded_tools` or `included_optional_tools`.
- **F8 - Serena delivers its instructions through a tool** (same run). Its MCP `initialize` answer carries one line,
  telling the model to call `initial_instructions`. The context's `prompt` reaches the model only through that tool, so
  an allow-list without it never delivers the prompt.
- **F9 - Serena's base modes** (same run).
  - `<SERENA_HOME>/serena_config.yml` lists `base_modes: [interactive, editing]`, and `--mode` overrides only
    `default_modes`. So by default the manual describes edit tools the allow-list removed: `replace_symbol_body`,
    `rename_symbol`.
  - With `base_modes: []`, the manual (2,839 characters) names no tool outside the allow-list.
  - Serena writes the file at its first start, and it holds a generated `auth_secret`.
- **F10 - Cursor plugins** (read 2026-11-13, `https://cursor.com/docs/plugins`, `https://cursor.com/docs/reference/plugins`;
  forum reports linked in part B). They use their own format (`.cursor-plugin/plugin.json`). A command is a prompt
  file, with no documented way to run a script. Whether the CLI loads plugins is unclear. Nothing here depends on it;
  it is why part B is separate.
- **F11 - Cursor CLI has no add** (read 2026-11-13, `https://cursor.com/docs/cli/mcp`; re-checked 2026-12-08). `agent mcp`
  offers `list`, `list-tools`, `login`, `enable` and `disable`; there is no command that adds a server to `mcp.json`. The
  page documented `list` as an interactive menu.
  - **Re-checked 2026-12-08, measured:** `agent mcp --help` on Cursor CLI 2026.11.22-e9042b2 (macOS arm64) lists `login
    <identifier>`, `list`, `list-tools <identifier>`, `enable <identifier>` and `disable <identifier>` - still no add.
  - **The page moved:** `https://cursor.com/docs/cli/mcp` now answers `308` to `https://docs.grok.com/build/features/mcp-servers`
    (`curl -I`, 2026-12-08), and `https://cursor.com/docs` to `https://docs.grok.com/build`. `https://cursor.com/cli` carries a banner
    'Cursor is now Grok Build' and installs from `https://x.ai/cli/unified/install.sh`. So Cursor's own MCP pages cannot be read
    at the old URL any more; the measured help above is the evidence for `agent`.
  - **Not the same command:** the moved page documents `grok mcp add` (also `list`, `remove`, `doctor`) of the Grok Build
    Terminal UI. With `--scope project` it 'writes `.grok/config.toml`'; its servers sit under `[mcp_servers.<name>]`, and Grok
    'loads MCP configurations from `.cursor/mcp.json` and project `.mcp.json` files, plus `~/.claude.json`', merged below
    `config.toml`. It writes no `.cursor/mcp.json` and is not Cursor's `agent` (the page does not name `agent` or
    `cursor-agent`; the `grok` command was not installed here). The design stands: `scripts/cursor/cursor-mcp.ts` writes the two
    `mcp.json` files, and Grok Build reads them too. Whether `agent` becomes `grok` is open: watch the Cursor changelog.
- **F12 - Which project file the Cursor CLI reads** (measured 2026-11-13, Cursor CLI 2026.11.11-b912975, macOS arm64,
  a throwaway home). `agent mcp list` prints plain lines when no terminal is attached (`<name>: ready`, `<name>: not
  loaded (needs approval)`). A tree `ws/.cursor/mcp.json`, `ws/a/src` with none, `ws/b/.cursor/mcp.json`, and a global
  `~/.cursor/mcp.json`, listed from each folder:
  - **Not in git:** each folder reads its own `.cursor/mcp.json` only. From `ws/a` and `ws/a/src` only the global server
    loads; `ws`'s is not read.
  - **`ws` a git repo:** every folder inside it reads `ws/.cursor/mcp.json` only. `ws/b`'s own file is not read.
  - **`ws/a` a repo nested in the `ws` repo:** `ws/a` reads its own `.cursor/mcp.json` and not `ws`'s; with no file of
    its own, only the global one. A plain subfolder `ws/b` of the `ws` repo reads `ws`'s file and not its own
    (re-measured the same day with a file in each).
  - The global file loads everywhere.
  - So the CLI reads ONE project file, at the git root of the folder it runs in, or in that folder when it is not in
    git, and never merges parents. Claude Code loads every `.mcp.json` from the folder up to `/`, git or not
    (`docs/sources.md`, 'Claude Code - .mcp.json in parent folders'). Cursor staff call the CLI's git-root lookup a bug
    and say the CLI should read the current folder, as the IDE does (forum, 2026-01-28,
    `https://forum.cursor.com/t/agent-cli-doesnt-read-cursor-directory-from-current-working-directory-in-monorepo-subfolder/150169`).
    The IDE was not measured. A multi-folder `.code-workspace` reportedly loads no project file at all
    (`https://forum.cursor.com/t/project-cursor-mcp-json-not-loaded-in-multi-root-code-workspace/167648`).
- **F13 - mcp-remote 0.16.0's sign-in store** (read 2026-11-13 in the npm tarball's `dist`, the catalog's pin).
  - The folder is `path.join(process.env.MCP_REMOTE_CONFIG_DIR || ~/.mcp-auth, 'mcp-remote-v1')`; the `v1` is the
    store's format version, added by mcp-remote and not settable.
  - Each server's files are `<hash>_<file>` there: `tokens.json`, `client_info.json`, a renewal lease
    `refresh_in_progress.json`, and short-lived `code_verifier_<state>.txt` and `discovery_state_<state>.json`, deleted
    after 10 minutes when a sign-in is abandoned. They are written through a temporary file and a rename, with mode
    `0600`.
  - `<hash>` is an MD5 of the server URL, plus the authorize resource, the `--authorize-param`s, the custom headers, the
    client metadata URL and the token endpoint when given. Not the mcp-remote version, and not the folder.
  - Two processes for the same `<hash>` share one sign-in: `coordinateAuth` lets one run the browser leg while the
    other waits for its tokens, and a renewal takes the lease file (30 s lease, 200 ms poll), so only one process
    renews at a time.
  - The browser is opened through the `open` package (10.x), which on macOS runs `open <url>` found on `PATH`;
    `BROWSER` is only written to the debug log (corrected 2026-11-13, M3, from the first read). The URL is also logged
    ('Please authorize this client by visiting:').
  - A token is renewed 60 s before it ends (`TOKEN_EXPIRY_MARGIN_MS`), so a token living under a minute is renewed at
    every read (seen in M3's first run, with a 5 s token).
- **F14 - The hosted vendors let a client register itself** (measured 2026-11-13: an unauthenticated `POST` to each
  route's URL, then the public metadata it names). Atlassian (`https://mcp.atlassian.com/v2/mcp`), Sentry
  (`https://mcp.sentry.dev/mcp`) and GitLab (`https://gitlab.com/api/v4/mcp`) each answer 401 with a
  `resource_metadata` link, and their authorization server's `/.well-known/oauth-authorization-server` lists a
  `registration_endpoint` and PKCE `S256`. These are the three routes with `keyless: "oauth"`. A GitLab admin can turn
  registration off (`docs/sources.md`, GitLab).
- **F15 - What an AI session may read** (read 2026-11-13, `https://code.claude.com/docs/en/permissions.md`,
  `https://cursor.com/docs/context/ignore-files`).
  - Claude Code: file reads need no approval 'within the working directory and additional directories', and built-in
    read-only commands (`cat`, `head`, `grep` and others) run without a prompt in every mode, outside those directories
    too unless `permissions.blockReadsOutsideWorkingDirectories` is on. So a folder in the home is no safer than one in
    the project from a `cat`.
  - Claude Code: 'Read and Edit deny rules apply to Claude's built-in file tools, to file commands Claude Code
    recognizes in Bash, such as `cat`, `head`, `tail`, `sed`, and `tee`, and to the targets of Bash redirections'; not
    to 'a command that reads files without naming them, such as `grep -r pattern .`', nor to 'a Python or Node script
    that opens files itself'. `Read(//**/.env)` blocks 'any `.env` anywhere on the filesystem'.
  - Claude Code's sandbox (https://code.claude.com/docs/en/sandboxing.md, read 2026-11-18): 'Paths and domains from both
    sandbox settings and permission rules are merged into the final sandbox configuration', `Read` deny rules among
    them, and 'The limits apply to Bash, PowerShell, and Monitor commands and the processes they start'. It is 'off by
    default' (`/sandbox`, or `sandbox.enabled`) and runs on 'macOS, Linux, and WSL2'; 'On native Windows, Claude Code
    runs commands unsandboxed'. So `Read(//**/.mcps-secrets)` reaches a `grep -r` or a script only where the sandbox
    is on.
  - Cursor: 'Cursor automatically ignores files in `.gitignore`' for the Agent and `@` mentions, but 'The terminal and
    MCP server tools used by Agent cannot block access', and 'complete protection isn't guaranteed'. The page does not
    name the CLI.

- M3 - one sign-in for both apps through mcp-remote (measured 2026-11-13, macOS arm64, Claude Code 2.1.325, the real mcp-remote 0.16.0 from
  npm, a stub vendor on 127.0.0.1, `tests/fake-oauth-http.js`; `tests/matrix/cursor.test.js` M3). atlassian installed
  keyless for both apps at project scope wrote the same shared sign-in entry to `.mcp.json` and `.cursor/mcp.json`,
  `MCP_REMOTE_CONFIG_DIR` the project root. Started twice at once (two probe clients; no Cursor CLI on this machine),
  the vendor saw one `/register`, one `/authorize` and one `authorization_code` grant, and both listed tools. The
  tokens landed in `<root>/mcp-remote-v1/` (`*_tokens.json`, by name only), ignored by git, with
  `Read(//**/mcp-remote-v1/**)` in the account settings. Started twice at once again with the token due for renewal:
  one `refresh_token` grant, both listed tools. A second `CLAUDE_CONFIG_DIR` under the same home: `claude mcp get`
  connected with no new `/authorize`. F13 holds.
- Windows - 0.5.0 (measured 2026-11-14, Windows 11 on ARM64, `prlctl exec --current-user`; as SYSTEM the exec no longer
  starts). `npm test` 643, 599 pass, 0 fail, 44 skip. Matrix: B1, the Cursor file (M1; M5 - the shared sign-in entry
  starts through `cmd /c npx` with `MCP_REMOTE_CONFIG_DIR` set and reaches `/register`; M6 - a real 0.4.0 install
  updated; M4), field-fixes and fresh-install pass, 0 fail; keys K1-K2 pass. NOT RUN: the rest of keys, scenarios,
  starts and workspace - another workload's teardown killed every node process in the VM and stopped it (an idle
  `node -e` probe died at the same instant, exit 0x40010004). NOT RUN: M3 (its stand-in browser replaces macOS's
  `open`; on Windows mcp-remote opens the browser through PowerShell), so one sign-in for both apps is proved on macOS
  only; M2 and M7 (no Cursor CLI). The first run's failures were the tests' own: expected paths joined with `/`, a
  local entry looked up under the `\` key, and `sh` for unpacking 0.4.0 (29f48ec).

## Windows - `..` in a path (read 2026-11-18)

https://learn.microsoft.com/en-us/dotnet/standard/io/file-path-formats, 'Path normalization': 'Almost all paths passed
to Windows APIs are normalized', and normalization 'Evaluates relative directory components' - for a double period
'the current segment and the parent segment are removed'. It works on the text, before the file system: on Windows
`<dir>\<link>\..\x` names `<dir>\x` whatever `<link>` points to, where POSIX follows the link and takes its target's
parent. So the temp-folder write fence (`scripts/core/temp-write.ts`) refuses `<tmp>/<link to outside>/../x` on
macOS and Linux and writes `<tmp>\x` on Windows - inside the checked folder both ways. The first CI run of the fence
(run 44351035493, 2026-11-18) failed two tests that expected the POSIX refusal on Windows.

## Node - running `.ts` and the TypeScript tools (read and measured 2026-11-14, macOS arm64)

The facts the TypeScript restructure rests on (`docs/superpowers/specs/2026-11-14-typescript-restructure-design.md`,
kept locally; this list is the record).

- Node runs a `.ts` file with no flag and no warning from v22.18.0: 'v22.18.0 Type stripping is enabled by default',
  'v22.18.0 Type stripping no longer emits an experimental warning' -
  https://nodejs.org/docs/latest-v22.x/api/typescript.html (History). Measured: 22.23.3, 24.11.0 and 26.13.0 run a
  `.ts` entry with empty stderr; 22.14.0 and 22.16.0 throw `ERR_UNKNOWN_FILE_EXTENSION` (ESM) or a `SyntaxError` on
  `import type` (CommonJS).
- Node 23 strips by default only from v23.6.0: 'v23.6.0 Type stripping is enabled by default' -
  https://nodejs.org/docs/latest-v23.x/api/typescript.html (History). So `engines` read `^22.18.0 || >=23.6.0` until
  2026-11-24; it is `>=22.18.0` since 2026-12-26, because the bundles strip no types.
- A `.ts` file's module system follows the nearest `package.json` `type`, as for `.js` (typescript.html). With no
  `type` field, an ESM `.ts` prints `[MODULE_TYPELESS_PACKAGE_JSON] Warning` on stderr (measured on 22.23.3, 24.11.0,
  26.13.0; not in the docs).
- In a CommonJS `.ts`, `require()` returns `any`, `import x = require()` is an import alias Node will not strip, and
  `export` makes the file ESM (typescript.html, the features that need transformation; measured).
- Imports name their extension: `import './file.ts'` (typescript.html).
- Node refuses a `.ts` file under a `node_modules` path (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`) -
  https://nodejs.org/docs/latest-v22.x/api/errors.html. The plugin cache is `~/.claude/plugins/cache/...`.
- `import.meta.main` exists from v22.18.0 (Stability 1.0); `import.meta.dirname` and `filename` are stable from
  v22.16.0; JSON modules are stable from v22.12.0 - https://nodejs.org/docs/latest-v22.x/api/esm.html.
- `node --test` finds `.ts` tests; its default patterns include `**/*.test.{cts,mts,ts}` -
  https://nodejs.org/docs/latest-v22.x/api/test.html; measured on 22.23.3, 24.11.0, 26.13.0.
- TypeScript 7.0.2 (npm `latest` on 2026-11-14) has no JavaScript compiler API (`createLanguageService` is
  undefined); 6.0.3 has it (measured, `npm install --ignore-scripts`). 6.0.3 typechecks an ESM `.ts` tree that
  imports a CommonJS `.js` and JSON under the restructure's `tsconfig.json`; `enum` fails with TS1294 under
  `erasableSyntaxOnly`. `@types/node` 22.20.5 was published 2026-10-01 (`npm view`).
- The start cost of type stripping: a scratch copy of `scripts/` renamed `.ts`, 15 runs, median, the argument-error
  path, on 24.11.0 - `table` 27.9 to 63.9 ms, `plan` 31.7 to 73.5, `fix` 34.3 to 79.2, `update` 33.3 to 77.9; on
  22.23.3 - `table` 30.9 to 58.2, `plan` 35.9 to 72.7, `fix` 38.5 to 79.8. About 35-45 ms more per start.
- A `node:test` reporter's `test:start` events carry `file`, `name` and `nesting`; the TAP reporter's output names no
  file (measured on 24.11.0), so the proof's test-name list is a reporter (`tests/proof/test-names.js`).

## Claude Code and GitHub - facts the alfred-tools rename rests on (2026-11-14)

Measured on a local marketplace under a throwaway `HOME` and `CLAUDE_CONFIG_DIR`, Claude Code 2.1.325, macOS arm64,
unless a URL is given. 'The former plugin' and 'the former folder' are the plugin's and its root folder's name before
2026-11-14.

- A1 - the plugin data folder is `<config>/plugins/data/<plugin>-<marketplace>`: a SessionStart hook of `probe-a`
  from marketplace `probemkt` printed `CLAUDE_PLUGIN_DATA` as `<config>/plugins/data/probe-a-probemkt`, in a
  logged-out `claude -p hi` (it printed 'Not logged in' and still ran the hook). The folder is made at the first
  session, not at install. So the former plugin's data sits beside this one's, the name's leading part swapped.
- A3 - with the entry renamed (`probe-a` to `probe-b`, the manifest left `probe-a`) and `marketplace update`,
  `plugin list --json` keeps `probe-a@probemkt` enabled with `errors: ['Plugin probe-a not found in marketplace
  probemkt']` (`errorDetails` type `plugin-not-found`). `claude plugin uninstall probe-a@probemkt --scope user`
  prints 'Successfully uninstalled plugin: probe-a (scope: user)', drops the row and the settings line, and deletes
  `plugins/data/probe-a-probemkt` - so the roots map is carried before the former plugin's uninstall is offered.
- A4 - the entry's name wins over the fetched manifest's. `plugin install probe-b@probemkt` with the manifest still
  named `probe-a` installs `probe-b@probemkt`. An entry `probe-c` whose source's manifest became `probe-d` 0.2.0:
  `plugin update probe-c@probemkt2` prints 'updated from 0.1.0 to 0.2.0' and lists `probe-c@probemkt2 0.2.0` with no
  error; a fresh `plugin install probe-c@probemkt2` lists the same. In the release window a machine runs the new code
  under the former id, and reverting the catalog's entry commit is a working way back.
- A2 - 'all `git clone`, `git fetch`, or `git push` operations targeting the previous location will continue to
  function as if made on the new location', web traffic is redirected too, except project site URLs; a repository
  created later with the old name ends the redirects -
  https://docs.github.com/en/repositories/creating-and-managing-repositories/renaming-a-repository.
- A5 - a model of a server writing by path (`fs.mkdirSync(dir, { recursive: true })` then `appendFileSync`, kept
  running): after its folder's parent was renamed, its next call wrote a new `<parent>/memory/log` under the former
  name - the folder comes back. mcp-remote 0.15.2 and 0.16.0 (read in the npx cache, not run) call `ensureConfigDir()`,
  `fs.mkdir(MCP_REMOTE_CONFIG_DIR, { recursive: true })`, before each token write, so a session left running during the
  move can bring the former folder back on its next token write. The memory server's package was not in the cache:
  NOT MEASURED. D3's came-back advice and the note to close other windows cover both.
- A7 - Windows refuses the move while the folder is in use (measured 2026-11-14 on Windows 11 on ARM64, the Personal
  Parallels VM, node 22.23.3, `prlctl exec --current-user`): `fs.renameSync(<base>/.preferred-tools, <base>/.alfred-tools)`
  fails `EPERM` while another process holds a file under it - a Node `fs.openSync` handle, a .NET
  `FileShare.ReadWrite` handle without delete sharing (how a Python or SQLite server holds its files), or a process
  whose working folder is inside it - and succeeds once that process exits. A session started fresh in the project
  starts its servers again, so `root-move` names the stdio servers that use the folder and tells the user to disable
  them in `/mcp` (https://code.claude.com/docs/en/mcp, 'Disable a server without removing it': Claude Code does not
  connect to a disabled server; the choice is kept per project), restart, update, and enable them again.
  On the GitHub `windows-2025-vs2026` runner (x64, node 22, 2026-11-15, CI run 43654368677) the same rename with a
  child process whose working folder is inside fails `EBUSY`, not `EPERM`: `root-move` treats both as a folder in use.
- A6 - moving an account to another catalog source under the same name (claude 2.1.x, measured 2026-11-14 on a
  throwaway config with two local catalogs, then on the owner's account): `claude plugin marketplace add <new source>`
  for a name already added re-points it in place - 'Plugins already installed from it now update from the new source' -
  and `known_marketplaces.json` and the settings entry both follow; every installed plugin stays installed, one the new
  catalog does not list shows the error 'Plugin <name> not found in marketplace <name>' and uninstalls as usual. When a
  settings file's `extraKnownMarketplaces` entry names the old source, the add is refused ('its source doesn't match its
  extraKnownMarketplaces entry ... change the entry'); with the entry's `repo` changed, the same add re-points. So
  `marketplace remove` (which uninstalls every plugin from it) is never needed to move a catalog.

## SonarQube Cloud - the hosted MCP server (read 2026-11-18)

Page: https://docs.sonarsource.com/sonarqube-mcp-server/setup/sonarqube-cloud-hosted.md (read 2026-11-18). The
`sonarqube` row rests on it.

- Endpoints: `https://api.sonarcloud.io/mcp` by default, and for a US-region organization
  `https://api.sonarqube.us/mcp`. The page does not label the default as EU; the row's choice label is 'SonarQube Cloud'.
- Token: a SonarQube user token goes in `Authorization: Bearer <token>`. OAuth is the other way in (a client on Sonar's
  approved list, with Client ID Metadata Documents); the row offers the token only, since the helper sends the Bearer
  header.
- `SONARQUBE_ORG`: optional with a token - 'set the header to fix the organization for that request, or omit it and pass
  `organization` on organization-aware tools'. On OAuth it is refused: 'SONARQUBE_ORG is not supported for OAuth
  requests. Use the tool organization argument.' So it is sent only when `.mcps-secrets` holds it.
- `SONARQUBE_READ_ONLY`: `true` enables read-only mode, `false` allows write operations (the default).
- `SONARQUBE_TOOLSETS`: a comma-separated list of toolsets that limits the tools. The ten keys: `analysis`, `coverage`,
  `dependency-risks`, `duplications`, `issues`, `measures`, `projects`, `quality-gates`, `rules`, `security-hotspots`.
  The page says the server has a default list of toolsets and does not enumerate it.
- Not on the page: whether `SONARQUBE_READ_ONLY` or `SONARQUBE_TOOLSETS` are accepted on OAuth requests; the tools in each
  toolset (the page points to the Tools reference).
- From the user's notes, 2026-11-17, not confirmed on the vendor page: the token's place in the account ('My Account,
  Security', the row's hint), and that the write tools change issue and hotspot status (the reason read-only is the
  recommended setting).

## mcp-remote 0.16.0 - the `mcp-remote-client` sign-in (read 2026-11-18, never run)

Page: https://www.npmjs.com/package/mcp-remote (read 2026-11-18); the published tarball of 0.16.0 (`npm pack
mcp-remote@0.16.0` into an empty folder, extracted and read, nothing in it run). `/alfred-tools`'s `scripts/sign-in.ts`
(spec Part D) rests on it.

- Bins (`npm view mcp-remote@0.16.0 bin`): `mcp-remote: dist/proxy.js` and `mcp-remote-client: dist/client.js`. Usage
  line in `client.js`: `mcp-remote-client <https://server-url> [callback-port] [--debug]`. It discovers the OAuth
  server, signs in through the browser when it has no usable tokens, connects, requests the tools and resources lists,
  and exits 0 ('Exiting OK...'); a failure exits 1.
- `--auth-timeout <seconds>`: the README ('the timeout for the OAuth callback (by default `30` seconds)') and
  `parseCommandLineArgs` (`authTimeoutMs = 3e4`, replaced by a positive integer after the flag) - the same parser serves
  both bins. So the proxy's first start gives the browser 30 s, inside Claude Code's own 30 s start limit, and
  `sign-in.ts` passes `--auth-timeout 300`.
- The store is shared with the proxy: `client.js` calls the same `getServerUrlHash(serverUrl, ...)` and
  `getConfigDir()` (`MCP_REMOTE_CONFIG_DIR` then `mcp-remote-v1`), so with the URL alone (no headers, no extra flags)
  the client's file is `<MCP_REMOTE_CONFIG_DIR>/mcp-remote-v1/<md5 of the URL>_tokens.json`, the one the proxy reads
  (S4). `sign-in.ts` checks that file by name only and never opens it.
- `client.js` installs its stdin and SIGINT handlers only after it has connected, so a closed stdin cannot cut the
  browser wait short; `sign-in.ts` closes stdin and drops the client's stdout (the tool list).
- Its logs go to stderr as `[<pid>] <text>` (`dist/chunk-K6DREQAS.js`, around lines 35181-35192 and 32291-32295, read
  2026-11-18): a block whose first line is `Please authorize this client by visiting:` with the authorize URL on the next
  line, then `Could not open a browser automatically. Please copy and paste the URL above into your browser.` when
  opening the browser failed, else `Browser opened automatically.`. `sign-in.ts` reads stderr line by line in memory,
  remembers the first `https:` URL after the first marker, and on the could-not-open line prints one line with that link;
  no other stderr text is kept or shown. The unit tests feed these lines through a stub runner; a real run is NOT RUN.
- The sign-in returns to the machine that runs the client: the redirect URI is `http://<host>:<port>/oauth/callback` with the
  host `localhost` (`127.0.0.1` on Windows) and a local server bound to `127.0.0.1` (`dist/chunk-K6DREQAS.js`,
  `DEFAULT_CALLBACK_PATH` and `buildRedirectUrl` at 33568-33576, the `--host` default at 33765, read 2026-11-18). A browser on
  another machine (an SSH session) cannot reach it, so the commands tell the user to forward the port first
  (`ssh -L <port>:localhost:<port>`, the port from the link's `redirect_uri` parameter) or to open the link in a browser on
  the machine running the client. The commands run `sign-in.ts` through the Monitor tool so the link line reaches the user
  while the client waits: a foreground Bash call's output is read back 'When the command finishes', while Monitor 'feeds
  each output line back to Claude' and uses 'the same permission rules as Bash'
  (https://code.claude.com/docs/en/tools-reference.md, 'Output limits' and 'Monitor tool', read 2026-11-18).
- Matrix case `sign-in` (by hand, a real Atlassian account, the first start of a keyless OAuth server inside the 30 s
  limit after the sign-in): NOT RUN. The unit tests use a stub runner, no browser and no network.

## Claude Code - what a compaction keeps of a skill (read 2026-11-18)

Page: https://code.claude.com/docs/en/skills.md, 'Skill content lifecycle' (read 2026-11-18). The 17,500-character cap on
`commands/*.md` (`tests/lint.ts`) rests on it.

- Quoted: 'Auto-compaction carries invoked skills forward within a token budget. When the conversation is summarized to
  free context, Claude Code re-attaches the most recent invocation of each skill after the summary, keeping the first
  5,000 tokens of each. Re-attached skills share a combined budget of 25,000 tokens. Claude Code fills this budget
  starting from the most recently invoked skill, so older skills can be dropped entirely after compaction if you have
  invoked many in one session.' Commands are skills there.
- The cap: 17,500 characters is 5,000 tokens at 3.5 characters a token - an estimate below the usual 4 for English
  prose, because the commands are dense with code spans and JSON.
- NOT MEASURED: the token count of each command. It is owed to the fresh-session check (`claude -p
  "/alfred-tools:<command>" --max-turns 1 --output-format json` in a scratch project, less the same with the prompt
  `hi`, first turn's input plus cache tokens); a count over 4,750 lowers the cap by the excess at 3.5 characters a token
  and the file is cut again. The count and its date go here.

## Claude Code - managed MCP allowlists (read 2026-11-19)

Pages: https://code.claude.com/docs/en/managed-mcp.md and https://code.claude.com/docs/en/mcp.md, both read
2026-11-19. README.md's paragraph on organizations rests on them.

- Entries, from managed-mcp.md: `serverUrl` matches 'A remote server URL, exact or with `*` wildcards' (HTTP and SSE
  servers); `serverCommand` 'The exact command and arguments that start a stdio server'; `serverName` 'The
  user-assigned label. Exact match only'.
- `serverCommand`: 'Commands match exactly. Every argument, in order.' and 'The `env` block isn't compared.' A plugin
  row's entry holds its pin (and a `uvx` row's `--exclude-newer` cut-off), so it changes at every pin move; the npx
  rows' `npm_config_before` sits in `env` and is not compared.
- 'A `serverName` entry, in either list, is not a security control.' A remote server is allowed by a `serverUrl`
  entry, and 'A `serverName` match counts only when the allowlist contains no `serverUrl` entries'; the same holds for
  a stdio server and `serverCommand`.
- Both values expand `${VAR}` before matching, and the page advises 'use literal URLs and commands for entries you rely
  on for enforcement'.
- What a user sees: 'The server isn't on the allowlist and the user runs `claude mcp add`' gives 'Cannot add MCP
  server "<name>": not allowed by enterprise policy'; a denylisted one gives '... server is explicitly blocked by
  enterprise policy'; 'A previously configured server is now blocked by policy' - 'The server disappears from `/mcp`
  and `claude mcp list`'. The page names `claude mcp add`; that `claude mcp add-json`, which install runs, fails the
  same way is NOT RUN (no managed settings here). Install stops at the first step that fails
  (`scripts/apply/run.ts`).
- From mcp.md: 'A server blocked by an allowlist, a denylist, or another restriction in managed MCP configuration is
  hidden from both commands rather than shown with this status' - `claude mcp list` and `claude mcp get <name>`.
- The forms the plugin registers, for a `serverCommand` entry: a bridge, `node <root>/mcp-bridge.js <url> <key name>
  <scheme> mcp-remote@<pin>`; a sign-in shared with Cursor, `npx -y mcp-remote@<pin> <url>` with
  `MCP_REMOTE_CONFIG_DIR` in `env`; an npx row on native Windows, `cmd /c npx -y ...`.
- No script of the plugin reads or writes `allowedMcpServers`, `deniedMcpServers` or `managed-mcp.json` (a grep of
  `scripts/`, 2026-11-19).

## context7 - the key in the environment (read 2026-11-19)

Page: https://www.npmjs.com/package/@upstash/context7-mcp (read 2026-11-19); the published packs of 4.5.0 and 4.7.0.

- 4.5.0 and 4.7.0 read `cliOptions.apiKey`, then `process.env.CONTEXT7_API_KEY` (`dist/index.js:675` / `:647`).
- They print 'Running without an API key' for an unexpanded `${CONTEXT7_API_KEY}` (`:678` / `:650`).

## Sentry MCP server - SENTRY_AUTH_TOKEN (read 2026-11-19)

Page: https://www.npmjs.com/package/@sentry/mcp-server (read 2026-11-19); the published packs of each release named.

- 0.43.0-0.47.0 hold no `SENTRY_AUTH_TOKEN`; 0.48.0 is the first that does.
- 0.49.0 reads both names, the old one as a deprecated alias (`dist/sentry-mcp.cjs:3172-3176`).
- 0.42.0 reads only `SENTRY_ACCESS_TOKEN`.

## macos-mcp 0.4.7 - serve --config (read 2026-11-19)

Page: https://pypi.org/project/macos-mcp/ (read 2026-11-19); the published 0.4.7 source.

- `serve --config <path>` (`macos_mcp/__main__.py:564`) reads a TOML file whose `[tools] exclude = [...]` removes those
  tools at start (`:705-710`). There is no exclude flag.
- An explicit path replaces `~/.macos-mcp/config.toml` (`infrastructure/config.py:46-52`).
- A missing explicit path raises `FileNotFoundError` (`config.py:76-77`, called at `__main__.py:635-637`), so the
  server does not start; it never falls back to the defaults.
- Tool names, per the README: App, Shell, Snapshot, Click, Type, Scroll, Move, Shortcut, Wait, Scrape, Notification.

## Read guard - the residual routes (read 2026-11-19)

- https://code.claude.com/docs/en/sandboxing.md: 'The sandbox is off by default'; on, 'the shell commands Claude runs
  start inside its boundary, and so do the processes they start'; its network has 'No direct route out' and allowed
  domains that 'start empty'; 'The sandbox runs on macOS, Linux, and WSL2. On native Windows, Claude Code runs commands
  unsandboxed.' Other processes Claude Code starts - 'command hooks, local MCP servers ... and helper commands' - run
  outside it with full access, so `mcp-headers.js` (a `headersHelper`) and the bridge (an MCP server) still read
  `.mcps-secrets` with the sandbox on.
- Same page: permission rules are merged into the sandbox configuration (recorded above, 'Claude Code's sandbox', read
  2026-11-18). So with the sandbox on, `Read(//**/.mcps-secrets)` also reaches the plugin's own scripts that a session
  runs through Bash and that read a key value (`apply.ts` writing a stdio key in, fix `token-sync`); the page's
  'unsandboxed retry' is how such a call runs - Claude asks first in the default modes. Inferred from the page, not
  measured.
- https://code.claude.com/docs/en/settings-reference.md: `sandbox.credentials.files` `deny` entries are 'the same read
  block as `sandbox.filesystem.denyRead`' and act only inside the sandbox; `permissions.blockReadsOutsideWorkingDirectories`
  makes the file tools refuse reads outside the working directories but 'Claude Code doesn't refuse shell commands the
  same way'.
- So: with the sandbox off no setting stops a `grep -r` or a script, and a `Read` deny on the account file would, with
  the sandbox on, stop the plugin's own `claude` and `node` calls too. The user's ruling (2026-11-19, 'Record as
  residual'): no further guard; the routes are named in AGENTS.md, README, the guide and every read-guard finding.

## Stdio keys - the launcher (read 2026-11-19)

- Docker, https://docs.docker.com/reference/cli/docker/container/run/ (read 2026-11-19), 'Set environment variables
  (-e, --env, --env-file)': 'the Docker CLI client checks the value the variable has in your local environment and
  passes it to the container', and 'If no `=` is provided and that variable isn't exported in your local environment,
  the variable is unset in the container'. So github's `-e GITHUB_PERSONAL_ACCESS_TOKEN` with no value takes the value
  from the process that starts `docker`: the bridge's child environment.
- npx, https://docs.npmjs.com/cli/v10/commands/npx (read 2026-11-19): the page says nothing about the environment the
  executed package receives (it names only `PATH`). Not verified: that npx passes its environment to the package it runs. The
  bridge gives its child the whole environment with the key added; a real npx run with the key was not made here.
- Node, https://nodejs.org/api/child_process.html (read 2026-11-19; the last 22,000 characters of the page were not
  read): `spawn`'s `env` defaults to `process.env`. 'Spawning .bat and .cmd files on Windows': `.bat` and `.cmd` files
  'cannot be launched using `child_process.execFile()`' and can be run by `spawn()` with the `shell` option, by `exec()`,
  or by 'spawning `cmd.exe` and passing the `.bat` or `.cmd` file as an argument'; the example is `spawn('cmd.exe',
  ['/c', 'my.bat'])`. Not verified at that URL: that `spawn` with no shell runs only `.exe` and `.com` files, and the
  `/d` flag; the page shows `/c` only, and the page names no `.exe`/`.com` rule. The bridge's `winLaunch` starts a command that is `cmd`, a `.exe` or a `.com`, or
  has one of those beside it in a `PATH` folder, as it is, and anything else (`npx.cmd`) through `cmd.exe /d /c`; both the
  `.exe`/`.com` rule and the `/d` flag are not verified against a vendor page. Windows behaviour is proved on the Windows VM or reported NOT RUN.
- The bridge (`scripts/copied/mcp-bridge.js`, bridge 4, read from the code): `--run <ENV>=<KEY_NAME>[?] [<global root>]
  -- <command> [<args>...]`. The stdio chain is `.mcps-secrets` beside the bridge, then the global root's; the first
  non-empty value wins. A usage error exits 2 before any file is read; a required key with no value exits 1 before the
  command starts; `?` makes the key optional. The key reaches the child in its environment only, never in argv.

## Claude Code - the MCP start limit (read 2026-11-19)

- https://code.claude.com/docs/en/mcp.md: 'Configure MCP server startup timeout using the `MCP_TIMEOUT` environment
  variable'. A stdio server's failed first connection is not retried; the user picks Reconnect in `/mcp`.
- Measured 2026-11-19, macOS arm64, Claude Code 2.1.328, in a throwaway `CLAUDE_CONFIG_DIR`: a stdio server that answers
  `initialize` after 35 s fails `claude mcp get` at 30 s with no setting, and connects with
  `{"env": {"MCP_TIMEOUT": "60000"}}` in that config dir's `settings.json` (and with the variable in the process
  environment). So the settings `env` is a place the limit can be set once for every session.
- Measured 2026-11-19, macOS arm64, npm 11.6.1: `npm exec` / npx contacts the registry at every start even with the exact
  pin cached - with the registry unreachable it hangs past 40 s; `prefer-offline` does not change that; `offline`
  fails. So a pre-fetched cache does not make the first start of the day immune to a slow network.
- Measured 2026-11-19 on a Windows 11 VM (Claude Code 2.1.309, the matrix's `starts` case): memory's uvx launch answered
  its first `initialize` in 54.6 s after `fetch.js` had filled the cache - past 30 s, inside 90 s. So uvx needs the
  guard too, on that machine.
- Seen in the field: a server started through `cmd /c npx -y mcp-remote@<pin> <url>` on Windows logged 'connection timed
  out after 30000ms', printed nothing in those 30 s, and connected in 6.6 s on the retry.
- The guard: `MCP_TIMEOUT=90000` added to `env` in Claude Code's settings by the `settings-env` step and fix's
  `start-timeout` row; an existing `MCP_TIMEOUT` of any value - in the file or in the environment - is never replaced.
- Side effect, same page: an HTTP or SSE server's per-request timer is 'the greatest of three values: 60 seconds, the
  tool timeout that applies to the server, and `MCP_TIMEOUT`', so with 90000 a hosted server's stalled request waits
  90 s before it fails, not 60 s.

## Cursor - an MCP server's start limit (read 2026-11-19)

- https://cursor.com/docs/context/mcp names no start limit, connection timeout or setting for one, and says nothing of
  a stdio server that fails to start; its FAQ says a crash or timeout shows an error in chat and marks the tool call
  failed, and that Cursor isolates one server's failure from the others.
- Forum reports only, not verified: an interactive server timing out after about 4-5 minutes
  (https://forum.cursor.com/t/custom-mcp-server-timed-out-time-is-extremely-short/145618), and a cursor-agent CLI
  `startupTimeoutSec` setting (unconfirmed by any doc).
- So the start-timeout guard stays Claude Code's: nothing shows Cursor cuts a server at 30 s, and no documented
  setting exists to raise.


## Read guard - Edit rules, and Cursor's equivalent (read 2026-11-20)

- https://code.claude.com/docs/en/permissions, 'What Read and Edit rules cover': 'A `Read` deny rule also blocks the
  Edit and Write tools on the same path, including creating a new file there. NotebookEdit isn't covered, so add an
  `Edit` deny rule for paths no tool may change. For the Write tool, the check requires Claude Code v2.1.228 or
  later.' So the two `Read(...)` rules already stop Claude Code's Edit and Write tools on `.mcps-secrets` and
  `mcp-remote-v1/`; an `Edit(...)` rule would add NotebookEdit only, which never edits either. No Edit rule is written.
- Same page: the rules 'don't apply to a command that reads files without naming them, such as `grep -r pattern .`
  ... [or] a Python or Node script that opens files itself' - the G1 routes, unchanged.
- Cursor's editor: https://cursor.com/docs/context/ignore-files - `.cursorignore` blocks 'Code accessible by Agent and
  Tab' and '@ mention references'; 'The terminal and MCP server tools used by Agent cannot block access to code
  governed by `.cursorignore`'; 'complete protection isn't guaranteed due to LLM unpredictability'. A global list
  exists - 'Set ignore patterns for all projects in user settings' - whose setting key the page does not name. Whether
  it covers Agent edits is not stated.
- Cursor's CLI: https://cursor.com/docs/cli/reference/permissions - `permissions.deny` with `Read(pathOrGlob)` and
  `Write(pathOrGlob)` tokens in `~/.cursor/cli-config.json` (global) or `<project>/.cursor/cli.json`; 'Deny rules take
  precedence over allow rules'. The page frames them as 'your CLI configuration' and does not say the editor's Agent
  reads them - not verified.
- So Cursor has no documented guard with Claude Code's reach: the closest are the global ignore list (by hand, key
  unnamed) and the CLI deny rules (CLI only, as documented). Neither stops the terminal, as in Claude Code.

## esbuild - the bundler (read 2026-11-24)

The facts `tests/build.ts` rests on (the dist bundles, `docs/superpowers/specs/2026-11-23-dist-bundles-design.md`, kept
locally). Pinned `esbuild` 0.28.2 (`npm view esbuild@0.28.2`, modified 2026-08-08), a dev dependency only.

- The options `tests/build.ts` sets, from https://esbuild.github.io/api/: `bundle` inlines imported files; `platform:
  'node'`; `format: 'esm'`; `target: 'node20'` ('This sets the target environment', default `esnext`); `outdir`
  (created if missing, silently overwrites files of the same name); `outExtension: { '.js': '.mjs' }`; `charset:
  'utf8'` keeps non-ASCII text unescaped (default is ASCII-only); `legalComments: 'none'` (default is `eof` when
  bundling); `absWorkingDir`; `banner` ('insert an arbitrary string at the beginning of generated JavaScript');
  `write: false` returns the output in `result.outputFiles` instead of writing it. No `minify` and no `sourcemap`.
- A source's `#!` line stays first and the banner follows it (measured: `dist/tmpdir.mjs`); the docs excerpt read does
  not say so.
- The ESM bundle of the CommonJS files in `scripts/copied/` fails at start with 'Dynamic require of "node:fs" is not
  supported' unless the banner defines `require` with `createRequire(import.meta.url)` (measured in a spike, 2026-11-24).
- esbuild's binary is not in its main package: it comes from a per-platform optional package (`@esbuild/<platform>-<arch>`,
  `darwin-arm64` here), and the main package runs a `postinstall` - `npm view esbuild@0.28.2 scripts` prints
  `{ postinstall: 'node install.js' }` (checked 2026-11-24). So the install step runs one script from esbuild.
- npm page: https://www.npmjs.com/package/esbuild.

## Node - the floor and the development Node (read 2026-11-24, floor moved 2026-12-26)

- Node 26 became LTS ('Lithium') with v26.13.0 on 2026-10-28; v26.13.1 followed on 2026-11-10 -
  https://nodejs.org/dist/index.json (the `lts` field). CI's checks job sets up `26`. The user's ruling,
  2026-11-24: 'I want users to use Node 26' - the floor was then 26.13.0, until 2026-12-22.
- The floor is Node 22.18.0, for running and developing, up to the latest (the user's ruling, 2026-12-26: 'implement an
  ability to run current plugin with node version 22.18 as minimum up to the latest'). `engines` reads `>=22.18.0`,
  `@types/node` is pinned at 22.18.13, esbuild's `target` is `node22.18`, the `smoke` CI job runs the dist smoke on
  22.18.0, 24.0.0 and 26.0.0, and `checks` legs run every step on 22.18.0, on Ubuntu and on Windows, on the current 24
  on Ubuntu, and on 24.13.0 on Windows (it has the silent `rmSync` and the exit abort below, and is past 24.3).
- History: the floor was Node 26.0.0 from 2026-12-22 to 2026-12-26 (the user's ruling then: 'run this project current
  and as installed for any node version of 26.*'). v26.0.0 is dated 2026-05-05 (https://nodejs.org/dist/index.json).
- Measured 2026-12-26, with https://github.com/nodejs/node/blob/main/doc/changelogs/CHANGELOG_V24.md and
  https://github.com/nodejs/node/blob/main/doc/changelogs/CHANGELOG_V26.md:
  - macOS: on 22.18.0 the unchanged repo passes every check. On 24.0.0 every check passes but 24 tests fail, only
    because 24.0-24.2 print type stripping's `ExperimentalWarning`, gone from 24.3.0
    (https://nodejs.org/docs/latest-v24.x/api/typescript.html). The `dist/` bundles strip nothing, so users do not see
    it; developing on 24 needs 24.3 or newer.
  - Windows 11 ARM64, a path with non-ASCII letters: on 22.18.0 `fs.cpSync` kills the process (exit 0xC0000409); on
    24.0.0 and 24.13.0 `fs.rmSync` removes nothing and throws nothing (fixed in 24.13.1,
    https://github.com/nodejs/node/pull/61108). `cpSync`'s fix for 24 is in 24.15.0
    (https://github.com/nodejs/node/pull/61950). On 22.18.0 `rmSync`, unlink, rename, `copyFile`, readdir, `mkdtemp`
    and junctions work on such paths.
  - `fs.cpSync` copies a 0700 folder as 0755 on 22.18.0 and 22.24.0, and with `errorOnExist` it merges silently into
    a folder already there on 22.18.0, 22.24.0 and 24.0.0; both are fixed by 24.22.0 (seen fixed on 24.24.0). So
    `scripts/` calls neither `cpSync` nor `rmSync`: `scripts/core/tree.ts` stands in for both, and the lint holds it.
  - Windows: `fetch` then `process.exit()` (below) aborted in 10 of 10 runs on 24.0.0 and on 24.13.0, and in 0 of 10
    on 22.18.0; it is fixed in 24.20.0 and in 26.7.0.
  - Started through `npx` on 22.18.0 and 24.0.0, `appium-mcp@2.1.3`, `@playwright/mcp@0.0.86`,
    `@upstash/context7-mcp@4.9.2` and `@sentry/mcp-server@0.51.0` all answer `initialize`; appium-mcp prints npm's
    `EBADENGINE` warning first.
  - CI's `npm install -g --allow-scripts=@anthropic-ai/claude-code @anthropic-ai/claude-code@2.1.325` works with
    22.18.0's npm 10.9.3.
  - With the change: the full `npm test` on macOS arm64 is 1471 tests, 1467 pass, 4 skipped, 0 fail on each of 22.18.0,
    24.24.0 and 26.15.1. On Windows 11 ARM64 with 22.18.0 it is 1376 pass, 94 skipped and 1 fail: a test's own clean-up
    met `EBUSY` on a loaded machine, and its file passes alone (12 of 12); the tests' `clean()` now tries a folder in use
    again. There `rmSync` throws `EBUSY` for such a folder on 22.18.0 and `EPERM` on 26.15.1, and `maxRetries: 20` with
    `retryDelay: 100` gave up after 1 ms on 22.18.0 but waited and removed it on 26.15.1. The copy, move and exit tests
    pass there in a non-ASCII temp folder on 22.18.0 and on 24.13.0. Linux is not measured here: the CI legs prove it.
- Measured 2026-12-22, macOS arm64, nodejs.org builds:
  - `node tests/dist-smoke.mjs` passes on 26.0.0, 26.1.0, 26.4.0, 26.8.0, 26.12.1, 26.13.0 and 26.15.1.
  - On 26.0.0 (npm 11.12.1) `npm install`, typecheck, lint, build:check, validate, kit:check and the full `npm test`
    pass (1446 tests: 1442 pass, 4 skipped, 0 fail), and CI's
    `npm install -g --allow-scripts=@anthropic-ai/claude-code @anthropic-ai/claude-code@2.1.325` works.
  - Started through `npx` on 26.0.0, `appium-mcp@2.1.3`, `@playwright/mcp@0.0.86`, `@upstash/context7-mcp@4.9.2` and
    `@sentry/mcp-server@0.51.0` all answer `initialize`; appium-mcp prints npm's `EBADENGINE` warning first.
- Windows: `fetch` then `process.exit()` can abort with `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING),
  file src\win\async.c` - https://github.com/nodejs/node/issues/56645, fixed by
  https://github.com/nodejs/node/pull/61999 in 26.7.0 (2026-08-05, CHANGELOG_V26), and in 24.20.0; reproduced on Node 24 (above).
  `scripts/core/exit.ts` therefore sets `process.exitCode` and lets an async entry end by itself, with an unref'd
  2-second timer that calls `process.exit()` when a handle stays open.
- `fs.cpSync` before 26.9.0 copies a 0700 folder as 0755, and before 26.10.0 does not apply `errorOnExist` to a folder
  already at the target (seen on 26.0.0, macOS). Neither reaches the plugin since 2026-12-26 (`scripts/core/tree.ts`).
- npm 11.20.0 (with Node 26.13.0) does not run an install script it has not been told to allow: `npm install` prints
  `npm warn install-scripts esbuild@0.28.2 (postinstall: node install.js)` and goes on. esbuild still builds without
  that script - its binary comes from `@esbuild/<platform>-<arch>` (measured 2026-11-24 in a fresh scratch install,
  macOS arm64).

## LSP plugins - the server binary (checked 2026-12-01, Claude Code 2.1.333)

The facts the `lsp-binary` fix row rests on (`scripts/fix/machine.ts`, `tests/fix.test.ts`).

- Claude Code's `/plugin` view showed `typescript-lsp ... couldn't load · 1 error` while the plugin itself loaded: the
  plugin's `lspServers` entry names a `command` the user must install, and with it off PATH the server fails at launch
  (seen 2026-12-01 on Claude Code 2.1.333).
- `claude plugin list --json` rows carry `installPath` (for example
  `~/.claude/plugins/cache/claude-plugins-official/typescript-lsp/1.0.0`), checked 2026-12-01. The inventory keeps it as
  `PluginRow.installPath`.
- `typescript-lsp`'s `<installPath>/.claude-plugin/plugin.json` holds `"lspServers": { "typescript": { "command":
  "typescript-language-server", "args": ["--stdio"], "extensionToLanguage": {...} } }`; `csharp-lsp`'s holds
  `"lspServers": { "csharp-ls": { "command": "csharp-ls", ... } }` (read 2026-12-01).
- `lspServers` in a manifest is a `./` path to a JSON file, an inline map, or an array of either. Claude Code loads
  `<installPath>/.lsp.json` first, then each declared config in order, and a server name declared later replaces an
  earlier one (https://code.claude.com/docs/en/plugins-reference, 'lspServers', read 2026-12-08); `mcpServers` loads the
  same way after `.mcp.json` (same page, 'mcpServers'). Each file holds `{ <server name>: { command, ... } }`. Source
  before 2026-12-08:
  `.claude/skills/plugin-packaging/references/manifest-and-marketplace.md` (read 2026-12-01).
- TypeScript 7.0.2 (npm `latest`, https://www.npmjs.com/package/typescript) ships no `lib/tsserver.js`: `npm pack
  typescript@7.0.2 --dry-run`, 2026-12-01.
  `typescript-language-server` 6.1.0 (https://www.npmjs.com/package/typescript-language-server, `npm view`,
  2026-12-01) needs one, read from the TypeScript installed beside it in the global `node_modules`.
  So the install is `npm install -g typescript-language-server typescript@6`; where the server is already on PATH,
  `npm install -g typescript@6` alone repairs it. alfred-code makes the same check (`../alfred-code/scripts/init-plan.js`,
  read 2026-12-01).
- `csharp-ls` installs with `dotnet tool install --global csharp-ls`, lands in `~/.dotnet/tools` (`csharp-ls.exe` on
  Windows), and needs `dotnet` on PATH; that folder is not on PATH until the user adds it (`../alfred-code/scripts/init-plan.js`
  lines 77-82, read 2026-12-01).
- A plugin's LSP server starts again after `/reload-plugins`; no Claude Code restart is needed (the fix says so after an
  install; not measured here).

## Claude Code - auto mode and the apply calls (read 2026-12-08, https://code.claude.com/docs/en/permission-modes)

- In auto mode 'a second model, the classifier, reviews actions instead of you': a call no allow or ask rule matches
  runs with no permission prompt unless the classifier blocks it. A prompt still comes for an explicit ask rule,
  `AskUserQuestion`, a recognized critical-path `rm` and some reads outside the working folders.
- So `dist/apply.mjs`, `fix.mjs --apply` and `update.mjs --apply`, kept out of `allowed-tools`, run unasked in auto
  mode, and so does the marketplace refresh of `update.mjs --check`: the command's own ask is the only confirmation,
  and it names what it applies. Both consuming-project sessions of the usage audit of 2026-12-08 ran in auto mode
  on every record.
- Read 2026-12-09 (https://code.claude.com/docs/en/auto-mode-config.md): the classifier 'blocks what it judges
  irreversible, destructive, or aimed outside your environment'; 'explicit user intent overrides the remaining soft
  blocks: if the user's message directly and specifically describes the exact action Claude is about to take, the
  classifier allows it', and 'general requests don't count as explicit intent'. A blocked call is approved from
  `/permissions`, tab Recently blocked, key `r`, and 'a retried action goes through the check again'. The classifier
  does not read `autoMode` from a project's `.claude/settings.json`, so a plugin cannot add an allow rule for it.
- So update's apply runs as steps (`update.mjs --steps`, 0.12.0): explicit ids, never `all`, each call described in
  plain words, and each removal - a retired plugin or server, a left helper file - in a call of its own, so a block on
  one leaves the other updates to run. Whether the classifier then allows the steps is NOT RUN: auto mode needs a
  signed-in account, and this repo's checks run on throwaway ones.

## A GitHub-sourced plugin's version (read 2026-12-09)

- A marketplace entry's GitHub source is `{ "source": "github", "repo": "org/repo", "ref": "main", "sha": "<40 hex>" }`,
  and `sha` beats `ref` (`.claude/skills/plugin-packaging/references/manifest-and-marketplace.md`, from
  https://code.claude.com/docs/en/plugin-marketplaces). An entry with no `version` and no `sha` gives the update check
  nothing to compare in the marketplace clone; the version is the source's own `.claude-plugin/plugin.json`.
- GitHub serves a repo file raw at `https://raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>`, `<ref>` a branch,
  a tag, a commit or `HEAD` (the default branch), as `text/plain; charset=utf-8` - measured 2026-12-09 on a public repo's
  `package.json` at `HEAD` and at a branch, both HTTP 200. A private repo answers 404 without a token, so that plugin
  stays unchecked, with the reason as a note (`pluginVersionOf`, `scripts/catalog/registry.ts`).

## Claude Code - where a folder's sessions are kept (measured 2026-12-09, Claude Code 2.1.340)

- Claude Code keeps each session as `<config dir>/projects/<folder>/<session id>.jsonl`, `<config dir>` being
  `CLAUDE_CONFIG_DIR` or `~/.claude` and `<folder>` the session's start folder with every character but a letter or a
  digit made `-`; a session's subagents are `<session id>/subagents/*.jsonl` beside it. Measured on this machine's own
  sessions.
- Each line is one JSON record; a tool call is a block `{ "type": "tool_use", "id", "name", "input" }` in
  `message.content` of a record whose `type` is `assistant` (measured the same way).
- A server's tool is named `mcp__<server>__<tool>` (https://code.claude.com/docs/en/permissions, MCP rules such as
  `mcp__puppeteer__puppeteer_navigate`). That a server name with a character other than a letter, a digit, `_` or `-` is
  written with `_` is NOT measured; the catalog's names hold none.
- The inventory reads only those tool names, from the newest 10 sessions (`scripts/usage/`), so configure's table can
  name a managed server with no call in them: its tool names and instructions load into every session whether it is
  used or not.

## mcp-remote - the name a service sees (read 2026-12-09, the npm tarballs of 0.16.7 and 0.17.2)

- mcp-remote's proxy registers its OAuth client with `clientName: "MCP CLI Proxy"` (`dist/proxy.js`, line 13223 in
  both), sent as `client_name` in dynamic client registration; a service that labels an action by the OAuth client it
  came through shows that name beside the signed-in user.
- It names the MCP client to the server as `<client> (via mcp-remote <version>)`, so Claude Code reaches it as
  `claude-code (via mcp-remote <version>)`.
- `--static-oauth-client-metadata '<json>'` is spread over the client metadata after `client_name`, so a
  `client_name` there replaces the default. Run on 0.17.2 against the matrix's OAuth stub (M3, 2026-12-09): the
  registration body held `"client_name":"Claude Code"` and no 'MCP CLI' text; `client_uri` (mcp-cli's repository),
  `software_id` and `software_version` stay mcp-remote's.
- A saved client is reused whatever the flag says: `clientInformation()` reads `client_info.json` from the folder of the
  URL's hash (`getServerUrlHash`: the URL and the auth options, not the client metadata), so a sign-in already kept in
  `mcp-remote-v1/` keeps its registered client. The named form (0.13.1) points `MCP_REMOTE_CONFIG_DIR` at `<root>/oauth`,
  so its client is registered afresh.
- The sign-in binary `mcp-remote-client` names its client 'MCP CLI Client' (`dist/client.js`) and takes the same flag;
  the tokens it saves serve the proxy, so it gets the flag too. So does the bridge (bridge 6): with a key the server
  refuses, mcp-remote falls back to its own OAuth sign-in (nothing in 0.17.2 skips it when an Authorization header is
  set).
- So, before 0.13.1, a keyless hosted route set up for Claude Code and Cursor (the shared sign-in, `signInFormOf`,
  `scripts/entries/sign-in.ts`) acted under 'MCP CLI Proxy', while a route set up for Claude Code alone stays plain
  `http`, signed in by Claude Code itself. Whether a service then shows the user alone, or a client name beside the
  user, is the service's own labelling and is NOT RUN: it needs a real account there.
- The other identity fields (`chunk-KCVOT72F.js`, the auth provider's constructor and `clientMetadata`, 0.17.2):
  `client_uri` defaults to `https://github.com/modelcontextprotocol/mcp-cli`, `software_id` to a fixed UUID and
  `software_version` to mcp-remote's version; the static metadata is spread after them, so it replaces each. The SDK
  parses the registration reply with `client_uri: SafeUrlSchema.optional()`, so an empty `client_uri` that a server
  echoes fails the sign-in; `http://localhost` passes (any parseable URL that is not javascript:, data: or vbscript:).

## Empty client name - what the registration endpoints accept (2026-12-10)

One dynamic client registration each, with no account, the body mcp-remote sends with the 0.13.3 metadata
(`client_name` "", `client_uri` `http://localhost`, `software_id` "", `software_version` ""):

- Atlassian (`https://mcp.atlassian.com/v1/register`, from `/.well-known/oauth-authorization-server`): accepted, the
  reply echoes `client_name` "" and `client_uri` `http://localhost`; `software_id` and `software_version` are not kept.
  A `client_uri` of null is refused ('Field must be a string').
- Sentry (`https://mcp.sentry.dev/oauth/register`): accepted, the same echo.
- GitLab (`https://gitlab.com/oauth/register`): an empty or blank name is refused (`invalid_client_metadata`,
  'client_name is too long'); a name is stored as `[Unverified Dynamic Application] <name>`.
- What a service shows for a client with no name - on a Jira comment, say - is NOT RUN: it needs a signed-in account.

## Atlassian v2 - the registration refuses an empty client name (2026-12-14)

Atlassian's v2 endpoint `https://mcp.atlassian.com/v2/mcp` names an authorization server on
`https://auth.atlassian.com/<id>`, and that server's dynamic client registration is not the v1 endpoint the 2026-12-10
section measured:

- With the 0.13.3 metadata (`client_name` "") it answered HTTP 400, `invalid_client`, 'Could not create dynamic
  client'. mcp-remote printed it as `RegistrationRejectedError: Dynamic Client Registration rejected (HTTP 400)`.
- With a person's name as `client_name`, and the rest of the metadata as before, the registration passed and the
  sign-in finished.
- Measured through mcp-remote 0.17.4 on Windows 11, in a real signed-in session (a user account, not a throwaway
  one). Not re-measured on macOS or Linux: the registration is the server's, and the client sends the same body.
- The 2026-12-10 result - an empty name accepted - was v1's register endpoint (`mcp.atlassian.com/v1/register`). It is
  not a result for v2's authorization server.
- So since 0.13.6 an Atlassian URL registers its client under the name the user writes in `.mcps-secrets` as
  `ATLASSIAN_CLIENT_NAME` (the user's ruling, 2026-12-14, 'Let's add in MCP secrets the name for the account'): the
  registration runs `node <root>/mcp-bridge.js --client-name ATLASSIAN_CLIENT_NAME [<global root>] -- npx -y
  mcp-remote@<pin> <url>`, and bridge 8 reads the value at each start, drops `& | < > ^ % ! "` (`!` is cmd's under delayed expansion) and control characters,
  makes white space one space, and appends `--static-oauth-client-metadata` with that name to the command. No name is
  in `.mcp.json`, the account file, the list or Cursor's file, and the bridge prints none. With no value, or nothing
  left after the cleaning, it exits 1 with one line naming the key and its files before mcp-remote starts. GitLab keeps
  'Claude Code', and every other server stays nameless.
- A working Atlassian entry moves onto this form only where the name is usable (the first value the chain holds, cleaned, is
  not empty), the root's key file is not one git would commit, and the root's bridge copy is the plugin's own: fix and
  update block the finding with the line to write or the fix to run, configure keeps the entry and says so, and update's
  Cursor offer leaves it Claude Code only with a note in the check. A fresh install writes the form either way. A v1 entry
  holding an empty or product name inline waits for the name too, since v2 refuses it; one holding a person's own name
  keeps starting in its inline form on v2.
- The empty `ATLASSIAN_CLIENT_NAME=` line is offered for every installed atlassian that matches the catalog's row (the user's
  request, 2026-12-15: update introduces the name when atlassian is installed), whatever its route and form - the bridge
  form, an inline entry, plain http, a keyed one, or a list entry kept for Cursor alone - in the `.mcps-secrets` of its
  family root, wherever that root's key chain holds no such line. A line already there, empty or filled, is no finding;
  one finding serves each key file (a local-scope server's chain reads the global root's file too, so its finding waits for the global one); a plain or keyed entry, which does not read the line yet, is offered it only where the root folder exists already, while a sign-in form may make the root as the moves do; writing the line restarts nothing; a key file git would commit blocks it with the root-ignore line; an inherited
  registration is the parent folder's, and a server that matches no catalog row is the user's.
- The key's name carries no credential word (`TOKEN|SECRET|PASSWORD|KEY|AUTH`), since the name sits in a command line
  and a process list: the bridge refuses a credential-looking name in this mode.
