// The copy and the removal of a file or a whole folder. Node's own fs.cpSync and fs.rmSync are not used: on versions the
// plugin runs on, on Windows with non-ASCII letters in a path, cpSync can kill the process and rmSync can remove nothing
// and say nothing, and cpSync can lose a folder's 0700 and merge into a folder that is already there.
import fs from 'node:fs';
import path from 'node:path';
import { errorCode } from './guards.ts';
import { NETWORK_PATH } from './constants.ts';
import type { CopiedEntry } from './types.ts';

// The type a link needs on Windows, ignored elsewhere: a junction takes no privilege, but holds a local absolute target
// only
function linkType(link: string, target: string): fs.symlink.Type
{
    const onNetwork = NETWORK_PATH.test(target);
    let toFolder: boolean;
    // a share that does not answer is taken for a folder; any other link to nothing is made as a file link
    try { toFolder = fs.statSync(link).isDirectory(); }
    catch { toFolder = onNetwork; }
    if (!toFolder) return 'file';
    return !onNetwork && path.win32.isAbsolute(target) ? 'junction' : 'dir';
}

function isInside(folder: string, target: string): boolean
{
    const relative = path.relative(path.resolve(folder), path.resolve(target));
    return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

// Each path is noted as soon as it is made, so a failed copy takes back those and nothing else
function copyEntry(from: string, to: string, made: CopiedEntry[]): void
{
    const stats = fs.lstatSync(from);
    if (stats.isSymbolicLink())
    {
        const target = fs.readlinkSync(from);
        fs.symlinkSync(target, to, linkType(from, target));
        made.push({ path: to, isFolder: false });
    }
    else if (stats.isFile())
    {
        fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
        made.push({ path: to, isFolder: false });
    }
    else if (stats.isDirectory())
    {
        const names = fs.readdirSync(from);
        fs.mkdirSync(to);
        made.push({ path: to, isFolder: true });
        // the umask may have taken the owner's own bits; the source's mode is set last, so a read-only folder still fills
        fs.chmodSync(to, 0o700);
        for (const name of names) copyEntry(path.join(from, name), path.join(to, name), made);
        fs.chmodSync(to, stats.mode & 0o7777);
    }
    // reading a fifo or a socket can wait for ever
    else throw new Error(`${from} is not a file, a folder or a link - not copied`);
}

// Newest first. A folder that now holds another process's file stays. -> false when anything that was made is left
function removeCopied(made: CopiedEntry[]): boolean
{
    // a folder already set read-only would keep its contents
    for (const entry of made.filter((candidate) => candidate.isFolder))
    {
        try { fs.chmodSync(entry.path, 0o700); }
        catch { /* the removal below says whether anything is left */ }
    }
    let isAllGone = true;
    for (const entry of made.toReversed())
    {
        try
        {
            if (entry.isFolder) removeFolder(entry.path);
            else fs.unlinkSync(entry.path);
        }
        catch (caught) { if (errorCode(caught) !== 'ENOENT') isAllGone = false; }
    }
    return isAllGone;
}

// A file, a link or a whole folder to a path that is free: anything already there throws EEXIST and is not touched, and a
// copy that fails removes what it made itself. A link is made again with the same target, never followed; a folder keeps
// its mode.
export function copyTree(from: string, to: string): void
{
    if (isInside(from, to)) throw Object.assign(new Error(`${to} is inside ${from} - not copied`), { code: 'EINVAL' });
    const made: CopiedEntry[] = [];
    try { copyEntry(from, to, made); }
    catch (copyFailure)
    {
        // the copy's own error and code are what the caller sees
        if (!removeCopied(made) && copyFailure instanceof Error) copyFailure.message += ` - a partial copy is left at ${to}`;
        throw copyFailure;
    }
}

function removeFolder(folder: string): void
{
    try { fs.rmdirSync(folder); }
    catch (caught)
    {
        const code = errorCode(caught);
        // Windows refuses a folder that carries the read-only attribute until the attribute is off
        if (process.platform !== 'win32' || (code !== 'EPERM' && code !== 'EACCES')) throw caught;
        fs.chmodSync(folder, 0o700);
        fs.rmdirSync(folder);
    }
}

// A file, a link or a whole folder; one that is not there is fine. A link is removed, never followed.
export function removeTree(target: string): void
{
    let stats: fs.Stats;
    try { stats = fs.lstatSync(target); }
    catch (caught)
    {
        if (errorCode(caught) === 'ENOENT') return;
        throw caught;
    }
    if (!stats.isDirectory()) { removeFile(target); return; }
    for (const name of fs.readdirSync(target)) removeTree(path.join(target, name));
    removeFolder(target);
}

// One file or link; one that is not there is fine, and a folder throws.
export function removeFile(file: string): void
{
    try { fs.unlinkSync(file); }
    catch (caught) { if (errorCode(caught) !== 'ENOENT') throw caught; }
}
