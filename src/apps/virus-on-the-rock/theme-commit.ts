/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

/** representations per commit of a theme change (measured on Machinery of Life, progress/2026-11-30-theme-route.md) */
export const ThemeSwapChunk = 16;
/** frames a chunk waits for another commit or a load before it goes on regardless */
const MaxBusyFrames = 600;

export interface ChunkPorts<T> {
    readonly commit: (chunk: ReadonlyArray<T>) => Promise<void>,
    /** resolves on the next frame */
    readonly nextFrame: () => Promise<void>,
    /** another commit or a load is running */
    readonly busy: () => boolean,
}

/**
 * Commit `jobs` in chunks, a frame between them, so the colour rebuild of a scene of hundreds of representations is spread over frames.
 * A chunk that finds another commit or a load running waits for it; if that lasts MaxBusyFrames the rest is not committed (a commit
 * over another loses its edits) and the result is false; a failing chunk rejects. True when every chunk was committed
 */
export async function commitInChunks<T>(jobs: ReadonlyArray<T>, chunk: number, ports: ChunkPorts<T>): Promise<boolean> {
    for (let i = 0; i < jobs.length; i += chunk) {
        if (i > 0) {
            await ports.nextFrame();
            let waited = 0;
            while (ports.busy()) {
                if (++waited > MaxBusyFrames) return false;
                await ports.nextFrame();
            }
        }
        await ports.commit(jobs.slice(i, i + chunk));
    }
    return true;
}

/**
 * Runs the structure sync when the hierarchy changes, except while held: a theme commit fires the hierarchy event once per
 * commit (14 full syncs for one swap on Machinery of Life), though no structure changed. A hold remembers the structures
 * (their signature); at the last release the sync runs once if a request came in and the signature differs
 */
export class StructureSyncGate {
    private holds = 0;
    private requested = false;
    private heldSignature = '';

    constructor(private readonly signature: () => string, private readonly run: () => void) { }

    request() {
        if (this.holds === 0) this.run();
        else this.requested = true;
    }

    /** returns the release; calling it twice counts once */
    hold(): () => void {
        if (this.holds++ === 0) { this.requested = false; this.heldSignature = this.signature(); }
        let released = false;
        return () => {
            if (released) return;
            released = true;
            if (--this.holds > 0) return;
            if (this.requested && this.signature() !== this.heldSignature) this.run();
            this.requested = false;
        };
    }
}
