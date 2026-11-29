/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioRouteSources } from '../../../mol-plugin-state/manager/audio-routing';
import { isRouteHeard, routeSourceStem } from '../ui/wave-lines';

const none = { drums: false, bass: false, other: false, vocals: false };

describe('wave lines: only the waves we hear', () => {
    it('maps each stem route source to its stem, and the mix bands to none', () => {
        expect(routeSourceStem('stemDrums')).toBe('drums');
        expect(routeSourceStem('stemKick')).toBe('drums');
        expect(routeSourceStem('stemSnare')).toBe('drums');
        expect(routeSourceStem('stemBass')).toBe('bass');
        expect(routeSourceStem('stemBassNote')).toBe('bass');
        expect(routeSourceStem('stemOther')).toBe('other');
        expect(routeSourceStem('stemVocals')).toBe('vocals');
        for (const s of ['beat', 'amplitude', 'songLoudness', 'subBass', 'bass', 'lowMids', 'mids', 'highMids', 'treble', 'midsTreble'] as const) expect(routeSourceStem(s)).toBeUndefined();
    });

    it('every source of the router is classed: a new stem source is not forgotten', () => {
        for (const [source] of AudioRouteSources) {
            if (source.startsWith('stem')) expect(routeSourceStem(source)).toBeDefined();
        }
    });

    it('all speakers off: every route is drawn, the mix bands too', () => {
        for (const [source] of AudioRouteSources) expect(isRouteHeard(source, none)).toBe(true);
    });

    it('a stem on: its routes are drawn, the other stems\' and the mix bands\' are not', () => {
        const drums = { ...none, drums: true };
        expect(isRouteHeard('stemKick', drums)).toBe(true);
        expect(isRouteHeard('stemSnare', drums)).toBe(true);
        expect(isRouteHeard('stemDrums', drums)).toBe(true);
        expect(isRouteHeard('stemBass', drums)).toBe(false);
        expect(isRouteHeard('stemVocals', drums)).toBe(false);
        expect(isRouteHeard('beat', drums)).toBe(false);
        expect(isRouteHeard('subBass', drums)).toBe(false);
        const two = { ...drums, bass: true };
        expect(isRouteHeard('stemBassNote', two)).toBe(true);
        expect(isRouteHeard('stemOther', two)).toBe(false);
    });
});
