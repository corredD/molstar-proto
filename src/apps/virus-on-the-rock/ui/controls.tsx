/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import type { VirusOnTheRockApp } from '../app';
import { VirusOnTheRockState } from '../state';
import { PerformHud } from './perform-hud';
import { useStateSlice } from './state-slice';
import { AudioVisualizerOverlay } from './visualizer-overlay';

export const selectControls = (s: VirusOnTheRockState) => ({
    showWaveformLine: s.showWaveformLine,
    showHistogramBars: s.showHistogramBars,
    showRadialVisualizer: s.showRadialVisualizer,
});

/** the HUD is the only layout */
export function VirusOnTheRockControls({ app }: { app: VirusOnTheRockApp }) {
    const state = useStateSlice(app, selectControls);

    return <div className='vor-overlay vor-overlay-perform'>
        <AudioVisualizerOverlay
            app={app}
            showWaveformLine={state.showWaveformLine}
            showHistogramBars={state.showHistogramBars}
            showRadialVisualizer={state.showRadialVisualizer}
        />

        <PerformHud app={app} />
    </div>;
}
