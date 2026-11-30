/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { createAudioRoute } from '../../../../mol-plugin-state/manager/audio-routing';
import { AltAStageDockMockup, type StageDockTab } from './alt-a-stage-dock';
import { AltBPatchbayMockup } from './alt-b-patchbay';
import { AltCLooksCompare, LovedLooks } from './alt-c-looks';
import { AltEWildCompare } from './alt-e-wild';
import { AltCMinimalVjMockup } from './alt-c-minimal-vj';
import { AltDStageStripMockup } from './alt-d-stage-strip';
import { CurrentUiMockup } from './current-ui-mockup';
import { type MockRoute, type MockVotrState, useMockVotrController } from './mock-state';
import { UpgradedComponentsShowcase } from './upgraded-cards';

type StoryShellProps = {
    mode: 'current' | 'alt-a' | 'alt-b' | 'alt-c' | 'alt-d' | 'components',
    stageTab?: StageDockTab,
    drawerOpen?: boolean,
    initialOverrides?: Partial<MockVotrState>,
};

function VotrUiStoryShell({ mode, stageTab, drawerOpen, initialOverrides }: StoryShellProps) {
    const controller = useMockVotrController(initialOverrides);
    switch (mode) {
        case 'current':
            return <CurrentUiMockup controller={controller} />;
        case 'alt-a':
            return <AltAStageDockMockup controller={controller} initialTab={stageTab} initialDrawerOpen={drawerOpen} />;
        case 'alt-b':
            return <AltBPatchbayMockup controller={controller} />;
        case 'alt-c':
            return <AltCMinimalVjMockup controller={controller} />;
        case 'alt-d':
            return <AltDStageStripMockup controller={controller} />;
        case 'components':
            return <UpgradedComponentsShowcase controller={controller} />;
    }
}

const meta: Meta<typeof VotrUiStoryShell> = {
    title: 'Virus on the Rock/UI Proposals',
    component: VotrUiStoryShell,
    parameters: {
        layout: 'fullscreen',
    },
};

export default meta;

type Story = StoryObj<typeof VotrUiStoryShell>;

export const CurrentUIBaseline: Story = {
    name: '01 Current UI (Baseline)',
    args: {
        mode: 'current',
    },
};

export const AltAStageAndDock: Story = {
    name: '02 Alt A — Stage & Dock (Recommended)',
    args: {
        mode: 'alt-a',
        stageTab: 'perform',
        drawerOpen: true,
    },
};

export const AltAStageRoutingTab: Story = {
    name: '02b Alt A — Routing Tab (D3, D5, D13)',
    args: {
        mode: 'alt-a',
        stageTab: 'routing',
        drawerOpen: true,
    },
};

export const AltBPatchbayStudio: Story = {
    name: '03 Alt B — Patchbay Studio (Signal Flow)',
    args: {
        mode: 'alt-b',
    },
};

/** The performing state the latest app is built around: HTDemucs, delay at its default, events live. */
const livePerformance = {
    stemModel: 'htdemucs' as const,
    stemDelaySec: 0,
    stemProvider: 'webgpu' as const,
    lookahead: false,
    audioPlaying: true,
    activePreset: 'drums-bass-burst' as const,
};

export const AltCMinimalVjHud: Story = {
    name: '04 Alt C — Minimal VJ HUD',
    args: {
        mode: 'alt-c',
        initialOverrides: livePerformance,
    },
};

export const AltCThreeLooks: Story = {
    name: '04b Alt C — Three looks',
    render: () => <AltCLooksCompare />,
};

export const AltCLovedLooks: Story = {
    name: '04c Alt C — Interfaces people keep',
    render: () => <AltCLooksCompare looks={LovedLooks} title='Alt C. Same places. Three interfaces people stay in.' />,
};

export const AltCPresetFolds: Story = {
    name: '04d Alt C — Preset pulldowns',
    render: () => {
        const controller = useMockVotrController(livePerformance);
        return <AltCMinimalVjMockup controller={controller} library />;
    },
};

export const AltEThreeMachines: Story = {
    name: '05 Alt E — Three machines',
    render: () => <AltEWildCompare />,
};

export const AltDStageStrip: Story = {
    name: '06 Alt D — Stage Strip',
    args: {
        mode: 'alt-d',
        initialOverrides: livePerformance,
    },
};

function buildEightNarrowedRoutes(): MockRoute[] {
    const narrowed: MockRoute[] = Array.from({ length: 8 }, (_, idx) =>
        createAudioRoute({
            enabled: true,
            source: idx % 2 === 0 ? 'stemDrums' : 'stemBass',
            mode: 'onset',
            target: idx % 2 === 0 ? 'symAxis' : 'wiggle',
            gain: 3.5,
            floor: 0.1,
            releaseMs: 220,
            affect: { level: 'chain', entryId: '2TBV', entityId: '1', asymId: String.fromCharCode(65 + idx) },
        })
    );
    return [
        ...narrowed,
        createAudioRoute({
            enabled: true,
            source: 'prom:bass',
            mode: 'level',
            target: 'illumination',
            gain: 24,
            floor: 0.05,
            releaseMs: 400,
        }),
    ];
}

export const UpgradedControlsD3D4D5D13: Story = {
    name: '05 Components — Pending TODO Controls (D3, D4, D5, D13)',
    args: {
        mode: 'components',
        initialOverrides: {
            routes: buildEightNarrowedRoutes(),
            audioClipEnabled: true,
            clipObjects: ['sphere'],
        },
    },
};
