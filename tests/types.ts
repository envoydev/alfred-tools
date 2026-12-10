// The shapes the test scaffolding shares: a throwaway world (helpers.ts), and the environment variables the tests and
// their fakes read, named on Node's ProcessEnv so they are read as properties.
import type { DeclinedFile, ServerMap } from '../scripts/core/types.ts';
import type { CursorDoc } from '../scripts/cursor/types.ts';
import type { McpJsonDoc, SettingsDoc } from '../scripts/inventory/types.ts';
import type { FetchJob } from '../scripts/apply/types.ts';
import type { world } from './helpers.ts';

export type World = ReturnType<typeof world>;

// The files the typed readers in helpers.ts return: the script's own type, with the keys a test indexes into required.
export type McpJsonFile = McpJsonDoc & { mcpServers: ServerMap };
export type CursorFile = CursorDoc & { mcpServers: ServerMap };
export type SettingsFile = SettingsDoc & { env?: Record<string, unknown>; permissions?: { deny?: string[]; [key: string]: unknown } };
export type { DeclinedFile, FetchJob };

declare global
{
    namespace NodeJS
    {
        interface ProcessEnv
        {
            PATH?: string | undefined;
            Path?: string | undefined;
            HOME?: string | undefined;
            TMPDIR?: string | undefined;
            TEMP?: string | undefined;
            TMP?: string | undefined;
            SystemRoot?: string | undefined;
            CLAUDE_CONFIG_DIR?: string | undefined;
            FAKE_CLAUDE_FAIL?: string | undefined;
            FAKE_CLAUDE_LOG?: string | undefined;
            FAKE_CLAUDE_MARKET_NAMES?: string | undefined;
            FAKE_CLAUDE_STATE?: string | undefined;
            FAKE_CLAUDE_VERSIONS?: string | undefined;
            FAKE_MCP_LOG_ENV?: string | undefined;
            FAKE_RUNTIME_FAIL?: string | undefined;
            FAKE_RUNTIME_LOG?: string | undefined;
            FAKE_RUNTIME_WAIT?: string | undefined;
            MCP_REMOTE_CONFIG_DIR?: string | undefined;
            ALFRED_TOOLS_ALFRED?: string | undefined;
            PT_BRIDGE_AUTH?: string | undefined;
            PT_CURSOR_AGENT?: string | undefined;
            PT_WINDOWS_BROWSER?: string | undefined;
            PT_PROOF_DIR?: string | undefined;
            UV_CACHE_DIR?: string | undefined;
            CLAUDE_CODE_MCP_SERVER_NAME?: string | undefined;
            CLAUDE_CODE_MCP_SERVER_URL?: string | undefined;
            PT_UNSET_TOKEN?: string | undefined;
        }
    }
}
