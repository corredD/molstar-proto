/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { clearScene, type ClearScenePorts } from '../clear-scene';

function makePorts(refs: string[], log: string[]): ClearScenePorts {
    return {
        stopRandomPerSong: async () => { log.push('random-off'); },
        cancelSync: () => { log.push('cancel-sync'); },
        structureRefs: () => { log.push('refs'); return refs; },
        removeStructures: async removed => { log.push(`remove:${removed.join(',')}`); },
        pruneData: async () => { log.push('prune'); },
        deleteLeftovers: async () => { log.push('leftovers'); },
        restoreMode: () => { log.push('restore-mode'); },
    };
}

describe('clearScene', () => {
    it('turns Random off first, removes every structure in one call, restores the mode last', async () => {
        const log: string[] = [];
        await clearScene(makePorts(['a', 'b'], log));
        expect(log).toEqual(['random-off', 'cancel-sync', 'refs', 'remove:a,b', 'leftovers', 'restore-mode']);
    });

    it('prunes the leftover downloads when no structure is left', async () => {
        const log: string[] = [];
        await clearScene(makePorts([], log));
        expect(log).toEqual(['random-off', 'cancel-sync', 'refs', 'prune', 'leftovers', 'restore-mode']);
    });

    it('waits for Random to stop before it reads the structures', async () => {
        const log: string[] = [];
        const ports = makePorts(['a'], log);
        ports.stopRandomPerSong = () => new Promise<void>(resolve => setTimeout(() => { log.push('random-off'); resolve(); }, 5));
        await clearScene(ports);
        expect(log[0]).toBe('random-off');
        expect(log.indexOf('refs')).toBeGreaterThan(0);
    });
});
