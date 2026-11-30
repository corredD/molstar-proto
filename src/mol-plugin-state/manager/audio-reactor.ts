/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioFluxHpss } from './audio-flux-hpss';
import { AudioProminenceParams, AudioProminenceTracker, DefaultAudioProminenceParams } from './audio-prominence';

export type AudioBandDefinition<K extends string = string> = {
    key: K,
    label: string,
    minHz: number,
    maxHz: number,
};

export const DefaultAudioBandDefinitions = [
    { key: 'subBass', label: 'Sub-bass', minHz: 20, maxHz: 60 },
    { key: 'bass', label: 'Bass', minHz: 60, maxHz: 250 },
    { key: 'lowMids', label: 'Low-mids', minHz: 250, maxHz: 500 },
    { key: 'mids', label: 'Mids', minHz: 500, maxHz: 2000 },
    { key: 'highMids', label: 'High-mids', minHz: 2000, maxHz: 8000 },
    { key: 'treble', label: 'Treble', minHz: 8000, maxHz: 20000 },
] as const satisfies readonly AudioBandDefinition[];
export type DefaultAudioBandKey = typeof DefaultAudioBandDefinitions[number]['key'];

export type AudioReactiveScalarSet<K extends string = string> = {
    amplitude: number,
    peakAmplitude: number,
    beatIntensity: number,
    dominantFrequency: number,
    dominantFrequencyNormalized: number,
    mix: number,
    frequencyBands: Record<K, number>,
    /** Leaky peak-hold of the positive flux of each band, i.e. how much it just jumped. */
    bandOnsets: Record<K, number>,
    /**
     * Relative prominence of each band, softmax of level + onset over the non-silent bands.
     * Sums to 1 while anything is playing and to 0 in silence. See `audio-prominence.ts`.
     */
    bandProminence: Record<K, number>,
    /** Max-filtered log-spectral flux (SuperFlux): a note onset or a hit, not a vibrato. See `audio-flux-hpss.ts`. */
    onsetFlux: number,
    /** Level of the percussive part (median across frequency), for music with no stems. */
    percussive: number,
    /** Level of the harmonic part (median across time), for music with no stems. */
    harmonic: number,
};

export type AudioReactiveFrame<K extends string = string> = AudioReactiveScalarSet<K> & {
    raw: AudioReactiveScalarSet<K>,
};

export type AudioReactorParams<K extends string = string> = {
    fftSize: number,
    analysisSampleRate: number,
    bands: readonly AudioBandDefinition<K>[],
    bandNormalizationGain: number,
    amplitudeAttackMs: number,
    amplitudeReleaseMs: number,
    bandAttackMs: number,
    bandReleaseMs: number,
    beatAttackMs: number,
    beatReleaseMs: number,
    dominantFrequencyAttackMs: number,
    dominantFrequencyReleaseMs: number,
    beatThreshold: number,
    beatSensitivity: number,
    beatBaselineMs: number,
} & AudioProminenceParams;

export const DefaultAudioReactorParams: AudioReactorParams<DefaultAudioBandKey> = {
    fftSize: 1024,
    analysisSampleRate: 0,
    bands: DefaultAudioBandDefinitions,
    bandNormalizationGain: 10,
    amplitudeAttackMs: 25,
    amplitudeReleaseMs: 180,
    bandAttackMs: 20,
    bandReleaseMs: 180,
    beatAttackMs: 0,
    beatReleaseMs: 160,
    dominantFrequencyAttackMs: 10,
    dominantFrequencyReleaseMs: 120,
    beatThreshold: 1.35,
    beatSensitivity: 8,
    beatBaselineMs: 320,
    ...DefaultAudioProminenceParams,
};

type AudioReactorState<K extends string> = {
    amplitude: number,
    peakAmplitude: number,
    beatIntensity: number,
    dominantFrequency: number,
    mix: number,
    frequencyBands: Record<K, number>,
    bandOnsets: Record<K, number>,
    bandProminence: Record<K, number>,
    onsetFlux: number,
    percussive: number,
    harmonic: number,
};

function assertPowerOfTwo(value: number) {
    if (value <= 0 || (value & (value - 1)) !== 0) {
        throw new Error(`FFT size must be a power of two, got ${value}.`);
    }
}

function ceilPowerOfTwo(value: number) {
    let out = 1;
    while (out < value) out <<= 1;
    return out;
}

