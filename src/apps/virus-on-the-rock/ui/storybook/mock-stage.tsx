/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { type MockAudioTelemetry, type MockVotrState, shortSourceLabel, shortTargetLabel } from './mock-state';

const RouteColors: Record<string, string> = {
    stemDrums: '#ff7b72',
    stemBass: '#79c0ff',
    stemOther: '#7ee787',
    stemVocals: '#d2a8ff',
    beat: '#ffd166',
    amplitude: '#f0f6fc',
};

/** Simulated 3D virus viewport + live SVG audio visualizers so UI mockups feel alive in Storybook */
export function MockVotrStage({ state, telemetry, liftOverlay = false }: { state: MockVotrState, telemetry: MockAudioTelemetry, liftOverlay?: boolean }) {
    const driveOf = (target: 'symAxis' | 'wiggle' | 'illumination', fallback: number) => {
        const rows = state.routes.filter(r => r.enabled && r.target === target);
        if (rows.length === 0) return fallback;
        return rows.reduce((sum, r) => sum + (telemetry.routeValues.get(r.id) ?? 0), 0);
    };
    const symDrive = driveOf('symAxis', telemetry.events.live ? telemetry.events.kick * 6.5 : telemetry.beatIntensity * 3.2);
    const wiggleDrive = driveOf('wiggle', telemetry.stems.other);
    const glowDrive = driveOf('illumination', telemetry.stems.vocals);

    const burstOffset = state.instanceTumbleEnabled ? Math.min(28, symDrive * 3.8) : 0;
    const wiggleAmp = state.atomWiggleEnabled ? Math.min(5, wiggleDrive * 2.5) : 0;
    const objectScale = state.objectTransformEnabled ? 1 + telemetry.bands.bass * 0.04 : 1;
    const tiltDeg = state.objectTransformEnabled ? Math.sin(telemetry.timeSec * 1.7) * 8 : 0;

    // 12 icosahedral-style protein subunits arranged around center
    const subunits = React.useMemo(() => {
        const items: { angle: number, ring: number, hue: string }[] = [];
        for (let i = 0; i < 10; i++) {
            items.push({ angle: (i / 10) * Math.PI * 2, ring: 74, hue: i % 2 === 0 ? '#5ea8ff' : '#35d0b5' });
        }
        for (let i = 0; i < 6; i++) {
            items.push({ angle: (i / 6) * Math.PI * 2 + 0.3, ring: 38, hue: '#9d7bff' });
        }
        return items;
    }, []);

    const barCount = 44;
    const overlayOpacity = state.audioPlaying ? 1 : state.audioLoaded ? 0.55 : 0.22;

    return <>
        <div className='votr-sb-stage'>
            <svg className='votr-sb-stage-svg' viewBox='0 0 1280 760' preserveAspectRatio='xMidYMid slice'>
                <defs>
                    <radialGradient id='votr-sb-capsid-glow' cx='50%' cy='50%' r='50%'>
                        <stop offset='0%' stopColor='#79b8ff' stopOpacity={0.18 + Math.min(0.45, glowDrive * 0.25)} />
                        <stop offset='55%' stopColor='#1fd1a5' stopOpacity='0.08' />
                        <stop offset='100%' stopColor='#09111a' stopOpacity='0' />
                    </radialGradient>
                    <linearGradient id='votr-sb-bar-grad' x1='0%' y1='100%' x2='0%' y2='0%'>
                        <stop offset='0%' stopColor='#5b40db' />
                        <stop offset='55%' stopColor='#9a61ff' />
                        <stop offset='100%' stopColor='#37e8ff' />
                    </linearGradient>
                </defs>

                {/* Ambient stage glow */}
                <circle cx='660' cy='360' r={240 + burstOffset * 2} fill='url(#votr-sb-capsid-glow)' />

                {/* Radial visualizer around the virus */}
                {state.showRadialVisualizer && <g opacity={overlayOpacity}>
                    <circle
                        cx='660'
                        cy='360'
                        r={165 + telemetry.bands.bass * 16}
                        fill='none'
                        stroke='rgba(73, 242, 255, 0.25)'
                        strokeWidth='2'
                        strokeDasharray='4 10'
                    />
                    {Array.from({ length: 28 }, (_, i) => {
                        const angle = (i / 28) * Math.PI * 2 + telemetry.timeSec * 0.25;
                        const val = telemetry.spectrum[i % telemetry.spectrum.length] ?? 0.3;
                        const r0 = 172 + telemetry.bands.bass * 12;
                        const r1 = r0 + 14 + val * 58;
                        return <line
                            key={i}
                            x1={660 + Math.cos(angle) * r0}
                            y1={360 + Math.sin(angle) * r0}
                            x2={660 + Math.cos(angle) * r1}
                            y2={360 + Math.sin(angle) * r1}
                            stroke={`hsla(${195 + i * 2.5}, 90%, 66%, ${0.35 + val * 0.55})`}
                            strokeWidth={3 + val * 3.5}
                            strokeLinecap='round'
                        />;
                    })}
                </g>}

                {/* Stylized Capsid */}
                <g transform={`translate(660, 360) rotate(${tiltDeg.toFixed(2)}) scale(${objectScale.toFixed(3)})`}>
                    <circle
                        cx='0'
                        cy='0'
                        r={56 + burstOffset * 0.4}
                        fill='rgba(121, 184, 255, 0.08)'
                        stroke='rgba(121, 184, 255, 0.24)'
                        strokeWidth='1.5'
                    />
                    {subunits.map((unit, idx) => {
                        const jx = Math.sin(telemetry.timeSec * 14 + idx * 1.9) * wiggleAmp;
                        const jy = Math.cos(telemetry.timeSec * 13 + idx * 2.3) * wiggleAmp;
                        const r = unit.ring + burstOffset * (idx < 10 ? 1 : 0.6);
                        const x = Math.cos(unit.angle) * r + jx;
                        const y = Math.sin(unit.angle) * r + jy;
                        const size = state.representationMode === 'spacefill' ? 14 : 21;
                        return <g key={idx} transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)})`}>
                            <circle
                                r={size}
                                fill={unit.hue}
                                fillOpacity={state.representationMode === 'spacefill' ? 0.85 : 0.72}
                                stroke='rgba(255,255,255,0.28)'
                                strokeWidth='1.2'
                            />
                            {state.representationMode === 'spacefill' && <>
                                <circle cx='-5' cy='-5' r='5' fill='rgba(255,255,255,0.24)' />
                                <circle cx='6' cy='5' r='4' fill='rgba(12,24,40,0.4)' />
                            </>}
                        </g>;
                    })}

                    {/* Optional Clip Plane / Sphere indicator (D4) */}
                    {state.audioClipEnabled && state.clipObjects.includes('plane') && (
                        <line
                            x1={-150}
                            y1={Math.sin(telemetry.timeSec * 2) * 32 * state.audioClipScale}
                            x2={150}
                            y2={Math.sin(telemetry.timeSec * 2) * 32 * state.audioClipScale}
                            stroke='#ffd166'
                            strokeWidth='2'
                            strokeDasharray='6 5'
                            opacity='0.75'
                        />
                    )}
                    {state.audioClipEnabled && state.clipObjects.includes('sphere') && (
                        <circle
                            cx='0'
                            cy='0'
                            r={64 + telemetry.bands.bass * 36 * state.audioClipScale}
                            fill='none'
                            stroke='#ff8787'
                            strokeWidth='2'
                            strokeDasharray='5 5'
                            opacity='0.75'
                        />
                    )}
                </g>

                {/* Per-route wave lines */}
                {state.showWaveformLine && <g opacity={overlayOpacity}>
                    {state.routes.filter(r => r.enabled).map((route, k, arr) => {
                        const samples = telemetry.routeHistory.get(route.id) ?? [];
                        if (samples.length < 2) return null;
                        const x0 = 160;
                        const x1 = liftOverlay ? 980 : 1080;
                        const dx = (x1 - x0) / (samples.length - 1);
                        const baseY = (liftOverlay ? 520 : 580) + (k - (arr.length - 1) / 2) * 14;
                        const path = samples.map((v, idx) => {
                            const norm = Math.min(1, v / 6);
                            return `${idx === 0 ? 'M' : 'L'} ${(x0 + idx * dx).toFixed(1)} ${(baseY - norm * 52).toFixed(1)}`;
                        }).join(' ');
                        const color = RouteColors[route.source] ?? '#79b8ff';
                        return <g key={route.id}>
                            <path d={path} fill='none' stroke={color} strokeWidth='2.2' opacity='0.88' />
                            <text x={x1 + 8} y={baseY - 4} fill={color} fontSize='11' fontWeight='600'>
                                {shortSourceLabel(route.source)} → {shortTargetLabel(route.target)}
                            </text>
                        </g>;
                    })}
                </g>}

                {/* Bottom Histogram Bars */}
                {state.showHistogramBars && <g opacity={overlayOpacity}>
                    {Array.from({ length: barCount }, (_, i) => {
                        const val = telemetry.spectrum[i % telemetry.spectrum.length] ?? 0.2;
                        const h = 8 + val * 96;
                        const w = 13;
                        const x = 220 + i * 19;
                        const y = (liftOverlay ? 640 : 720) - h;
                        return <rect
                            key={i}
                            x={x}
                            y={y}
                            width={w}
                            height={h}
                            rx='6'
                            fill='url(#votr-sb-bar-grad)'
                            opacity={0.28 + val * 0.68}
                        />;
                    })}
                </g>}
            </svg>
        </div>

        {/* Simulated Mol* top-right viewport icons */}
        <div className='votr-sb-molstar-tools' title='Mol* Viewport Controls (Reset Camera, Screenshot, Settings)'>
            <button className='votr-sb-tool-btn' type='button' title='Reset Camera'>⌖</button>
            <button className='votr-sb-tool-btn' type='button' title='Screenshot'>📷</button>
            <button className='votr-sb-tool-btn' type='button' title='Mol* Settings'>⚙</button>
        </div>
    </>;
}
