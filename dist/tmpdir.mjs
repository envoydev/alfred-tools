#!/usr/bin/env node
// Built from the TypeScript in scripts/ by npm run build - do not edit.
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);

// scripts/core/tmpdir.ts
import fs2 from "node:fs";
import os from "node:os";
import path2 from "node:path";

// scripts/core/tree.ts
import fs from "node:fs";
import path from "node:path";

// scripts/core/guards.ts
var errorCode = (caught) => caught instanceof Error && "code" in caught && typeof caught.code === "string" ? caught.code : void 0;

// scripts/core/constants.ts
var CLI_MAX_BUFFER_BYTES = 64 * 1024 * 1024;

// scripts/core/tree.ts
function removeFolder(folder) {
  try {
    fs.rmdirSync(folder);
  } catch (caught) {
    const code = errorCode(caught);
    if (process.platform !== "win32" || code !== "EPERM" && code !== "EACCES") throw caught;
    fs.chmodSync(folder, 448);
    fs.rmdirSync(folder);
  }
}
function removeTree(target) {
  let stats;
  try {
    stats = fs.lstatSync(target);
  } catch (caught) {
    if (errorCode(caught) === "ENOENT") return;
    throw caught;
  }
  if (!stats.isDirectory()) {
    removeFile(target);
    return;
  }
  for (const name of fs.readdirSync(target)) removeTree(path.join(target, name));
  removeFolder(target);
}
function removeFile(file) {
  try {
    fs.unlinkSync(file);
  } catch (caught) {
    if (errorCode(caught) !== "ENOENT") throw caught;
  }
}

// scripts/core/tmpdir.ts
var PREFIX = "alfred-tools-";
var MAX_AGE_MS = 24 * 3600 * 1e3;
var realPathOf = (target) => fs2.realpathSync.native(target);
var tempRoot = () => realPathOf(os.tmpdir());
function sweepTempDirs(now = Date.now()) {
  const root = tempRoot();
  for (const name of fs2.readdirSync(root)) {
    if (!name.startsWith(PREFIX)) continue;
    const folder = path2.join(root, name);
    try {
      const stats = fs2.lstatSync(folder);
      if (stats.isDirectory() && now - stats.mtimeMs > MAX_AGE_MS) removeTree(folder);
    } catch {
    }
  }
}
function makeTempDir() {
  try {
    sweepTempDirs();
  } catch {
  }
  return fs2.mkdtempSync(path2.join(tempRoot(), PREFIX));
}

// scripts/tmpdir.ts
process.stdout.write(`${makeTempDir()}
`);