function createZeroBandRecord<K extends string>(bands: readonly AudioBandDefinition<K>[]): Record<K, number> {
    const out = Object.create(null) as Record<K, number>;
    for (const band of bands) out[band.key] = 0;
    return out;
}

function createEmptyScalarSet<K extends string>(bands: readonly AudioBandDefinition<K>[]): AudioReactiveScalarSet<K> {
    return {
        amplitude: 0,
        peakAmplitude: 0,
        beatIntensity: 0,
        dominantFrequency: 0,
        dominantFrequencyNormalized: 0,
        mix: 0,
        frequencyBands: createZeroBandRecord(bands),
        bandOnsets: createZeroBandRecord(bands),
        bandProminence: createZeroBandRecord(bands),
        onsetFlux: 0,
        percussive: 0,
        harmonic: 0,
    };
}

export function createEmptyAudioReactiveFrame<K extends string>(bands: readonly AudioBandDefinition<K>[]): AudioReactiveFrame<K> {
    const scalar = createEmptyScalarSet(bands);
    return {
        ...scalar,
        raw: createEmptyScalarSet(bands),
    };
}

export function getEffectiveAudioReactorSampleRate(params: Pick<AudioReactorParams, 'analysisSampleRate'>, inputSampleRate: number) {
    if (params.analysisSampleRate <= 0) return inputSampleRate;
    return Math.min(params.analysisSampleRate, inputSampleRate);
}

/** the samples one analysis reads (its window), at the input rate */
export function getAudioReactorInputSampleCount(params: Pick<AudioReactorParams, 'fftSize' | 'analysisSampleRate'>, inputSampleRate: number) {
    const effectiveSampleRate = getEffectiveAudioReactorSampleRate(params, inputSampleRate);
    return Math.max(params.fftSize, Math.ceil(params.fftSize * inputSampleRate / effectiveSampleRate));
}

export function getAudioReactorAnalyserFftSize<K extends string>(params: AudioReactorParams<K>, inputSampleRate: number) {
    const required = getAudioReactorInputSampleCount(params, inputSampleRate);
    return Math.min(32768, Math.max(32, ceilPowerOfTwo(required)));
}

function createHannWindow(size: number) {
    const window = new Float32Array(size);
    const denom = Math.max(1, size - 1);
    for (let i = 0; i < size; ++i) {
        window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom));
    }
    return window;
}

function createBitReverse(size: number) {
    const bits = Math.round(Math.log2(size));
    const out = new Uint32Array(size);
    for (let i = 0; i < size; ++i) {
        let x = i;
        let y = 0;
        for (let j = 0; j < bits; ++j) {
            y = (y << 1) | (x & 1);
            x >>= 1;
        }
        out[i] = y;
    }
    return out;
}

function normalize01(value: number) {
    if (value <= 0) return 0;
    if (value >= 1) return 1;
    return value;
}

function applyAttackRelease(previous: number, target: number, dtMs: number, attackMs: number, releaseMs: number) {
    if (dtMs <= 0) return target;
    const timeConstant = target >= previous ? attackMs : releaseMs;
    if (timeConstant <= 0) return target;
    const alpha = 1 - Math.exp(-dtMs / timeConstant);
    return previous + (target - previous) * alpha;
}

function computeRms(samples: Float32Array, offset: number, count: number) {
    let sum = 0;
    for (let i = offset, il = offset + count; i < il; ++i) {
        const v = samples[i];
        sum += v * v;
    }
    return count > 0 ? Math.sqrt(sum / count) : 0;
}

function computePeak(samples: Float32Array, offset: number, count: number) {
    let peak = 0;
    for (let i = offset, il = offset + count; i < il; ++i) {
        const value = Math.abs(samples[i]);
        if (value > peak) peak = value;
    }
    return peak;
}

function getFrequencyBinRange(sampleRate: number, fftSize: number, minHz: number, maxHz: number): [number, number] {
    const nyquist = sampleRate / 2;
    const binCount = fftSize / 2;
    const start = Math.max(0, Math.min(binCount - 1, Math.floor(minHz / nyquist * binCount)));
    const end = Math.max(start + 1, Math.min(binCount, Math.ceil(maxHz / nyquist * binCount)));
    return [start, end];
}

