/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Which wave lines to draw while stems are listened to: only the waves we hear. The routes are not touched, only the drawing.
 */

import type { AudioRoute } from '../../../mol-plugin-state/manager/audio-routing';
import type { StemName } from '../../../mol-plugin-state/manager/audio-stems/stem-models';

const SourceStems: Partial<Record<AudioRoute['source'], StemName>> = {
    stemDrums: 'drums', stemKick: 'drums', stemSnare: 'drums',
    stemBass: 'bass', stemBassNote: 'bass',
    stemOther: 'other',
    stemVocals: 'vocals',
};

/** the stem a route's source belongs to (undefined: a mix source, a band or the beat) */
export function routeSourceStem(source: AudioRoute['source']): StemName | undefined {
    return SourceStems[source];
}

/**
 * whether a route's wave is heard: with no stem listened to, every route is (the mix is heard); with any, only the routes of
 * the stems on (the mix is muted: its bands, the beat and the loudness are not heard)
 */
export function isRouteHeard(source: AudioRoute['source'], listen: Readonly<Record<StemName, boolean>>) {
    if (!listen.drums && !listen.bass && !listen.other && !listen.vocals) return true;
    const stem = routeSourceStem(source);
    return stem !== undefined && listen[stem];
}

/** the routes whose wave is drawn: the enabled ones, and while a stem is listened to only those of the stems on */
export function heardRoutes<R extends Pick<AudioRoute, 'enabled' | 'source'>>(routes: readonly R[] | undefined, listen: Readonly<Record<StemName, boolean>>): R[] {
    return (routes ?? []).filter(r => r.enabled && isRouteHeard(r.source, listen));
}
