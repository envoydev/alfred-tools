// The catalog's file names, and the alfred-code release whose retires refresh-reserved reads.
export const TOOLS_FILE = 'tools.json';
export const RESERVED_FILE = 'reserved-names.json';
export const FIXES_FILE = 'fixes.json';
// the alfred-code release whose retire path can still remove a registration (meta/retired-plugins.json retiredIn)
export const RETIRE_RELEASE = '2.10.1';
// A GitHub source's files, read raw: <base>/<owner>/<repo>/<sha | ref | HEAD>/<path>. ALFRED_TOOLS_GITHUB_RAW_URL overrides
// the base for a test or a mirror.
export const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com';
// The default branch, where a source names no sha and no ref.
export const DEFAULT_REF = 'HEAD';
// owner/repo, as a marketplace's github source writes it; a ref or sha of letters, digits and . _ / -
export const GITHUB_REPO = /^[\w.-]+\/[\w.-]+$/;
export const GITHUB_REF = /^[\w./-]+$/;
// A path segment that would walk the raw host's path: never a repo or ref segment.
export const DOT_SEGMENTS: ReadonlySet<string> = new Set(['.', '..']);
