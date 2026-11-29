/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { heardRoutes, listensToStems } from '../ui/wave-lines';

const none = { drums: false, bass: false, other: false, vocals: false };

describe('wave lines: only the waves we hear', () => {
    it('heardRoutes: the enabled routes only, and with a stem on only the stems\' (what the overlay draws)', () => {
        const routes = [
            { enabled: true, source: 'stemKick' }, { enabled: true, source: 'beat' }, { enabled: false, source: 'stemDrums' }, { enabled: true, source: 'stemBass' },
        ] as const;
        expect(heardRoutes(routes, none).map(r => r.source)).toEqual(['stemKick', 'beat', 'stemBass']);
        expect(heardRoutes(routes, { ...none, drums: true }).map(r => r.source)).toEqual(['stemKick']);
        expect(heardRoutes(routes, { ...none, drums: true, bass: true }).map(r => r.source)).toEqual(['stemKick', 'stemBass']);
        expect(heardRoutes(undefined, none)).toEqual([]);
    });

    it('listensToStems: any speaker on', () => {
        expect(listensToStems(none)).toBe(false);
        expect(listensToStems({ ...none, vocals: true })).toBe(true);
    });
});
