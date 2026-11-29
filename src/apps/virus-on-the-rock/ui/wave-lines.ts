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

const NoneListened: Readonly<Record<StemName, boolean>> = { drums: false, bass: false, other: false, vocals: false };

/**
 * the speakers as far as what is heard goes: those on once the stem player has muted the mix (the status's mixMuted), none before
 * (from the click until the first stem chunk the mix is heard, whichever speakers are on)
 */
export function heardListen(listen: Readonly<Record<StemName, boolean>>, mixMuted: boolean) {
    return mixMuted ? listen : NoneListened;
}
