/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { StemModels } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import type { StemSeparatorStatus } from '../../../../mol-plugin-state/manager/audio-stems/stem-separator';

/**
 * The model download's progress as the badge and the sentence say it (Ludo, 2026-12-20: a first visit says what it
 * is doing): nothing before the first file lands (the worker's message, the model alone, says it)
 */
function downloadText(s: StemSeparatorStatus): { long: string, short: string } | undefined {
    const d = s.download;
    if (s.state !== 'loading' || !d || d.files === 0 || !s.model) return undefined;
    const label = StemModels[s.model].label;
    // every file in: the model is being made (and warmed up on WebGPU) from them
    if (d.files >= d.filesTotal) return { long: `${label} ${d.cached ? 'from this browser\'s cache' : 'downloaded'}: starting the model...`, short: 'Starting' };
    if (d.cached) return { long: `${label} from this browser's cache.`, short: 'From cache' };
    const mb = (bytes: number) => Math.round(bytes / 1e6);
    const share = Math.min(100, Math.floor(d.bytes / d.bytesTotal * 100));
    return { long: `Downloading ${label} — ${mb(d.bytes)} of ${mb(d.bytesTotal)} MB (first visit only).`, short: `${label} ${share}%` };
}

/** The short form on the performance HUD. The sentence is `describeStemStatus`. */
export function shortStemStatus(s: StemSeparatorStatus): string {
    if (s.state === 'off') return 'Bands';
    if (s.state === 'loading') return downloadText(s)?.short ?? 'Loading';
    if (s.state === 'warming') return 'Warming';
    if (s.state === 'error') return 'Failed';
    if (s.lostMs && s.lostMs >= 50) return 'Behind';
    if (s.headroom !== undefined) return `${s.headroom.toFixed(1)} s ahead`;
    return 'Separating';
}

export function describeStemStatus(s: StemSeparatorStatus, separated: boolean) {
    switch (s.state) {
        case 'off': return 'Off: the stems come from the frequency bands.';
        case 'loading': return downloadText(s)?.long ?? s.message ?? 'Loading the model...';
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