function fftInPlace(real: Float32Array, imag: Float32Array) {
    const size = real.length;
    for (let blockSize = 2; blockSize <= size; blockSize <<= 1) {
        const halfSize = blockSize >> 1;
        const theta = -2 * Math.PI / blockSize;
        const cosTheta = Math.cos(theta);
        const sinTheta = Math.sin(theta);

        for (let offset = 0; offset < size; offset += blockSize) {
            let wr = 1;
            let wi = 0;

            for (let i = 0; i < halfSize; ++i) {
                const evenIndex = offset + i;
                const oddIndex = evenIndex + halfSize;

                const tr = wr * real[oddIndex] - wi * imag[oddIndex];
                const ti = wr * imag[oddIndex] + wi * real[oddIndex];

                real[oddIndex] = real[evenIndex] - tr;
                imag[oddIndex] = imag[evenIndex] - ti;
                real[evenIndex] += tr;
                imag[evenIndex] += ti;

                const nextWr = wr * cosTheta - wi * sinTheta;
                wi = wr * sinTheta + wi * cosTheta;
                wr = nextWr;
            }
        }
    }
}

function sameBands(a: readonly AudioBandDefinition<string>[], b: readonly AudioBandDefinition<string>[]) {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i].key !== b[i].key || a[i].minHz !== b[i].minHz || a[i].maxHz !== b[i].maxHz) return false;
    }
    return true;
}

export class AudioReactor<K extends string = DefaultAudioBandKey> {
    private params: AudioReactorParams<K>;
    private window: Float32Array;
    private bitReverse: Uint32Array;
    private real: Float32Array;
    private imag: Float32Array;
    private magnitudes: Float32Array;
    private previousMagnitudes: Float32Array;
    private analysisSamples: Float32Array;
    private beatFluxBaseline = 0;
    private bandKeys: K[];
    private prominence: AudioProminenceTracker<K>;
    private fluxHpss!: AudioFluxHpss;
    private state: AudioReactorState<K>;

    constructor(params?: Partial<AudioReactorParams<K>>) {
        this.params = { ...(DefaultAudioReactorParams as AudioReactorParams<K>), ...params };
        this.bandKeys = this.params.bands.map(b => b.key);
        this.prominence = new AudioProminenceTracker(this.bandKeys, this.params);
        this.window = new Float32Array(0);
        this.bitReverse = new Uint32Array(0);
        this.real = new Float32Array(0);
        this.imag = new Float32Array(0);
        this.magnitudes = new Float32Array(0);
        this.previousMagnitudes = new Float32Array(0);
        this.analysisSamples = new Float32Array(0);
        this.state = {
            amplitude: 0,
            peakAmplitude: 0,
            beatIntensity: 0,
            dominantFrequency: 0,
            mix: 0,
            frequencyBands: createZeroBandRecord(this.params.bands),
            bandOnsets: createZeroBandRecord(this.params.bands),
            bandProminence: createZeroBandRecord(this.params.bands),
            onsetFlux: 0,
            percussive: 0,
            harmonic: 0,
        };
        this.rebuildCaches();
    }

    getParams() {
        return this.params;
    }

    /**
     * Only a change of the FFT layout (size, analysis rate, bands) rebuilds the buffers and resets the analysis; the
     * other params (thresholds, attack/release, prominence) apply to the running state. The manager re-sends the params
     * on every axis-cycle step, slider move and preset, and a reset there zeroed every band envelope (a visible dip).
     */
    setParams(params: Partial<AudioReactorParams<K>>) {
        const prev = this.params;
        const next = { ...prev, ...params };
        let changed = false;
        for (const key in next) {
            if ((next as any)[key] !== (prev as any)[key]) { changed = true; break; }
        }
        if (!changed) return;
        this.params = next;
        if (next.fftSize === prev.fftSize && next.analysisSampleRate === prev.analysisSampleRate && sameBands(next.bands, prev.bands)) {
            this.prominence.setParams(next);
            return;
        }
        this.bandKeys = next.bands.map(b => b.key);
        this.prominence = new AudioProminenceTracker(this.bandKeys, next);
        this.rebuildCaches();
        this.reset();
    }

    reset() {
        this.previousMagnitudes.fill(0);
        this.beatFluxBaseline = 0;
        this.prominence.reset();
        this.fluxHpss.reset();
        this.state = {
            amplitude: 0,
            peakAmplitude: 0,
            beatIntensity: 0,
            dominantFrequency: 0,
            mix: 0,
            frequencyBands: createZeroBandRecord(this.params.bands),
            bandOnsets: createZeroBandRecord(this.params.bands),
            bandProminence: createZeroBandRecord(this.params.bands),
            onsetFlux: 0,
            percussive: 0,
            harmonic: 0,
        };
    }

