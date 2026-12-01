/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { commitInChunks, StructureSyncGate } from '../theme-commit';

describe('structure sync gate: a theme swap does not trigger the structure sync', () => {
    function setup() {
        const s = { signature: 'A', runs: 0 };
        const gate = new StructureSyncGate(() => s.signature, () => { s.runs++; });
        return { s, gate };
    }

    it('runs the sync at once outside a hold', () => {
        const { s, gate } = setup();
        gate.request(); gate.request();
        expect(s.runs).toBe(2);
    });

    it('the hierarchy events a theme commit fires (same structures) run no sync, during or after the hold', () => {
        const { s, gate } = setup();
        const release = gate.hold();
        for (let i = 0; i < 14; i++) gate.request();
        release();
        expect(s.runs).toBe(0);
    });

    it('a real hierarchy change during the hold syncs once, after it', () => {
        const { s, gate } = setup();
        const release = gate.hold();
        gate.request(); s.signature = 'B'; gate.request(); gate.request();
        expect(s.runs).toBe(0);
        release();
        expect(s.runs).toBe(1);
    });

    it('holds nest: the sync waits for the last release', () => {
        const { s, gate } = setup();
        const r1 = gate.hold(), r2 = gate.hold();
        s.signature = 'B'; gate.request();
        r1(); expect(s.runs).toBe(0);
        r2(); expect(s.runs).toBe(1);
    });

    it('a release called twice counts once', () => {
        const { s, gate } = setup();
        const r = gate.hold(); r(); r();
        s.signature = 'B'; gate.request();
        expect(s.runs).toBe(1);
    });
});

describe('commitInChunks', () => {
    function setup(opts: { busyFrames?: number, failAt?: number } = {}) {
        const s = { log: [] as string[], busy: opts.busyFrames ?? 0, frames: 0 };
        const ports = {
            commit: async (chunk: readonly number[]) => { if (opts.failAt === chunk[0]) throw new Error('x'); s.log.push(chunk.join(',')); },
            nextFrame: async () => { s.frames++; s.log.push('|'); if (s.busy > 0) s.busy--; },
            busy: () => s.busy > 0,
        };
        return { s, ports };
    }
    const jobs = [0, 1, 2, 3, 4, 5, 6];

    it('commits every job once, in order, in chunks, a frame between', async () => {
        const { s, ports } = setup();
        expect(await commitInChunks(jobs, 3, ports)).toBe(true);
        expect(s.log).toEqual(['0,1,2', '|', '3,4,5', '|', '6']);
    });

    it('one commit and no frame for a list that fits a chunk, none for an empty list', async () => {
        const a = setup(); await commitInChunks(jobs, 16, a.ports);
        expect(a.s.log).toEqual(['0,1,2,3,4,5,6']);
        const b = setup(); await commitInChunks([], 16, b.ports);
        expect(b.s.log).toEqual([]);
    });

    it('waits while another commit or a load runs, then goes on: no chunk is dropped, the themes do not end up mixed', async () => {
        const { s, ports } = setup({ busyFrames: 3 });
        await commitInChunks(jobs, 4, ports);
        expect(s.log.filter(x => x !== '|').join(';')).toBe('0,1,2,3;4,5,6');
        expect(s.frames).toBe(3);
    });

    it('gives up, committing nothing more, when the busy wait hits its cap: never a commit over another', async () => {
        const { s, ports } = setup({ busyFrames: 100000 });
        const done = await commitInChunks(jobs, 3, ports);
        expect(done).toBe(false);
        expect(s.log.filter(x => x !== '|')).toEqual(['0,1,2']);
    });

    it('rejects when a chunk fails (the caller logs it and reports the change as refused)', async () => {
        const { ports } = setup({ failAt: 3 });
        await expect(commitInChunks(jobs, 3, ports)).rejects.toThrow('x');
    });
});
