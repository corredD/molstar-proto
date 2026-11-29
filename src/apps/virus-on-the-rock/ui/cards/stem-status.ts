/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import type { StemSeparatorStatus } from '../../../../mol-plugin-state/manager/audio-stems/stem-separator';

/** The short form on the performance HUD. The sentence is `describeStemStatus`. */
export function shortStemStatus(s: StemSeparatorStatus): string {
    if (s.state === 'off') return 'Bands';
    if (s.state === 'loading') return 'Loading';
    if (s.state === 'warming') return 'Warming';
    if (s.state === 'error') return 'Failed';
    if (s.lostMs && s.lostMs >= 50) return 'Behind';
    if (s.headroom !== undefined) return `${s.headroom.toFixed(1)} s ahead`;
    return 'Separating';
}

export function describeStemStatus(s: StemSeparatorStatus, separated: boolean) {
    switch (s.state) {
        case 'off': return 'Off: the stems come from the frequency bands.';
        case 'loading': return s.message ?? 'Loading the model...';
        case 'warming': return `${s.message ?? 'Ready'}: separating the first chunk...`;
        case 'error': return `Failed: ${s.message ?? 'unknown error'}. The stems come from the bands.`;
        case 'running': {
            const load = s.loadFactor !== undefined ? `, ${(s.loadFactor * 100).toFixed(0)}% of real time` : '';
            const ahead = s.headroom !== undefined ? `, ${s.headroom.toFixed(1)} s ahead` : '';
            const lost = s.lostMs && s.lostMs >= 50 ? ` (behind: ${(s.lostMs / 1000).toFixed(1)} s lost per run)`
                : s.lateMs && s.lateMs >= 50 ? ` (the last run came ${(s.lateMs / 1000).toFixed(1)} s after its audio was heard)` : '';
            return `${separated ? 'Separating' : 'Behind (bands meanwhile)'} on ${s.executionProvider ?? '?'}${load}${ahead}${lost}.`;
        }
    }
}