    analyze(samples: Float32Array, inputSampleRate: number, dtMs: number): AudioReactiveFrame<K> {
        const { fftSize, bands } = this.params;
        const effectiveSampleRate = getEffectiveAudioReactorSampleRate(this.params, inputSampleRate);
        const inputSampleCount = getAudioReactorInputSampleCount(this.params, inputSampleRate);

        if (samples.length < inputSampleCount) {
            throw new Error(`Expected at least ${inputSampleCount} audio samples, got ${samples.length}.`);
        }

        // an analyser hands over its newest samples last: read the window that ends at the newest one
        const offset = samples.length - inputSampleCount;
        const rawAmplitude = normalize01(computeRms(samples, offset, inputSampleCount));
        const rawPeakAmplitude = normalize01(computePeak(samples, offset, inputSampleCount));

        if (inputSampleCount === fftSize && effectiveSampleRate === inputSampleRate) {
            for (let i = 0; i < fftSize; ++i) {
                this.analysisSamples[i] = samples[offset + i];
            }
        } else {
            const ratio = inputSampleRate / effectiveSampleRate;
            const maxIndex = offset + inputSampleCount - 1;
            for (let i = 0; i < fftSize; ++i) {
                const sourceIndex = Math.min(offset + i * ratio, maxIndex);
                const sourceFloor = Math.floor(sourceIndex);
                const sourceCeil = Math.min(maxIndex, sourceFloor + 1);
                const t = sourceIndex - sourceFloor;
                this.analysisSamples[i] = samples[sourceFloor] * (1 - t) + samples[sourceCeil] * t;
            }
        }

        for (let i = 0; i < fftSize; ++i) {
            const sample = this.analysisSamples[i] * this.window[i];
            const index = this.bitReverse[i];
            this.real[index] = sample;
            this.imag[index] = 0;
        }

        fftInPlace(this.real, this.imag);

        const magnitudeCount = fftSize >> 1;
        const magnitudeScale = 4 / fftSize;
        let dominantIndex = 0;
        let dominantMagnitude = 0;
        let flux = 0;
        for (let i = 0; i < magnitudeCount; ++i) {
            const re = this.real[i];
            const im = this.imag[i];
            const magnitude = normalize01(Math.sqrt(re * re + im * im) * magnitudeScale);
            this.magnitudes[i] = magnitude;
            if (magnitude > dominantMagnitude) {
                dominantMagnitude = magnitude;
                dominantIndex = i;
            }
            const delta = magnitude - this.previousMagnitudes[i];
            if (delta > 0) flux += delta;
            this.previousMagnitudes[i] = magnitude;
        }
        flux /= magnitudeCount;

        const rawBands = createZeroBandRecord(bands);
        let bandSum = 0;
        for (const band of bands) {
            const [start, end] = getFrequencyBinRange(effectiveSampleRate, fftSize, band.minHz, band.maxHz);
            let sumSq = 0;
            let count = 0;
            for (let i = start; i < end; ++i) {
                const value = this.magnitudes[i];
                sumSq += value * value;
                count += 1;
            }
            const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
            const normalizedBand = normalize01(1 - Math.exp(-rms * this.params.bandNormalizationGain));
            rawBands[band.key] = normalizedBand;
            bandSum += normalizedBand;
        }
        const rawMix = bands.length > 0 ? bandSum / bands.length : 0;

        this.beatFluxBaseline = applyAttackRelease(
            this.beatFluxBaseline,
            flux,
            dtMs,
            this.params.beatBaselineMs,
            this.params.beatBaselineMs
        );
        const rawBeat = normalize01((flux - this.beatFluxBaseline * this.params.beatThreshold) * this.params.beatSensitivity);
        const rawDominantFrequency = dominantIndex * effectiveSampleRate / fftSize;

        // Onset and prominence are derived from the raw band levels: the attack/release smoothing
        // below is what a transient has to survive, so measuring the flux after it would blunt
        // exactly the spikes prominence is meant to catch.
        const { onset: rawBandOnsets, prominence: rawBandProminence } = this.prominence.update(rawBands, dtMs);

        const { onsetFlux: rawOnsetFlux, percussive: rawPercussive, harmonic: rawHarmonic } = this.fluxHpss.update(this.magnitudes, dtMs);

        this.state.amplitude = applyAttackRelease(this.state.amplitude, rawAmplitude, dtMs, this.params.amplitudeAttackMs, this.params.amplitudeReleaseMs);
        this.state.peakAmplitude = applyAttackRelease(this.state.peakAmplitude, rawPeakAmplitude, dtMs, this.params.amplitudeAttackMs, this.params.amplitudeReleaseMs);
        this.state.beatIntensity = applyAttackRelease(this.state.beatIntensity, rawBeat, dtMs, this.params.beatAttackMs, this.params.beatReleaseMs);
        this.state.dominantFrequency = applyAttackRelease(this.state.dominantFrequency, rawDominantFrequency, dtMs, this.params.dominantFrequencyAttackMs, this.params.dominantFrequencyReleaseMs);
        this.state.mix = applyAttackRelease(this.state.mix, rawMix, dtMs, this.params.bandAttackMs, this.params.bandReleaseMs);
        // the flux is a transient like the beat; the percussive part follows it, the harmonic part is a level like a band
        this.state.onsetFlux = applyAttackRelease(this.state.onsetFlux, rawOnsetFlux, dtMs, this.params.beatAttackMs, this.params.beatReleaseMs);
        this.state.percussive = applyAttackRelease(this.state.percussive, rawPercussive, dtMs, this.params.beatAttackMs, this.params.beatReleaseMs);
        this.state.harmonic = applyAttackRelease(this.state.harmonic, rawHarmonic, dtMs, this.params.bandAttackMs, this.params.bandReleaseMs);
        for (const band of bands) {
            this.state.frequencyBands[band.key] = applyAttackRelease(
                this.state.frequencyBands[band.key],
                rawBands[band.key],
                dtMs,
                this.params.bandAttackMs,
                this.params.bandReleaseMs
            );
            // the onset already has its own peak-hold decay, so only the beat envelope is applied
            this.state.bandOnsets[band.key] = applyAttackRelease(
                this.state.bandOnsets[band.key],
                rawBandOnsets[band.key],
                dtMs,
                this.params.beatAttackMs,
                this.params.beatReleaseMs
            );
            this.state.bandProminence[band.key] = applyAttackRelease(
                this.state.bandProminence[band.key],
                rawBandProminence[band.key],
                dtMs,
                this.params.bandAttackMs,
                this.params.bandReleaseMs
            );
        }

        return {
            amplitude: this.state.amplitude,
            peakAmplitude: this.state.peakAmplitude,
            beatIntensity: this.state.beatIntensity,
            dominantFrequency: this.state.dominantFrequency,
            dominantFrequencyNormalized: effectiveSampleRate > 0 ? normalize01(this.state.dominantFrequency / (effectiveSampleRate / 2)) : 0,
            mix: this.state.mix,
            frequencyBands: { ...this.state.frequencyBands },
            bandOnsets: { ...this.state.bandOnsets },
            bandProminence: { ...this.state.bandProminence },
            onsetFlux: this.state.onsetFlux,
            percussive: this.state.percussive,
            harmonic: this.state.harmonic,
            raw: {
                amplitude: rawAmplitude,
                peakAmplitude: rawPeakAmplitude,
                beatIntensity: rawBeat,
                dominantFrequency: rawDominantFrequency,
                dominantFrequencyNormalized: effectiveSampleRate > 0 ? normalize01(rawDominantFrequency / (effectiveSampleRate / 2)) : 0,
                mix: rawMix,
                frequencyBands: rawBands,
                bandOnsets: { ...rawBandOnsets },
                bandProminence: { ...rawBandProminence },
                onsetFlux: rawOnsetFlux,
                percussive: rawPercussive,
                harmonic: rawHarmonic,
            }
        };
    }

    private rebuildCaches() {
        assertPowerOfTwo(this.params.fftSize);
        this.window = createHannWindow(this.params.fftSize);
        this.bitReverse = createBitReverse(this.params.fftSize);
        this.real = new Float32Array(this.params.fftSize);
        this.imag = new Float32Array(this.params.fftSize);
        this.magnitudes = new Float32Array(this.params.fftSize >> 1);
        this.previousMagnitudes = new Float32Array(this.params.fftSize >> 1);
        this.analysisSamples = new Float32Array(this.params.fftSize);
        this.fluxHpss = new AudioFluxHpss(this.params.fftSize >> 1);
    }
}
