/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { heardListen, heardRoutes } from '../ui/wave-lines';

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

    it('heardListen: the speakers count only once the mix is muted (until the first stem chunk the mix is what is heard, so every route is drawn)', () => {
        const drums = { ...none, drums: true };
        const routes = [{ enabled: true, source: 'stemKick' }, { enabled: true, source: 'beat' }] as const;
        expect(heardRoutes(routes, heardListen(drums, false)).map(r => r.source)).toEqual(['stemKick', 'beat']);
        expect(heardRoutes(routes, heardListen(drums, true)).map(r => r.source)).toEqual(['stemKick']);
        expect(heardListen(drums, true)).toBe(drums);
    });
});
