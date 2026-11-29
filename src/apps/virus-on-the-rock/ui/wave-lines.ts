/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Which wave lines to draw while stems are listened to: only the waves we hear (the router rests the others: audio-routing's isRouteHeard).
 */

import { isRouteHeard, type AudioRoute } from '../../../mol-plugin-state/manager/audio-routing';
import type { StemName } from '../../../mol-plugin-state/manager/audio-stems/stem-models';

/** the routes whose wave is drawn: the enabled ones, and while a stem is listened to only those of the stems on */
export function heardRoutes<R extends Pick<AudioRoute, 'enabled' | 'source'>>(routes: readonly R[] | undefined, listen: Readonly<Record<StemName, boolean>>): R[] {
    return (routes ?? []).filter(r => r.enabled && isRouteHeard(r.source, listen));
}

/** whether any stem is listened to: the mix is muted (or about to be), what the mix's frame says (its loudness, the beat, the bass) is not heard */
export function listensToStems(listen: Readonly<Record<StemName, boolean>>) {
    return listen.drums || listen.bass || listen.other || listen.vocals;
}
