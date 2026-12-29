#!/usr/bin/env node
// Built from the TypeScript in scripts/ by npm run build - do not edit.
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// scripts/copied/mcp-headers.js
var require_mcp_headers = __commonJS({
  "scripts/copied/mcp-headers.js"(exports, module) {
    "use strict";
    var fs5 = __require("node:fs");
    var os2 = __require("node:os");
    var path10 = __require("node:path");
    var crypto2 = __require("node:crypto");
    var HELPER_VERSION2 = 7;
    var SECRETS2 = ".mcps-secrets";
    var NAME_RULE2 = /^[A-Za-z_][A-Za-z0-9_]*$/;
    var SCHEME_RULE = /^[!-~]+$/;
    var HEADER_RULE = /^[A-Za-z0-9_-]+$/;
    var FIXED_VALUE_RULE = /^[A-Za-z0-9_.,-]+$/;
    var USAGE2 = "mcp-headers: usage: node mcp-headers.js <NAME> <SCHEME> [<root>] [--header NAME=VAR | --header NAME:value]...";
    var LINE2 = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;
    var COMMENT = /^\s*(?:[#;]|$)/;
    var unquote = (raw) => {
      const q = /^\s*(["'])(.*?)\1(?:\s+#.*)?\s*$/.exec(raw);
      return q ? q[2] : raw.replace(/\s+#.*$/, "").trim();
    };
    function readDotenv2(file) {
      let buf;
      try {
        buf = fs5.readFileSync(file);
      } catch {
        return null;
      }
      const text = buf[0] === 255 && buf[1] === 254 ? buf.subarray(2).toString("utf16le") : buf.toString("utf8").replace(/^﻿/, "");
      const values = {};
      for (const line of text.split(/\r?\n/)) {
        if (COMMENT.test(line)) continue;
        const m = LINE2.exec(line);
        if (m) values[m[1]] = unquote(m[2]);
      }
      return values;
    }
    function chainOf(dir, extraRoot, home) {
      const dirs = [dir, extraRoot, path10.join(home, ".alfred-tools"), path10.join(home, ".alfred")].filter(Boolean);
      return [...new Set(dirs.map((d) => path10.join(d, SECRETS2)))];
    }
    var digestOf2 = (text) => crypto2.createHash("sha256").update(String(text).replace(/\r\n/g, "\n")).digest("hex");
    function valueIn2(name, files) {
      for (const file of files) {
        const value = (readDotenv2(file) || {})[name];
        if (value) return { value, file };
      }
      return null;
    }
    var authValue = (scheme, value) => `${scheme} ${scheme === "Basic" && value.includes(":") ? Buffer.from(value, "utf8").toString("base64") : value}`;
    function parsePair(text) {
      const at = text.search(/[=:]/);
      if (at < 1) return null;
      const header = text.slice(0, at);
      const rest = text.slice(at + 1);
      if (!HEADER_RULE.test(header) || header.toLowerCase() === "authorization") return null;
      if (text[at] === "=") return NAME_RULE2.test(rest) ? { header, var: rest } : null;
      return FIXED_VALUE_RULE.test(rest) ? { header, value: rest } : null;
    }
    function parsePairs2(argv) {
      let root2 = null;
      const pairs = [];
      for (let i = 0; i < argv.length; i++) {
        if (argv[i] === "--header") {
          const pair = i + 1 < argv.length ? parsePair(argv[i + 1]) : null;
          if (!pair) return { error: USAGE2 };
          pairs.push(pair);
          i++;
        } else if (root2 === null) root2 = argv[i];
        else return { error: USAGE2 };
      }
      return { root: root2, pairs };
    }
    function headers(argv, env) {
      if (!env.CLAUDE_CODE_MCP_SERVER_NAME)
        return { out: {}, note: "mcp-headers: prints a header only when Claude Code runs it as a headersHelper (CLAUDE_CODE_MCP_SERVER_NAME is unset) - no key file read" };
      const [name, scheme] = argv;
      if (!name || !NAME_RULE2.test(name) || !scheme || !SCHEME_RULE.test(scheme)) return { out: {}, note: USAGE2 };
      const parsed = parsePairs2(argv.slice(2));
      if ("error" in parsed) return { out: {}, note: parsed.error };
      const { root: extraRoot, pairs } = parsed;
      const home = env.HOME || env.USERPROFILE || os2.homedir();
      const files = chainOf(__dirname, extraRoot ? path10.resolve(extraRoot) : null, home);
      const found = valueIn2(name, files);
      if (found) {
        const out = { Authorization: authValue(scheme, found.value) };
        for (const pair of pairs) {
          const value = "var" in pair ? (valueIn2(pair.var, files) || {}).value : pair.value;
          if (value) out[pair.header] = value;
        }
        return { out, note: null };
      }
      return { out: {}, note: `mcp-headers: no value for ${name} in ${files.join(", ")}` };
    }
    function main() {
      let result;
      try {
        result = headers(process.argv.slice(2), process.env);
      } catch {
        result = { out: {}, note: "mcp-headers: could not read the key files" };
      }
      if (result.note) process.stderr.write(`${result.note.replace(/[\r\n]+/g, " ")}
`);
      process.stdout.write(`${JSON.stringify(result.out)}
`);
    }
    if (__require.main === module) main();
    module.exports = { HELPER_VERSION: HELPER_VERSION2, chainOf, digestOf: digestOf2, readDotenv: readDotenv2, valueIn: valueIn2, authValue, parsePairs: parsePairs2 };
  }
});

// scripts/copied/mcp-bridge.js
var require_mcp_bridge = __commonJS({
  "scripts/copied/mcp-bridge.js"(exports, module) {
    "use strict";
    var fs5 = __require("node:fs");
    var os2 = __require("node:os");
    var path10 = __require("node:path");
    var { spawn: spawn2 } = __require("node:child_process");
    var BRIDGE_VERSION2 = 8;
    var NEEDS_HELPER = 4;
    var CREDENTIAL = /TOKEN|SECRET|PASSWORD|KEY|AUTH/i;
    var NAME_RULE2 = /^[A-Za-z_][A-Za-z0-9_]*$/;
    var SCHEME_RULE = /^[!-~]+$/;
    var PACKAGE_RULE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*@[0-9A-Za-z][0-9A-Za-z.+-]*$/;
    var HEADER_RULE = /^[A-Za-z0-9_-]+$/;
    var FIXED_VALUE_RULE = /^[A-Za-z0-9_.,-]+$/;
    var ENV_PREFIX = "PT_BRIDGE_H";
    var SLUG = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
    var ARG_RULE = /^[A-Za-z0-9_./:@+,=${}-]+$/;
    var CLIENT_FLAG = "--static-oauth-client-metadata";
    var CLIENT_NAMELESS = '{"client_name":"","client_uri":"http://localhost","software_id":"","software_version":""}';
    var CLIENT_NAMED = '{"client_name":"Claude Code","client_uri":"http://localhost","software_id":"","software_version":""}';
    var CLIENT_NAMED_PATH = /\/api\/v4\/mcp\/?$/;
    var PLACEHOLDER2 = /^\{([^{}?]*)(\?)?\}$/;
    var USAGE2 = "usage: node mcp-bridge.js <url template> <KEY_NAME> <SCHEME> <package@version> [<root>] [--header NAME=VAR | --header NAME:value]...";
    var PLAIN = "is not a plain name (letters, digits, _ . -)";
    var RUN_FLAG = "--run";
    var RUN_END = "--";
    var RUN_PAIR2 = /^([A-Za-z_][A-Za-z0-9_]*)=([A-Za-z_][A-Za-z0-9_]*)(\?)?$/;
    var RESERVED_ENV = /^PT_BRIDGE_/;
    var SECRETS2 = ".mcps-secrets";
    var RUN_USAGE = "usage: node mcp-bridge.js --run <ENV>=<KEY_NAME>[?] [<root>] -- <command> [<args>...]";
    var CLIENT_NAME_FLAG = "--client-name";
    var CLIENT_NAME_USAGE = "usage: node mcp-bridge.js --client-name <KEY_NAME> [<root>] -- <command> [<args>...]";
    var CLIENT_URI = "http://localhost";
    var UNSAFE_NAME = /[&|<>^%!"\u0000-\u001f\u007f-\u009f]/g;
    var EXIT = { usage: 2, failed: 1 };
    function partsOf(template) {
      if (typeof template !== "string") return null;
      const m = /^(https?:\/\/[^/{}?#]+)((?:\/[^/]*)*)$/.exec(template);
      if (!m) return null;
      const segments = m[2] ? m[2].split("/").slice(1) : [];
      if (segments.some((s) => !PLACEHOLDER2.test(s) && /[{}?#]/.test(s))) return null;
      return { origin: m[1], segments };
    }
    function clientMetadataOf(url) {
      return [CLIENT_FLAG, CLIENT_NAMED_PATH.test(String(url).split(/[?#]/)[0]) ? CLIENT_NAMED : CLIENT_NAMELESS];
    }
    function templateNames2(template) {
      const parts = partsOf(template);
      if (!parts) return null;
      const names = [];
      for (const [i, s] of parts.segments.entries()) {
        const m = PLACEHOLDER2.exec(s);
        if (!m) continue;
        if (!NAME_RULE2.test(m[1])) return null;
        if (m[2] && i !== parts.segments.length - 1) return null;
        if (names.some((n) => n.name === m[1])) return null;
        names.push({ name: m[1], optional: Boolean(m[2]) });
      }
      return names;
    }
    function fillTemplate(template, values) {
      const parts = partsOf(template);
      if (!parts || !templateNames2(template)) return { error: USAGE2 };
      const out = [];
      for (const s of parts.segments) {
        const m = PLACEHOLDER2.exec(s);
        if (!m) {
          out.push(s);
          continue;
        }
        const v = values[m[1]];
        if (v === void 0 || v === "") {
          if (m[2]) continue;
          return { error: `no value for ${m[1]}` };
        }
        if (!SLUG.test(v)) return { error: `${m[1]} ${PLAIN}` };
        out.push(v);
      }
      return { url: parts.origin + out.map((s) => `/${s}`).join("") };
    }
    function originAllowed(origin) {
      let u;
      try {
        u = new URL(origin);
      } catch {
        return false;
      }
      return u.protocol === "https:" || u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
    }
    function parsePair(text) {
      const at = text.search(/[=:]/);
      if (at < 1) return null;
      const header = text.slice(0, at);
      const rest = text.slice(at + 1);
      if (!HEADER_RULE.test(header) || header.toLowerCase() === "authorization") return null;
      if (text[at] === "=") return NAME_RULE2.test(rest) ? { header, var: rest } : null;
      return FIXED_VALUE_RULE.test(rest) ? { header, value: rest } : null;
    }
    function parsePairs2(argv) {
      let root2 = null;
      const pairs = [];
      for (let i = 0; i < argv.length; i++) {
        if (argv[i] === "--header") {
          const pair = i + 1 < argv.length ? parsePair(argv[i + 1]) : null;
          if (!pair) return null;
          pairs.push(pair);
          i++;
        } else if (root2 === null) root2 = argv[i];
        else return null;
      }
      return { root: root2, pairs };
    }
    function launch(argv, env, { dir, platform, helper: helper2 } = {}) {
      const [template, keyName, scheme, pkg, ...extra] = argv;
      if (!template || !keyName || !NAME_RULE2.test(keyName) || !scheme || !SCHEME_RULE.test(scheme) || !pkg || !PACKAGE_RULE.test(pkg)) return { error: USAGE2 };
      const parsed = parsePairs2(extra);
      if (!parsed) return { error: USAGE2 };
      const { root: globalRoot, pairs } = parsed;
      const names = templateNames2(template);
      if (!names) return { error: USAGE2 };
      if (!originAllowed(partsOf(template).origin)) return { error: "the URL template is not https - mcp-remote takes http only on 127.0.0.1 or localhost" };
      const keyLike = names.find((n) => n.name === keyName || CREDENTIAL.test(n.name));
      if (keyLike) return { error: `${keyLike.name} in the URL template names a key - a key never goes in a URL` };
      const keyPair = pairs.find((p) => p.var === keyName);
      if (keyPair) return { error: `${keyPair.var} in a --header pair is the key's name - a key never goes in another header` };
      const h = helper2 || require_mcp_headers();
      const home = env.HOME || env.USERPROFILE || os2.homedir();
      const files = h.chainOf(dir, globalRoot ? path10.resolve(globalRoot) : null, home);
      const key = h.valueIn(keyName, files);
      if (!key) return { error: `no value for ${keyName} in ${files.join(", ")}` };
      const nearest = (name) => {
        for (const file of files) {
          const all = h.readDotenv(file);
          if (all && Object.hasOwn(all, name)) return all[name] ? { value: all[name], file } : null;
        }
        return null;
      };
      const values = {};
      for (const n of names) {
        const v = n.optional ? nearest(n.name) : h.valueIn(n.name, files);
        if (!v) {
          if (n.optional) continue;
          return { error: `no value for ${n.name} in ${files.join(", ")}` };
        }
        if (!SLUG.test(v.value)) return { error: `${n.name} in ${v.file} ${PLAIN}` };
        if (v.value === key.value) return { error: `${n.name} in ${v.file} holds the key's value - a key never goes in a URL` };
        values[n.name] = v.value;
      }
      const filled = fillTemplate(template, values);
      if (filled.error) return { error: filled.error };
      const pairArgs = [];
      const pairEnv = {};
      for (const pair of pairs) {
        if (!("var" in pair)) {
          pairArgs.push("--header", `${pair.header}:${pair.value}`);
          continue;
        }
        const v = h.valueIn(pair.var, files);
        if (!v) continue;
        if (v.value === key.value) return { error: `${pair.var} in ${v.file} holds the key's value - a key never goes in another header` };
        const envName = `${ENV_PREFIX}${Object.keys(pairEnv).length + 1}`;
        pairEnv[envName] = v.value;
        pairArgs.push("--header", `${pair.header}:\${${envName}}`);
      }
      const tail = ["-y", pkg, filled.url, "--header", "Authorization:${PT_BRIDGE_AUTH}", ...pairArgs, "--transport", "http-only"];
      if (tail.some((a) => !ARG_RULE.test(a))) return { error: USAGE2 };
      tail.push(...clientMetadataOf(filled.url));
      const win = platform === "win32";
      return {
        url: filled.url,
        keyName,
        keyFile: key.file,
        names,
        auth: h.authValue(scheme, key.value),
        command: win ? env.ComSpec || "cmd.exe" : "npx",
        args: win ? ["/d", "/c", "npx", ...tail] : tail,
        childEnv: { ...env, ...pairEnv, PT_BRIDGE_AUTH: h.authValue(scheme, key.value) }
      };
    }
    function runChain(dir, globalRoot) {
      return [...new Set([dir, globalRoot].filter(Boolean).map((d) => path10.join(d, SECRETS2)))];
    }
    function parseRun(argv) {
      const usage = { error: RUN_USAGE, code: EXIT.usage };
      const pair = RUN_PAIR2.exec(argv[0] || "");
      if (!pair || RESERVED_ENV.test(pair[1])) return usage;
      const end = argv.indexOf(RUN_END);
      if (end < 0) return usage;
      const between = argv.slice(1, end);
      const command = argv[end + 1];
      if (between.length > 1 || !command) return usage;
      return { envVar: pair[1], keyName: pair[2], optional: Boolean(pair[3]), globalRoot: between[0] || null, command, args: argv.slice(end + 2) };
    }
    function winLaunch(command, args, env, exists) {
      const base = path10.win32.basename(command).toLowerCase();
      const direct = base === "cmd" || base === "cmd.exe" || /\.(exe|com)$/.test(base);
      const folders = String(env.PATH || env.Path || "").split(";").filter(Boolean);
      if (direct || folders.some((folder) => [".exe", ".com"].some((ext) => exists(path10.win32.join(folder, command + ext))))) return { command, args };
      return { command: env.ComSpec || "cmd.exe", args: ["/d", "/c", command, ...args] };
    }
    function runLaunch(argv, env, { dir, platform, helper: helper2, exists } = {}) {
      const parsed = parseRun(argv);
      if (parsed.error) return parsed;
      const h = helper2 || require_mcp_headers();
      const files = runChain(dir, parsed.globalRoot ? path10.resolve(parsed.globalRoot) : null);
      const found = h.valueIn(parsed.keyName, files);
      if (!found && !parsed.optional) return { error: `no value for ${parsed.keyName} in ${files.join(", ")}`, code: EXIT.failed };
      const start = platform === "win32" ? winLaunch(parsed.command, parsed.args, env, exists || fs5.existsSync) : { command: parsed.command, args: parsed.args };
      return {
        ...start,
        childEnv: found ? { ...env, [parsed.envVar]: found.value } : { ...env },
        envVar: parsed.envVar,
        keyName: parsed.keyName,
        keyFile: found ? found.file : null,
        startName: parsed.command
      };
    }
    function cleanedName(name) {
      return String(name).replace(UNSAFE_NAME, "").replace(/\s+/g, " ").trim();
    }
    function parseClientName(argv) {
      const usage = { error: CLIENT_NAME_USAGE, code: EXIT.usage };
      const keyName = argv[0];
      if (!keyName || !NAME_RULE2.test(keyName) || CREDENTIAL.test(keyName)) return usage;
      const end = argv.indexOf(RUN_END);
      if (end < 0) return usage;
      const between = argv.slice(1, end);
      const command = argv[end + 1];
      const args = argv.slice(end + 2);
      if (between.length > 1 || !command || args.includes(CLIENT_FLAG)) return usage;
      if (!args.every((a) => ARG_RULE.test(a))) return usage;
      return { keyName, globalRoot: between[0] || null, command, args };
    }
    function clientNameLaunch(argv, env, { dir, platform, helper: helper2 } = {}) {
      const parsed = parseClientName(argv);
      if (parsed.error) return parsed;
      const h = helper2 || require_mcp_headers();
      const files = runChain(dir, parsed.globalRoot ? path10.resolve(parsed.globalRoot) : null);
      const found = h.valueIn(parsed.keyName, files);
      if (!found) return { error: `no value for ${parsed.keyName} in ${files.join(", ")}`, code: EXIT.failed };
      const name = cleanedName(found.value);
      if (!name) return { error: `${parsed.keyName} in ${found.file} holds no usable name - write your name there`, code: EXIT.failed };
      const metadata = JSON.stringify({ client_name: name, client_uri: CLIENT_URI, software_id: "", software_version: "" });
      const tail = [...parsed.args, CLIENT_FLAG, metadata];
      const start = platform === "win32" ? winLaunch(parsed.command, tail, env, fs5.existsSync) : { command: parsed.command, args: tail };
      return { ...start, childEnv: { ...env }, keyName: parsed.keyName, keyFile: found.file, startName: parsed.command };
    }
    var fail = (text, code = EXIT.failed) => {
      process.stderr.write(`mcp-bridge: ${String(text).replace(/[\r\n]+/g, " ")}
`);
      process.exit(code);
    };
    function main() {
      const argv = process.argv.slice(2);
      const named = argv[0] === CLIENT_NAME_FLAG;
      const run = argv[0] === RUN_FLAG || named;
      if (run) {
        const checked = named ? parseClientName(argv.slice(1)) : parseRun(argv.slice(1));
        if (checked.error) fail(checked.error, checked.code);
      }
      let helper2 = null;
      try {
        helper2 = require_mcp_headers();
      } catch {
        helper2 = null;
      }
      const number = helper2 && Number.isInteger(helper2.HELPER_VERSION) ? helper2.HELPER_VERSION : "missing";
      if (!helper2 || !(helper2.HELPER_VERSION >= NEEDS_HELPER) || typeof helper2.valueIn !== "function" || typeof helper2.readDotenv !== "function" || typeof helper2.authValue !== "function")
        fail(`mcp-headers.js beside it is helper ${number} - the bridge needs ${NEEDS_HELPER}; run /alfred-tools:fix`);
      let r;
      try {
        const options = { dir: __dirname, platform: process.platform, helper: helper2 };
        r = named ? clientNameLaunch(argv.slice(1), process.env, options) : run ? runLaunch(argv.slice(1), process.env, options) : launch(argv, process.env, options);
      } catch {
        r = { error: "could not read the key files" };
      }
      if (r.error) fail(r.error, r.code);
      const child = spawn2(r.command, r.args, { stdio: "inherit", windowsHide: true, env: r.childEnv });
      child.on("error", (e) => fail(`could not start ${run ? r.startName : "npx"} - ${e.message}`));
      for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => {
        try {
          child.kill(sig);
        } catch {
        }
      });
      child.on("exit", (code, signal) => process.exit(signal ? 1 : code === null ? 1 : code));
    }
    if (__require.main === module) main();
    module.exports = { BRIDGE_VERSION: BRIDGE_VERSION2, clientMetadataOf, NEEDS_HELPER, CREDENTIAL, RUN_FLAG, CLIENT_NAME_FLAG, templateNames: templateNames2, fillTemplate, launch, runChain, parseRun, runLaunch, cleanedName, parseClientName, clientNameLaunch };
  }
});

// scripts/core/shapes.ts
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isTextList = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
var isTextMap = (value) => isRecord(value) && Object.values(value).every((item) => typeof item === "string");

// scripts/core/guards.ts
var isString = (value) => typeof value === "string";
var isOptionalString = (value) => value === void 0 || isString(value);
function isJson(value) {
  if (value === null || ["string", "number", "boolean"].includes(typeof value)) return true;
  if (Array.isArray(value)) return value.every(isJson);
  return isRecord(value) && Object.values(value).every(isJson);
}
var isJsonObject = (value) => isRecord(value) && isJson(value);
var isServerEntry = (value) => isJsonObject(value) && [value["type"], value["command"], value["url"], value["headersHelper"]].every(isOptionalString) && (value["args"] === void 0 || isTextList(value["args"])) && (value["env"] === void 0 || isTextMap(value["env"])) && (value["headers"] === void 0 || isTextMap(value["headers"]));
var isServerMap = (value) => isRecord(value) && Object.values(value).every(isServerEntry);
var isAccountProject = (value) => isRecord(value) && (value["mcpServers"] === void 0 || isServerMap(value["mcpServers"])) && (value["hasTrustDialogAccepted"] === void 0 || typeof value["hasTrustDialogAccepted"] === "boolean");
var errorCode = (caught) => caught instanceof Error && "code" in caught && typeof caught.code === "string" ? caught.code : void 0;
var errorMessage = (caught) => caught instanceof Error ? caught.message : String(caught);

// scripts/core/json-file.ts
var stripBom = (text) => typeof text === "string" && text.charCodeAt(0) === 65279 ? text.slice(1) : text;
var eolOf = (text) => text.includes("\r\n") ? "\r\n" : "\n";
var parseJson = (text) => JSON.parse(stripBom(text));
function blockingStdio(streams = [process.stdout, process.stderr]) {
  for (const stream of streams) {
    try {
      const handle = stream && "_handle" in stream ? stream._handle : null;
      if (isRecord(handle) && typeof handle["setBlocking"] === "function") handle["setBlocking"](true);
    } catch {
    }
  }
}

// scripts/core/constants.ts
var PATH_LIST_SEPARATOR = ";";
var DEFAULT_PATHEXT = ".COM;.EXE;.BAT;.CMD";
var PATH_SEPARATOR_PATTERN = /[\\/]/;
var QUOTED_PATH_ENTRY_PATTERN = /^"(.*)"$/;
var SHIM_FILE_PATTERN = /\.(?:cmd|bat)$/i;
var SHIM_NAME_PATTERN = /^(?:(?:npm|npx|pnpm|yarn)|.*\.(?:cmd|bat))$/i;
var CMD_PROGRAM_PATTERN = /^cmd(\.exe)?$/i;
var CMD_RUN_FLAG_PATTERN = /^\/c$/i;
var CMD_META_PATTERN = /([()\][%!^"`<>&|;, *?])/g;
var CLI_MAX_BUFFER_BYTES = 64 * 1024 * 1024;
var EXIT_GRACE_MS = 2e3;
var FILES = { secrets: ".mcps-secrets", helper: "mcp-headers.js", record: "preferred-tools.json", map: "roots.json", bridge: "mcp-bridge.js", list: "mcps.json", signIns: "mcp-remote-v1", signInHome: "sign-in", namedSignInHome: "oauth", serenaContext: "serena-context.yml", macosExclude: "macos-mcp.toml" };
var ROOT_NAME = ".alfred-tools";
var FORMER_ROOT_NAME = ".preferred-tools";
var MCP_JSON = ".mcp.json";
var PLUGIN_MANIFEST = ".claude-plugin/plugin.json";

// scripts/core/exit.ts
function exitWhenSettled(result, script) {
  void result.then(
    (code) => endWith(code),
    (error) => {
      console.error(`${script}: ${error instanceof Error ? error.message : String(error)}`);
      endWith(1);
    }
  );
}
function endWith(code) {
  process.exitCode = code;
  setTimeout(() => process.exit(), EXIT_GRACE_MS).unref();
}

// scripts/sign-in/effects.ts
import { spawn, spawnSync as spawnSync2 } from "node:child_process";
import fs4 from "node:fs";
import readline from "node:readline";

// scripts/core/account.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
var homeDir = (env = process.env) => env.HOME || env.USERPROFILE || os.homedir();
var accountFile = (env = process.env) => env.CLAUDE_CONFIG_DIR ? path.join(path.resolve(env.CLAUDE_CONFIG_DIR), ".claude.json") : path.join(homeDir(env), ".claude.json");
function projectKey(dir) {
  try {
    return fs.realpathSync.native(dir);
  } catch {
    return path.resolve(dir);
  }
}
function localRoot(project) {
  if (fs.existsSync(path.join(project, ".git")) || !fs.existsSync(project)) return project;
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: project, encoding: "utf8", windowsHide: true });
  return result.status === 0 && result.stdout.trim() ? path.resolve(result.stdout.trim()) : project;
}
function readState(file, isDoc) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (caught) {
    const missing = errorCode(caught) === "ENOENT";
    return { file, state: missing ? "missing" : "unreadable", doc: null, error: missing ? null : errorMessage(caught) };
  }
  if (!text.trim()) return { file, state: "empty", doc: null, error: null };
  try {
    const doc = parseJson(text);
    if (!isRecord(doc)) return { file, state: "malformed", doc: null, error: "not a JSON object" };
    if (!isDoc(doc)) return { file, state: "malformed", doc: null, error: "a field holds a value of the wrong type" };
    return { file, state: "ok", doc, error: null };
  } catch (caught) {
    return { file, state: "malformed", doc: null, error: errorMessage(caught) };
  }
}
var isAccountTop = (value) => (value["mcpServers"] === void 0 || isServerMap(value["mcpServers"])) && (value["projects"] === void 0 || isRecord(value["projects"]));
function entryKey(projects, project, platform) {
  if (platform !== "win32") return [projectKey(project), path.resolve(project)].find((key) => Boolean(projects[key]));
  let real = null;
  try {
    real = fs.realpathSync.native(project);
  } catch {
  }
  const want = [path.win32.resolve(project), real].filter((folder) => Boolean(folder)).map((folder) => folder.replace(/\\/g, "/"));
  return want.find((candidate) => Object.hasOwn(projects, candidate)) ?? Object.keys(projects).find((projectPath) => want.some((candidate) => candidate.toLowerCase() === projectPath.toLowerCase()));
}
function readAccount(env, project, platform = process.platform) {
  const file = accountFile(env);
  const state = readState(file, isAccountTop);
  const top = state.doc || {};
  const entries = top.projects || {};
  const key = entryKey(entries, localRoot(project), platform);
  const entry = key === void 0 ? void 0 : entries[key];
  if (entry !== void 0 && !isAccountProject(entry)) return { file, state: "malformed", doc: null, error: "a field holds a value of the wrong type", user: {}, local: {}, projects: {} };
  const projects = Object.fromEntries(Object.entries(entries).filter((pair) => isAccountProject(pair[1])));
  const doc = state.doc ? { ...state.doc, projects } : null;
  return { ...state, doc, user: top.mcpServers || {}, local: entry && entry.mcpServers || {}, projects };
}
function readRegistration(name, scope, project, env) {
  if (scope === "project") {
    const state = readState(path.join(project, MCP_JSON), isAccountProject);
    return state.doc && state.doc.mcpServers ? state.doc.mcpServers[name] : void 0;
  }
  const account = readAccount(env, project);
  return (scope === "user" ? account.user : account.local)[name];
}

// scripts/cursor/cursor-mcp.ts
import fs3 from "node:fs";

// scripts/roots/roots.ts
import path8 from "node:path";

// scripts/core/plugin-root.ts
import fs2 from "node:fs";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
function findPluginRoot(start) {
  let dir = start;
  for (; ; ) {
    if (fs2.existsSync(path2.join(dir, PLUGIN_MANIFEST))) return dir;
    const parent = path2.dirname(dir);
    if (parent === dir) throw new Error(`alfred-tools: no ${PLUGIN_MANIFEST} above ${start}`);
    dir = parent;
  }
}
var root;
function pluginRoot() {
  return root ??= findPluginRoot(path2.dirname(fileURLToPath(import.meta.url)));
}

// scripts/core/cmd-line.ts
import path3 from "node:path";
function argvQuote(arg) {
  let out = '"';
  let slashes2 = 0;
  for (const character of String(arg)) {
    if (character === "\\") {
      slashes2++;
      continue;
    }
    out += character === '"' ? `${"\\".repeat(slashes2 * 2 + 1)}"` : `${"\\".repeat(slashes2)}${character}`;
    slashes2 = 0;
  }
  return `${out}${"\\".repeat(slashes2 * 2)}"`;
}
var cmdArgOnce = (arg) => argvQuote(arg).replace(CMD_META_PATTERN, "^$1");
var cmdArg = (arg) => cmdArgOnce(arg).replace(CMD_META_PATTERN, "^$1");
function envValue(env, name) {
  const last = Object.keys(env).filter((key) => key.toUpperCase() === name).at(-1);
  return last === void 0 ? void 0 : env[last];
}
function resolveOnPath(name, env, exists, cwd) {
  const hasPath = PATH_SEPARATOR_PATTERN.test(name);
  const hasExtension = path3.extname(name) !== "";
  const asWritten = cwd === void 0 || path3.isAbsolute(name) ? name : path3.resolve(cwd, name);
  if ((hasPath || hasExtension) && exists(asWritten)) return asWritten;
  if (hasPath) return null;
  const extensions = [...hasExtension ? [""] : [], ...(envValue(env, "PATHEXT") || DEFAULT_PATHEXT).split(PATH_LIST_SEPARATOR).filter(Boolean)];
  const directories = [...cwd === void 0 ? [] : [cwd], ...(envValue(env, "PATH") ?? "").split(PATH_LIST_SEPARATOR).map((directory) => directory.replace(QUOTED_PATH_ENTRY_PATTERN, "$1")).filter(Boolean)];
  for (const directory of directories) {
    for (const extension of extensions) {
      const file = path3.join(directory, `${name}${extension}`);
      if (exists(file)) return file;
    }
  }
  return null;
}
var throughCmd = (command, args) => CMD_PROGRAM_PATTERN.test(command) && CMD_RUN_FLAG_PATTERN.test(args[0] || "");
function launchOf(command, args) {
  const [name = command, ...rest] = throughCmd(command, args) ? args.slice(1) : [command, ...args];
  return { name, rest };
}
function shimOfLaunch(command, args, env, exists, cwd) {
  const resolved = resolveOnPath(launchOf(command, args).name, env, exists, cwd);
  return resolved === null ? void 0 : SHIM_FILE_PATTERN.test(resolved);
}
function spawnArgs(command, args, platform, shim) {
  if (platform !== "win32") return { file: command, args, shell: false };
  const { name, rest } = launchOf(command, args);
  const doubled = shim ?? SHIM_NAME_PATTERN.test(name);
  return { file: [name, ...rest.map(doubled ? cmdArg : cmdArgOnce)].join(" "), args: [], shell: true };
}

// scripts/entries/platform.ts
import path4 from "node:path";
var pathFor = (platform) => platform === "win32" ? path4.win32 : path4.posix;
var slashes = (pathText) => pathText.replace(/\\/g, "/");

// scripts/entries/locations.ts
var familyOf = (scope) => scope === "user" ? "global" : "project";

// scripts/keys/keys.ts
var import_mcp_headers = __toESM(require_mcp_headers(), 1);
import path6 from "node:path";

// scripts/entries/launcher.ts
import path5 from "node:path";

// scripts/entries/constants.ts
var NODE_COMMAND = "node";
var SIGN_IN_CLIENT = {
  flag: "--static-oauth-client-metadata",
  name: "Claude Code",
  nameless: '{"client_name":"","client_uri":"http://localhost","software_id":"","software_version":""}',
  named: '{"client_name":"Claude Code","client_uri":"http://localhost","software_id":"","software_version":""}',
  namedPath: /\/api\/v4\/mcp\/?$/,
  userNamedHost: "mcp.atlassian.com"
};
var CLIENT_NAME = { flag: "--client-name", keyName: "ATLASSIAN_CLIENT_NAME", end: "--", row: "atlassian" };

// scripts/entries/launcher.ts
var isNodeCommand = (command) => path5.basename(slashes(command)).replace(/\.exe$/i, "").toLowerCase() === "node";
var isBridgePath = (argument) => slashes(argument).split("/").pop() === FILES.bridge;
function clientNameParts(entry) {
  if (!entry || typeof entry !== "object" || typeof entry.command !== "string" || !Array.isArray(entry.args) || !isNodeCommand(entry.command)) return null;
  const args = entry.args.map(String);
  const at = args.findIndex(isBridgePath);
  const bridgePath = args[at];
  const keyName = args[at + 2];
  if (at < 0 || bridgePath === void 0 || args[at + 1] !== CLIENT_NAME.flag || !keyName) return null;
  const end = args.indexOf(CLIENT_NAME.end, at + 3);
  if (end < 0 || end > at + 4) return null;
  const command = args[end + 1];
  if (!command) return null;
  const globalRoot = end === at + 4 ? args[at + 3] || null : null;
  const inner = { command, args: args.slice(end + 2), ...entry.env ? { env: entry.env } : {} };
  return { path: bridgePath, keyName, globalRoot, inner };
}
var clientNameArgs = (parts, command, args) => [parts.path, CLIENT_NAME.flag, parts.keyName, ...parts.globalRoot ? [parts.globalRoot] : [], CLIENT_NAME.end, command, ...args];

// scripts/keys/keys.ts
var KEY_FILES = [path6.join(ROOT_NAME, ".secrets"), path6.join(FORMER_ROOT_NAME, ".secrets")];
var SECRETS = FILES.secrets;

// scripts/entries/entry.ts
var import_mcp_bridge = __toESM(require_mcp_bridge(), 1);
var import_mcp_headers2 = __toESM(require_mcp_headers(), 1);

// scripts/entries/client-name.ts
function needsUserName(url) {
  try {
    return new URL(url).hostname === SIGN_IN_CLIENT.userNamedHost;
  } catch {
    return false;
  }
}

// scripts/entries/sign-in.ts
function signInMetadataOf(url) {
  return SIGN_IN_CLIENT.namedPath.test(url.split(/[?#]/)[0] ?? url) ? SIGN_IN_CLIENT.named : SIGN_IN_CLIENT.nameless;
}
function isCurrentSignIn(entry) {
  const parts = signInParts(entry);
  if (!entry || !parts) return false;
  if (slashes(parts.dir).split("/").at(-1) !== FILES.signInHome) return false;
  if (needsUserName(parts.url)) return parts.bridge?.keyName === CLIENT_NAME.keyName;
  const args = (entry.args || []).map(String);
  const at = args.indexOf(SIGN_IN_CLIENT.flag);
  return parts.bridge === null && at >= 0 && args[at + 1] === signInMetadataOf(parts.url);
}
function npxLaunchOf(entry) {
  const bridge = clientNameParts(entry);
  const launch = bridge ? bridge.inner : entry;
  if (!launch || typeof launch !== "object" || typeof launch.command !== "string" || !Array.isArray(launch.args)) return null;
  let command = launch.command;
  let args = launch.args.map(String);
  if (throughCmd(command, args)) {
    command = args[1] || "";
    args = args.slice(2);
  }
  const slashed = slashes(command);
  if (slashed.slice(slashed.lastIndexOf("/") + 1).replace(/\.(cmd|exe)$/i, "").toLowerCase() !== "npx") return null;
  return { args, bridge };
}
function signInParts(entry) {
  const launched = npxLaunchOf(entry);
  if (!entry || !launched) return null;
  const { args } = launched;
  const at = args.findIndex((argument) => /^mcp-remote@\S+$/.test(argument));
  const pin = args[at];
  if (at < 0 || pin === void 0) return null;
  const url = args.slice(at + 1).find((argument) => !argument.startsWith("-"));
  if (url === void 0) return null;
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(parsedUrl.protocol)) return null;
  const dir = entry.env && entry.env["MCP_REMOTE_CONFIG_DIR"];
  return typeof dir === "string" && dir ? { url, dir, pin, bridge: launched.bridge } : null;
}

// scripts/roots/roots.ts
var helper = __toESM(require_mcp_headers(), 1);

// scripts/catalog/catalog.ts
import path7 from "node:path";
var CATALOG_DIR = path7.join(pluginRoot(), "catalog");

// scripts/roots/roots.ts
var import_mcp_bridge2 = __toESM(require_mcp_bridge(), 1);
var ROOT_FILE_NAMES = [FILES.secrets, FILES.helper, FILES.bridge, FILES.list, FILES.record, FILES.serenaContext, ".secrets"];
var READ_GUARD = { signIns: `Read(//**/${FILES.signIns}/**)`, secrets: `Read(//**/${FILES.secrets})` };
var COPIED_FOLDER = path8.join("scripts", "copied");

// scripts/cursor/constants.ts
var CURSOR_FOLDER = ".cursor";
var CURSOR_FILE = "mcp.json";

// scripts/cursor/cursor-mcp.ts
function fileFor(family, context) {
  const pathApi = pathFor(context.platform);
  if (family === "global") return pathApi.join(context.home || homeDir(context.env || process.env), CURSOR_FOLDER, CURSOR_FILE);
  if (!context.project) throw new Error("Cursor's project file needs the project folder, and none was given");
  return pathApi.join(context.project, CURSOR_FOLDER, CURSOR_FILE);
}
var isCursorDoc = (value) => isRecord(value) && isRecord(value["mcpServers"]);
var serversIn = (doc) => Object.fromEntries(Object.entries(doc.mcpServers).filter((pair) => isServerEntry(pair[1])));
function readCursor(file) {
  let stats;
  try {
    stats = fs3.lstatSync(file);
  } catch (caught) {
    const code = errorCode(caught);
    return code === "ENOENT" || code === "ENOTDIR" ? { state: "absent", doc: { mcpServers: {} }, servers: {}, lineEnd: "\n" } : { state: "bad", doc: null, lineEnd: "\n", error: code };
  }
  if (stats.isSymbolicLink()) return { state: "symlink", doc: null, lineEnd: "\n" };
  let text;
  try {
    text = fs3.readFileSync(file, "utf8");
  } catch (caught) {
    return { state: "bad", doc: null, lineEnd: "\n", error: errorCode(caught) };
  }
  const lineEnd = eolOf(text);
  let doc;
  try {
    doc = parseJson(text);
  } catch {
    return { state: "bad", doc: null, lineEnd };
  }
  if (!isCursorDoc(doc)) return { state: "shape", doc: null, lineEnd };
  return { state: "ok", doc, servers: serversIn(doc), lineEnd, text };
}
function cursorEntryOf(name, scope, place) {
  const read = readCursor(fileFor(familyOf(scope), place));
  return read.state === "ok" && Object.hasOwn(read.servers, name) ? read.servers[name] : void 0;
}

// scripts/sign-in/constants.ts
var CLIENT_BIN = "mcp-remote-client";
var NPX = "npx";
var NPX_FLAGS = ["-y", "-p"];
var CMD_RUN = ["cmd", "/c"];
var TASKKILL_TREE = ["/T", "/F"];
var AUTH_TIMEOUT_FLAG = "--auth-timeout";
var AUTH_TIMEOUT_SECONDS = 300;
var RUN_TIMEOUT_MS = 32e4;
var TIMEOUT_ERROR_CODE = "ETIMEDOUT";
var TOKENS_SUFFIX = "_tokens.json";
var SCOPES = ["project", "local", "user"];
var USAGE = "usage: sign-in.mjs <name> <project|local|user>";
var EXIT_CODE = { ok: 0, failed: 1, usage: 2 };
var LINE = {
  signedIn: "signed in",
  notSharedForm: "not the shared sign-in form (mcp-remote with its sign-in folder) - nothing to sign in",
  notNamed: "an older sign-in form, whose client shows an app name ('MCP CLI Proxy' up to 0.12, 'Claude Code' in 0.13.1-0.13.2) - run /alfred-tools:update first (sign-in-name)",
  noTokens: "the client finished but no sign-in was stored"
};
var AUTHORIZE_MARKER = "Please authorize this client by visiting:";
var NO_BROWSER_MARKER = "Could not open a browser automatically";
var PID_PREFIX_PATTERN = /^\[\d+\]\s*/;
var LINK_PROTOCOL = "https:";
var UNSAFE_LINK_CHARACTER = /[\s\u0000-\u001f\u007f-\u009f]/;
var MAX_LINE_LENGTH = 65536;
var REASON_PATTERN = /error|rejected|refused|denied|invalid|failed|no value for|no usable name/i;
var STACK_LINE_PATTERN = /^(?:\[\d+\])?\s+at\s/;
var URL_QUERY_PATTERN = /\?\S*/g;
var SECRET_PATTERN = /\b(code|state|\w*token|\w*secret|code_verifier|password)["']?\s*[=:]\s*\S+/gi;
var REDACTED = "<redacted>";
var CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f-\u009f]/g;
var REASON_LINE_LIMIT = 3;
var REASON_LENGTH_LIMIT = 300;
var REASON_SEPARATOR = " | ";
var KILL_GRACE_MS = 5e3;
var STDERR_GRACE_MS = 2e3;
var SIGNAL_EXIT_CODE = /* @__PURE__ */ new Map([["SIGINT", 130], ["SIGTERM", 143]]);

// scripts/sign-in/authorize-link.ts
function httpsLinkOf(text) {
  if (UNSAFE_LINK_CHARACTER.test(text)) return null;
  try {
    return new URL(text).protocol === LINK_PROTOCOL ? text : null;
  } catch {
    return null;
  }
}
function watchAuthorize() {
  let link = null;
  let afterMarker = false;
  let announced = false;
  return {
    link: () => link,
    feed(rawLine) {
      if (rawLine.length > MAX_LINE_LENGTH) {
        afterMarker = false;
        return null;
      }
      const text = rawLine.replace(PID_PREFIX_PATTERN, "").trim();
      const wasAfterMarker = afterMarker;
      afterMarker = text.startsWith(AUTHORIZE_MARKER);
      if (wasAfterMarker && link === null) link = httpsLinkOf(text);
      if (!text.startsWith(NO_BROWSER_MARKER) || announced || link === null) return null;
      announced = true;
      return link;
    }
  };
}

// scripts/sign-in/sign-in.ts
import crypto from "node:crypto";
import path9 from "node:path";
function signInCommand(entry, platform) {
  const parts = signInParts(entry);
  if (!parts) return null;
  const client = [...NPX_FLAGS, parts.pin, CLIENT_BIN, parts.url, AUTH_TIMEOUT_FLAG, String(AUTH_TIMEOUT_SECONDS)];
  const env = {};
  for (const [variableName, value] of Object.entries(entry.env || {})) if (typeof value === "string") env[variableName] = value;
  if (parts.bridge) return { command: NODE_COMMAND, args: clientNameArgs(parts.bridge, NPX, client), env };
  const args = [...client, SIGN_IN_CLIENT.flag, signInMetadataOf(parts.url)];
  const [shell, runFlag] = CMD_RUN;
  const launch = platform === "win32" ? { command: shell, args: [runFlag, NPX, ...args] } : { command: NPX, args };
  return { ...launch, env };
}
var tokensFileOf = (dir, url) => path9.join(dir, FILES.signIns, `${crypto.createHash("md5").update(url).digest("hex")}${TOKENS_SUFFIX}`);
function reasonLineOf(rawLine) {
  if (rawLine.length > MAX_LINE_LENGTH || STACK_LINE_PATTERN.test(rawLine)) return null;
  const text = rawLine.replace(PID_PREFIX_PATTERN, "").replace(URL_QUERY_PATTERN, "").replace(SECRET_PATTERN, `$1=${REDACTED}`).replace(CONTROL_CHARACTER_PATTERN, "").trim();
  return REASON_PATTERN.test(text) ? text.slice(0, REASON_LENGTH_LIMIT) : null;
}
function failureOf(result, link, reasons = []) {
  if (result.error && errorCode(result.error) === TIMEOUT_ERROR_CODE) {
    return `sign-in failed: gave up after ${AUTH_TIMEOUT_SECONDS} s waiting for the browser sign-in${link ? ` - the link was ${link}; run it again and open the link it prints` : ""}`;
  }
  if (result.error) return `sign-in failed: ${result.error.message}`;
  if (result.signal) return `sign-in failed: the client was stopped by ${result.signal} (it waits ${AUTH_TIMEOUT_SECONDS} s for the browser)`;
  return `sign-in failed: exit ${result.status}${reasons.length ? ` - ${reasons.join(REASON_SEPARATOR)}` : ""}`;
}

// scripts/sign-in/effects.ts
var signInSpawnArgs = spawnArgs;
var running = /* @__PURE__ */ new Set();
function stopTree(child) {
  if (process.platform === "win32") {
    if (child.exitCode === null && child.signalCode === null) spawnSync2("taskkill", ["/pid", String(child.pid), ...TASKKILL_TREE], { windowsHide: true });
    return;
  }
  const pid = child.pid;
  if (pid === void 0) return;
  const kill = (signal) => {
    try {
      process.kill(-pid, signal);
    } catch {
    }
  };
  kill("SIGTERM");
  setTimeout(() => kill("SIGKILL"), KILL_GRACE_MS).unref();
}
var stopRunningClients = () => {
  for (const child of running) stopTree(child);
};
function stopClientOnSignal(target = process, exit = process.exit, stop = stopRunningClients) {
  for (const [signal, code] of SIGNAL_EXIT_CODE) {
    target.once(signal, () => {
      stop();
      exit(code);
    });
  }
}
var realRun = (command, args, { cwd, env, timeoutMs }, onStderrLine) => new Promise((resolve) => {
  const shim = process.platform === "win32" ? shimOfLaunch(command, args, env, fs4.existsSync, cwd) : void 0;
  const launch = signInSpawnArgs(command, args, process.platform, shim);
  let child;
  try {
    child = spawn(launch.file, launch.args, { cwd, env, windowsHide: true, stdio: ["ignore", "ignore", "pipe"], shell: launch.shell, detached: process.platform !== "win32" });
  } catch (caught) {
    resolve({ status: null, signal: null, error: caught instanceof Error ? caught : new Error(String(caught)) });
    return;
  }
  running.add(child);
  let timedOut = false;
  let settled = false;
  let drainTimer;
  const finish = (result) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    clearTimeout(drainTimer);
    running.delete(child);
    resolve(result);
  };
  const timer = setTimeout(() => {
    timedOut = child.exitCode === null && child.signalCode === null;
    stopTree(child);
  }, timeoutMs);
  if (child.stderr) readline.createInterface({ input: child.stderr, crlfDelay: Infinity }).on("line", onStderrLine);
  child.on("error", (error) => finish({ status: null, signal: null, error }));
  child.on("exit", () => {
    drainTimer = setTimeout(() => child.stderr?.destroy(), STDERR_GRACE_MS);
  });
  child.on("close", (status, signal) => {
    const error = timedOut ? Object.assign(new Error("the sign-in run timed out"), { code: TIMEOUT_ERROR_CODE }) : null;
    finish({ status, signal: timedOut ? signal || "SIGTERM" : signal, error });
  });
});
async function signIn(name, scope, { env, run, project = process.cwd(), print = () => {
} }) {
  const entry = readRegistration(name, scope, project, env) ?? cursorEntryOf(name, scope, { platform: process.platform, project, env });
  if (!entry) return { ok: false, line: `no server '${name}' at ${scope} scope` };
  const launch = signInCommand(entry, process.platform);
  const parts = signInParts(entry);
  if (!launch || !parts) return { ok: false, line: LINE.notSharedForm };
  if (!isCurrentSignIn(entry)) return { ok: false, line: LINE.notNamed };
  const watch = watchAuthorize();
  const reasons = [];
  const onStderrLine = (line) => {
    const reason = reasonLineOf(line);
    if (reason !== null) {
      reasons.push(reason);
      if (reasons.length > REASON_LINE_LIMIT) reasons.shift();
    }
    const link = watch.feed(line);
    if (link) print(`${name}: no browser opened - open this link to sign in: ${link}`);
  };
  const result = await run(launch.command, launch.args, { cwd: project, env: { ...env, ...launch.env }, timeoutMs: RUN_TIMEOUT_MS }, onStderrLine);
  if (result.error || result.signal || result.status !== 0) return { ok: false, line: failureOf(result, watch.link(), reasons) };
  if (!fs4.existsSync(tokensFileOf(parts.dir, parts.url))) return { ok: false, line: LINE.noTokens };
  return { ok: true, line: LINE.signedIn };
}
var commandIo = (options) => ({
  env: options.env ?? process.env,
  run: options.run ?? realRun,
  project: options.project ?? process.cwd(),
  log: options.log ?? ((...lines) => console.log(lines.join("\n"))),
  warn: (line) => console.error(line)
});

// scripts/sign-in/command.ts
async function runSignInCommand(argv, options = {}) {
  const { env, run, project, log, warn } = commandIo(options);
  const [name, scope] = argv;
  if (!name || !scope || !SCOPES.includes(scope)) {
    warn(USAGE);
    return EXIT_CODE.usage;
  }
  const result = await signIn(name, scope, { env, run, project, print: (line) => log(line) });
  log(`${name}: ${result.line}`);
  return result.ok ? EXIT_CODE.ok : EXIT_CODE.failed;
}

// scripts/sign-in.ts
blockingStdio();
stopClientOnSignal();
exitWhenSettled(runSignInCommand(process.argv.slice(2)), "sign-in");
