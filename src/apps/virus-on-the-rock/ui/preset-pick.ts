/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The Presets modal's pick in flight: one at a time, and Esc, Close or the backdrop wait for it, so a late finish never
 * closes a reopened modal and two applies never interleave.
 */

export function pickGuard() {
    let busy = false;
    return {
        /** runs one pick, then closes; a pick or a close request while it runs is ignored */
        async pick(run: () => Promise<unknown>, close: () => void) {
            if (busy) return;
            busy = true;
            try { await run(); } finally { busy = false; close(); }
        },
        request(close: () => void) { if (!busy) close(); },
    };
}
