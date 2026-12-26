import { EXIT_GRACE_MS } from './constants.ts';

// The end of an entry whose command is async: the command's code, or - when the command rejects - one line naming the
// script and the error and code 1, never Node's unhandled-rejection trace.
export function exitWhenSettled(result: Promise<number>, script: string): void
{
    // endWith ends the run on either path, so nothing waits on the promise this returns
    void result.then(
        (code) => endWith(code),
        (error: unknown) =>
        {
            console.error(`${script}: ${error instanceof Error ? error.message : String(error)}`);
            endWith(1);
        },
    );
}

// The process ends by itself: on Windows with Node 24 before 24.20.0 and Node 26 before 26.7.0, process.exit() right
// after a fetch can abort on a libuv assertion (nodejs/node issue 56645). The unref'd timer keeps no process alive, and
// only ends one that a handle still holds after the grace.
function endWith(code: number): void
{
    process.exitCode = code;
    setTimeout(() => process.exit(), EXIT_GRACE_MS).unref();
}
