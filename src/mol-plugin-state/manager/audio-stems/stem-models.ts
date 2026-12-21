/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Music source-separation models run with onnxruntime-web, each reduced to what the visuals need: the energy of each
 * stem per STFT hop, and the drums and bass as mono audio for the stem events. Inputs and layouts follow each model's
 * card.
 */

import type * as Ort from 'onnxruntime-web';
import type { StemModelBytes } from './stem-model-cache';
import { fftOf, inverseRealFftInPlace, OverlapAddInverse, padSignal, periodicHann, Spectrogram, stft, StemFftSize, StemHop } from './dsp';

export const StemNames = ['drums', 'bass', 'other', 'vocals'] as const;
export type StemName = typeof StemNames[number];
export type StemEnergies = Record<StemName, Float32Array>;

export const StemModelIds = ['spleeter', 'htdemucs', 'scnet'] as const;
export type StemModelId = typeof StemModelIds[number];

export type StemModelInfo = {
    id: StemModelId,
    label: string,
    /** samples (44.1 kHz) of context each run reads */
    windowSamples: number,
    /** new samples between runs: the frames of the window's last `chunkSamples` are kept */
    chunkSamples: number,
    /** how late the listener hears the audio by default: a chunk, the run and some margin, seconds */
    delaySeconds: number,
    /**
     * how far this model's stem timeline runs ahead of the band analysis, seconds: frames stamped at their window's
     * centre, the bands read the end of theirs. Lookahead samples the stems this much less ahead
     */
    timelineLeadSeconds: number,
    /** the weights' files, relative to the model's base URL */
    files: string[],
    /** the bytes of `files` together (measured at the pinned commit): the total a download's progress is a share of */
    downloadBytes: number,
    /** where the weights are served from when they are not next to the app (CORS-enabled), pinned to a commit */
    remoteBaseUrl: string,
    description: string,
};

export const StemModels: Record<StemModelId, StemModelInfo> = {
    spleeter: {
        id: 'spleeter',
        label: 'Spleeter 4-stem',
        windowSamples: 508 * StemHop, // one 512-frame split: ceil((508 + 4) hops of padded signal)
        chunkSamples: 2 * 44100,
        delaySeconds: 6,
        timelineLeadSeconds: 0.030, // not measured: the framing stub's value (lane lookahead-sync)
        files: ['drums.fp16.onnx', 'bass.fp16.onnx', 'other.fp16.onnx', 'vocals.fp16.onnx'],
        downloadBytes: 78856560,
        remoteBaseUrl: 'https://huggingface.co/Best-Practice/spleeter-4stems-onnx/resolve/486643021f18a4d057d282fff1d11b89a30e9887/',
        description: 'Deezer Spleeter 4 stems (fp16 ONNX, 4 x 19.7 MB): fastest; magnitudes only, up to 11 kHz.',
    },
    htdemucs: {
        id: 'htdemucs',
        label: 'HTDemucs',
        windowSamples: 343980,
        chunkSamples: 5 * 44100,
        delaySeconds: 10,
        timelineLeadSeconds: 0.030,
        files: [...Array.from({ length: 21 }, (_, i) => `htdemucs_p${`${i}`.padStart(2, '0')}.onnx`), 'htdemucs_split_manifest.json'],
        downloadBytes: 125886563, // the 21 pieces 125,881,245 and the manifest 5,318
        remoteBaseUrl: 'https://huggingface.co/monteslu/htdemucs-web-onnx/resolve/a4a57cc0cf707e5b9a3e6ad3c2c4b21fcbe608c1/',
        description: 'Meta HTDemucs v4 (21 fp16 pieces, 126 MB): the best separation, paced between pieces.',
    },
    scnet: {
        id: 'scnet',
        label: 'SCNet',
        windowSamples: 485100,
        chunkSamples: 6 * 44100,
        delaySeconds: 11,
        timelineLeadSeconds: 0.030, // not measured: the framing stub's value (lane lookahead-sync)
        files: ['scnet.int8.onnx'],
        downloadBytes: 12900277,
        remoteBaseUrl: 'https://huggingface.co/audiojs/scnet/resolve/e71bcdb42bce1d62b7fae25ba90fcbcf90f73f46/',
        description: 'SCNet (int8 ONNX, 12.9 MB): the smallest download, the heaviest to run.',
    },
};

/** a URL under a model's pinned remote base: the only ones whose files are kept in the cache */
export function isPinnedStemModelUrl(url: string) {
    return Object.values(StemModels).some(m => url.startsWith(m.remoteBaseUrl));
}

export type StemRunResult = {
    energies: StemEnergies,
    /** window-local sample position of each frame's centre */
    centers: Float64Array,
    /**
     * the drums and bass as audio (all four stems when asked), mono, window-local (the window's length), for the stem
     * events and for listening. The runner's own
     * buffers, overwritten by its next run: the worker reads them before it starts one
     */
    audio?: Partial<Record<StemName, Float32Array>>,
};

export type StemRunner = {
    /**
     * `audioFrom`: the window-local sample from which the stem audio is needed (the stem events' context); 0 by default.
     * `allStems`: the audio of other and vocals too, not only drums and bass (listening to the stems).
     * `hurry`: the stream is behind (more audio waits than a chunk): no pauses for the renderer between the GPU submissions
     */
    run(left: Float32Array, right: Float32Array, audioFrom?: number, allStems?: boolean, hurry?: boolean): Promise<StemRunResult>,
    dispose(): Promise<void>,
};

export type StemRunnerContext = {
    ort: typeof Ort,
    baseUrl: string,
    /** a weight file's bytes (the worker's: through the Cache Storage) */
    loadBytes: (url: string, fresh?: boolean) => Promise<StemModelBytes>,
    executionProvider: 'webgpu' | 'wasm',
    /** awaited between the GPU submissions of one run, so the renderer sharing the GPU keeps its frames */
    yieldToRenderer: () => Promise<void>,
};

function emptyEnergies(frames: number): StemEnergies {
    return { drums: new Float32Array(frames), bass: new Float32Array(frames), other: new Float32Array(frames), vocals: new Float32Array(frames) };
}

/**
 * `make` from the file's bytes. Bytes from the cache that fail are fetched again once (a bad entry is no dead end);
 * a failure of fresh or uncached bytes is the runtime's, and is thrown as it is
 */
async function fromFile<T>(ctx: StemRunnerContext, url: string, make: (bytes: Uint8Array) => Promise<T>): Promise<T> {
    const { bytes, cached } = await ctx.loadBytes(url);
    try {
        return await make(bytes);
    } catch (e) {
        if (!cached) throw e;
        let again: StemModelBytes;
        try { again = await ctx.loadBytes(url, true); } catch (_) { throw e; }
        return make(again.bytes);
    }
}

const createSession = (ctx: StemRunnerContext, url: string, options: Ort.InferenceSession.SessionOptions) =>
    fromFile(ctx, url, bytes => ctx.ort.InferenceSession.create(bytes, options));

function sessionOptions(ctx: StemRunnerContext, extra: object = {}): Ort.InferenceSession.SessionOptions {
    if (ctx.executionProvider === 'webgpu') {
        return { executionProviders: [{ name: 'webgpu', ...extra } as Ort.InferenceSession.ExecutionProviderConfig], graphOptimizationLevel: 'all' };
    }
    return { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
}

const hann = periodicHann(StemFftSize);

/** Spleeter's model: 512 frames of 1024 bins (up to 11 kHz) per run */
export const SpleeterLayout = { T: 512, B: 1024 } as const;

/**
 * Spleeter's input, one channel: tf.signal.stft (Hann, unscaled) after one frame of leading zeros, pad_end; the first
 * B bins of each of the window's 512 frames. Frame f covers window-local samples [f * hop - nfft, f * hop)
 */
export function spleeterSpec(ch: Float32Array): Spectrogram {
    const n = ch.length + StemFftSize;
    const frames = Math.min(SpleeterLayout.T, Math.ceil(n / StemHop));
    const padRight = (frames - 1) * StemHop + StemFftSize - n;
    return stft(padSignal(ch, StemFftSize, Math.max(0, padRight), 'zero'), StemFftSize, StemHop, hann, 1, SpleeterLayout.B);
}

/**
 * Spleeter's stem `stem` as mono audio into `out`: its soft mask (its estimate squared over the four's, as its energy)
 * on each channel's complex STFT of the mix, so the mix's phase; the two channels averaged; the bins from B up zero
 * (Spleeter's mask extension); overlap-added as tf.signal.inverse_stft with its Hann window_fn (window-sum normalized).
 * Only the frames that reach window-local sample `from` and later: the samples before it are not filled
 */
export function spleeterStemAudio(spec: readonly [Spectrogram, Spectrogram], estimates: readonly Float32Array[], stem: number, from: number, inv: OverlapAddInverse, out: Float32Array) {
    const { T, B } = SpleeterLayout;
    const frames = spec[0].frames;
    const { re, im } = inv;
    const scale = 1 / StemFftSize;
    for (let f = Math.max(0, Math.floor(from / StemHop) + 1); f < frames; f++) {
        for (let b = 0; b < B; b++) {
            let yr = 0, yi = 0;
            for (let c = 0; c < 2; c++) {
                const i = (c * T + f) * B + b;
                let total = 1e-10;
                for (let s = 0; s < 4; s++) total += estimates[s][i] ** 2;
                const m = estimates[stem][i] ** 2 / total;
                yr += m * spec[c].re[f * B + b];
                yi += m * spec[c].im[f * B + b];
            }
            re[b] = yr / 2;
            im[b] = yi / 2;
        }
        for (let b = B; b <= StemFftSize / 2; b++) re[b] = im[b] = 0;
        inv.addFrame(f * StemHop - StemFftSize, hann, scale);
    }
    inv.finish(out);
}

/** Spleeter: magnitudes [2, splits, 512, 1024] in, each stem's magnitude estimate out; a soft ratio mask over the four */
async function createSpleeter(ctx: StemRunnerContext): Promise<StemRunner> {
    const { ort } = ctx;
    const sessions: Ort.InferenceSession[] = [];
    for (const stem of StemNames) {
        sessions.push(await createSession(ctx, `${ctx.baseUrl}${stem}.fp16.onnx`, sessionOptions(ctx)));
    }
    const { T, B } = SpleeterLayout;
    let inv: OverlapAddInverse | undefined;
    let audio: Record<StemName, Float32Array> | undefined;
    return {
        async run(left, right, audioFrom = 0, allStems = false) {
            // 512 frames for the window
            const spec = [spleeterSpec(left), spleeterSpec(right)] as const;
            const frames = spec[0].frames;
            const x = new Float32Array(2 * T * B);
            const power = new Float32Array(2 * frames * B);
            spec.forEach(({ re, im }, c) => {
                for (let f = 0; f < frames; f++) {
                    for (let b = 0; b < B; b++) {
                        const p = re[f * B + b] ** 2 + im[f * B + b] ** 2;
                        power[(c * frames + f) * B + b] = p;
                        x[(c * T + f) * B + b] = Math.sqrt(p);
                    }
                }
            });
            const estimates: Float32Array[] = [];
            for (const session of sessions) {
                const input = new ort.Tensor('float32', x, [2, 1, T, B]);
                const out = await session.run({ [session.inputNames[0]]: input });
                estimates.push(out[session.outputNames[0]].data as Float32Array);
                await ctx.yieldToRenderer();
            }
            const energies = emptyEnergies(frames);
            const perStem = StemNames.map(s => energies[s]);
            for (let c = 0; c < 2; c++) {
                for (let f = 0; f < frames; f++) {
                    for (let b = 0; b < B; b++) {
                        const i = (c * T + f) * B + b;
                        let total = 1e-10;
                        for (let s = 0; s < 4; s++) total += estimates[s][i] ** 2;
                        const p = power[(c * frames + f) * B + b] / total;
                        for (let s = 0; s < 4; s++) perStem[s][f] += p * estimates[s][i] ** 2;
                    }
                }
            }
            if (!inv || inv.length !== left.length) {
                inv = new OverlapAddInverse(StemFftSize, left.length);
                audio = { drums: new Float32Array(left.length), bass: new Float32Array(left.length), other: new Float32Array(left.length), vocals: new Float32Array(left.length) };
            }
            const wanted = allStems ? StemNames : StemNames.slice(0, 2);
            const result: Partial<Record<StemName, Float32Array>> = {};
            for (const name of wanted) {
                spleeterStemAudio(spec, estimates, StemNames.indexOf(name), audioFrom, inv, audio![name]);
                result[name] = audio![name];
            }
            // frame f covers padded samples [f * hop, f * hop + nfft), the padding one nfft of zeros
            const centers = Float64Array.from({ length: frames }, (_, f) => f * StemHop + StemFftSize / 2 - StemFftSize);
            return { energies, centers, audio: result };
        },
        async dispose() {
            for (const s of sessions) await s.release();
        },
    };
}

const DemucsCpuNodes = ['/ReduceMean', '/Sub', '/Pow', '/ReduceMean_1', '/Clip', '/Sqrt', '/Add', '/Div',
    '/ReduceMean_2', '/Sub_1', '/Pow_1', '/ReduceMean_3', '/Clip_1', '/Sqrt_1', '/Add_1', '/Div_1'];

type DemucsManifest = { pieces: { file: string, inputs: string[], outputs: string[] }[], outputs?: { freq?: string, time?: string } };

const DemucsBins = 2048;

/**
 * demucs' _spec of one channel: reflect pad, torch.stft centred and normalized, the last bin dropped, frames 2 .. 2 + le;
 * its real and imaginary parts written into planes `rePlane` and `imPlane` of `out` ([plane][bin][frame], le frames)
 */
export function demucsSpec(ch: Float32Array, length: number, out: Float32Array, rePlane: number, imPlane: number) {
    const le = Math.ceil(length / StemHop);
    const p1 = (StemHop / 2) * 3;
    const a = padSignal(ch.subarray(0, length), p1, p1 + le * StemHop - length, 'reflect');
    const { re, im } = stft(padSignal(a, StemFftSize / 2, StemFftSize / 2, 'reflect'), StemFftSize, StemHop, hann, 1 / Math.sqrt(StemFftSize), DemucsBins);
    for (let t = 0; t < le; t++) {
        for (let b = 0; b < DemucsBins; b++) {
            out[(rePlane * DemucsBins + b) * le + t] = re[(t + 2) * DemucsBins + b];
            out[(imPlane * DemucsBins + b) * le + t] = im[(t + 2) * DemucsBins + b];
        }
    }
}

const hannSquared = Float64Array.from(hann, w => w * w);
/**
 * torch.istft's window sum over _ispec's le frames and its 2 zero frames each side, by le. As demucs: the frequency
 * branch fades over the segment's first and last 1536 samples and the model's time branch carries them (counting only
 * the frames that exist read the newest frames higher against the reference, drums +0.7 dB against +0.3; stem study
 * 2026-11-27)
 */
const demucsWindowSums = new Map<number, Float64Array>();

function demucsWindowSum(le: number) {
    let wsum = demucsWindowSums.get(le);
    if (wsum) return wsum;
    wsum = new Float64Array((le + 3) * StemHop + StemFftSize);
    for (let k = 0; k < le + 4; k++) {
        for (let n = 0; n < StemFftSize; n++) wsum[k * StemHop + n] += hannSquared[n];
    }
    demucsWindowSums.set(le, wsum);
    return wsum;
}

/**
 * demucs' _ispec of one channel of one stem: planes `rePlane` / `imPlane` of `x`, a zero bin on top and 2 zero frames
 * each side, torch.istft centred and normalized (Hann), cropped by pad = 1536; added into `out` (length samples).
 * `buf`, `re`, `im`: scratch of the window sum's length and the FFT size.
 */
function demucsISpecInto(x: Float32Array, rePlane: number, imPlane: number, le: number, length: number, out: Float32Array, buf: Float64Array, re: Float64Array, im: Float64Array) {
    const N = StemFftSize, fft = fftOf(N), wsum = demucsWindowSum(le);
    // torch.istft's normalized frames times sqrt(N), the inverse FFT's 1 / N
    const scale = Math.sqrt(N) / N;
    buf.fill(0);
    for (let t = 0; t < le; t++) {
        for (let b = 0; b < DemucsBins; b++) {
            re[b] = x[(rePlane * DemucsBins + b) * le + t];
            im[b] = x[(imPlane * DemucsBins + b) * le + t];
        }
        re[DemucsBins] = 0;
        im[DemucsBins] = 0;
        inverseRealFftInPlace(fft, re, im, N);
        const start = (t + 2) * StemHop;
        for (let n = 0; n < N; n++) buf[start + n] += re[n] * scale * hann[n];
    }
    const offset = N / 2 + (StemHop / 2) * 3;
    for (let n = 0; n < length; n++) {
        const w = wsum[n + offset];
        if (w > 1e-11) out[n] += buf[n + offset] / w;
    }
}

/**
 * Each stem's energy per frame (centres t · hop + hop / 2) from HTDemucs' frequency branch `x` [4, 4, 2048, le] (per
 * stem: L re, L im, R re, R im) and time branch `xt` [4, 2, length]: the energy of the stem's audio (the frequency
 * branch inverted as demucs does, plus the time branch) in a Hann-4096 window, in hop units (a steady power P reads
 * hop · P per channel). Not the sum of the two branches' energies: they partly cancel, and the frequency branch is no
 * signal's spectrum, so its spectral energy overstates its audio (quiet passages read 15-17 dB loud; core-changes.md,
 * audio-stems, stem study 2026-11-27). Each stem in `mono` gets its audio, (left + right) / 2, for the stem events.
 */
export function demucsStemEnergies(x: Float32Array, xt: Float32Array, length: number, mono?: Partial<Record<StemName, Float32Array>>): StemEnergies {
    const le = Math.ceil(length / StemHop);
    const energies = emptyEnergies(le);
    const audio = [new Float32Array(length), new Float32Array(length)];
    const buf = new Float64Array(demucsWindowSum(le).length);
    const re = new Float64Array(StemFftSize), im = new Float64Array(StemFftSize);
    for (let s = 0; s < 4; s++) {
        for (let c = 0; c < 2; c++) {
            audio[c].set(xt.subarray((s * 2 + c) * length, (s * 2 + c + 1) * length));
            demucsISpecInto(x, s * 4 + c * 2, s * 4 + c * 2 + 1, le, length, audio[c], buf, re, im);
        }
        const e = energies[StemNames[s]];
        const [l, r] = audio;
        const m = mono?.[StemNames[s]];
        if (m) for (let i = 0; i < length; i++) m[i] = (l[i] + r[i]) / 2;
        for (let t = 0; t < le; t++) {
            const from = t * StemHop + StemHop / 2 - StemFftSize / 2;
            // a window that runs past the segment reads the power of its part inside: the newest frames are kept
            let sum = 0, weight = 0;
            for (let j = Math.max(0, -from), j1 = Math.min(StemFftSize, length - from); j < j1; j++) {
                const i = from + j;
                sum += hannSquared[j] * (l[i] * l[i] + r[i] * r[i]);
                weight += hannSquared[j];
            }
            e[t] = weight > 0 ? sum * StemHop / weight : 0;
        }
    }
    return energies;
}

/**
 * The runner yields to the renderer (awaits the GPU, then a frame's sleep) once every this many pieces, not after the last
 * (getData waits for the GPU anyway). After every piece the GPU idled while the CPU encoded the next one and the CPU while the
 * GPU ran it. Headed Chrome, WebGPU, 21 pieces, a machine at load ~40 (the figures compare settings, not machines): yield every
 * piece 8.4-9.8 s a run, every 3 pieces 6.0-7.1 s, every 21 5.6 s; the page's frames 51 ms median in all three and with the
 * model off, so the frames could not tell the settings apart (a scene not bound by the GPU there; not shown for a GPU-bound one).
 * 3 and not 21: a hedge for the renderer's gaps; its worst run was 7.08 s against the ~7.45 s a run may take before the window loses
 * audio (21 leaves 1.8 s): a machine 1.2 times slower would lose audio again at 3
 */
export const DemucsYieldEveryPieces = 3;

/**
 * HTDemucs in 21 chained pieces: waveform and complex spectrogram in, a frequency branch [1, 4, 4, 2048, 336] and a
 * time branch [1, 4, 2, 343980] out (both denormalized in the graph). A stem's energy is that of its audio, both branches
 * summed (demucsStemEnergies).
 */
async function createHTDemucs(ctx: StemRunnerContext): Promise<StemRunner> {
    const { ort } = ctx;
    const manifest = await fromFile(ctx, `${ctx.baseUrl}htdemucs_split_manifest.json`, async bytes => JSON.parse(new TextDecoder().decode(bytes)) as DemucsManifest);
    const gpu = ctx.executionProvider === 'webgpu';
    const sessions: Ort.InferenceSession[] = [];
    for (let i = 0; i < manifest.pieces.length; i++) {
        // the input normalization is fp16-fragile on WebGPU (NaN): pinned to the CPU
        const options = sessionOptions(ctx, gpu && i === 0 ? { forceCpuNodeNames: DemucsCpuNodes } : {});
        if (gpu) options.preferredOutputLocation = 'gpu-buffer';
        sessions.push(await createSession(ctx, `${ctx.baseUrl}${manifest.pieces[i].file}`, options));
    }
    const freqName = manifest.outputs?.freq ?? 'x';
    const timeName = manifest.outputs?.time ?? 'xt';
    const L = 343980;
    const le = Math.ceil(L / StemHop); // 336 frames
    const audio: Record<StemName, Float32Array> = { drums: new Float32Array(L), bass: new Float32Array(L), other: new Float32Array(L), vocals: new Float32Array(L) };
    return {
        async run(left, right, _audioFrom = 0, allStems = false, hurry = false) {
            const mix = new Float32Array(2 * L);
            mix.set(left.subarray(0, L), 0);
            mix.set(right.subarray(0, L), L);
            const mag = new Float32Array(4 * DemucsBins * le);
            demucsSpec(mix.subarray(0, L), L, mag, 0, 1);
            demucsSpec(mix.subarray(L), L, mag, 2, 3);
            const values = new Map<string, Ort.Tensor>([
                ['mix', new ort.Tensor('float32', mix, [1, 2, L])],
                ['mag', new ort.Tensor('float32', mag, [1, 4, 2048, le])],
            ]);
            const produced: Ort.Tensor[] = [];
            try {
                for (let i = 0; i < sessions.length; i++) {
                    const feeds: Record<string, Ort.Tensor> = {};
                    for (const name of manifest.pieces[i].inputs) feeds[name] = values.get(name)!;
                    const out = await sessions[i].run(feeds);
                    for (const [k, v] of Object.entries(out)) {
                        values.set(k, v);
                        produced.push(v);
                    }
                    if (!hurry && i + 1 < sessions.length && (i + 1) % DemucsYieldEveryPieces === 0) await ctx.yieldToRenderer();
                }
                const x = await values.get(freqName)!.getData() as Float32Array;
                const xt = await values.get(timeName)!.getData() as Float32Array;
                const wanted: Partial<Record<StemName, Float32Array>> = allStems ? audio : { drums: audio.drums, bass: audio.bass };
                const energies = demucsStemEnergies(x, xt, L, wanted);
                const centers = Float64Array.from({ length: le }, (_, t) => t * StemHop + StemHop / 2);
                return { energies, centers, audio: wanted };
            } finally {
                for (const t of produced) t.dispose();
            }
        },
        async dispose() {
            for (const s of sessions) await s.release();
        },
    };
}

/** SCNet's model: an 11 s segment, 476 frames of 2049 bins (474 of them the segment's, zeros after) */
export const ScnetLayout = { L: 485100, F: 476, B: 2049, frames: Math.floor(485100 / StemHop) + 1 } as const;

/**
 * SCNet's input [1, 4, 2049, 476] (L re, L im, R re, R im): torch.stft centred (reflect), no window, normalized
 * (1 / sqrt(nfft)). Frame t is centred on window-local sample t * hop
 */
export function scnetSpec(left: Float32Array, right: Float32Array) {
    const { L, F, B, frames } = ScnetLayout;
    const spec = new Float32Array(4 * B * F);
    [left, right].forEach((ch, c) => {
        const { re, im } = stft(padSignal(ch.subarray(0, L), StemFftSize / 2, StemFftSize / 2, 'reflect'), StemFftSize, StemHop, undefined, 1 / Math.sqrt(StemFftSize), B);
        for (let t = 0; t < frames; t++) {
            for (let b = 0; b < B; b++) {
                spec[((c * 2) * B + b) * F + t] = re[t * B + b];
                spec[((c * 2 + 1) * B + b) * F + t] = im[t * B + b];
            }
        }
    });
    return spec;
}

/**
 * SCNet's stem `stem` as mono audio into `out`: its complex output [stem][L re, L im, R re, R im][bin][frame], the two
 * channels averaged, inverted as torch.istft does the forward's (no window: a rectangular one, the count of frames over
 * each sample; normalized: times sqrt(nfft)). Only the frames that reach window-local sample `from` and later
 */
export function scnetStemAudio(y: Float32Array, stem: number, from: number, inv: OverlapAddInverse, out: Float32Array) {
    const { F, B, frames } = ScnetLayout;
    const { re, im } = inv;
    const scale = Math.sqrt(StemFftSize) / StemFftSize;
    const base = (cc: number) => (stem * 4 + cc) * B * F;
    const lr = base(0), li = base(1), rr = base(2), ri = base(3);
    for (let t = Math.max(0, Math.floor((from - StemFftSize / 2) / StemHop) + 1); t < frames; t++) {
        for (let b = 0; b < B; b++) {
            const o = b * F + t;
            re[b] = (y[lr + o] + y[rr + o]) / 2;
            im[b] = (y[li + o] + y[ri + o]) / 2;
        }
        inv.addFrame(t * StemHop - StemFftSize / 2, undefined, scale);
    }
    inv.finish(out);
}

/** SCNet: complex spectrogram [1, 4, 2049, 476] of an 11 s segment in (no window), each stem's [L, R] x [re, im] out */
async function createSCNet(ctx: StemRunnerContext): Promise<StemRunner> {
    const { ort } = ctx;
    const session = await createSession(ctx, `${ctx.baseUrl}scnet.int8.onnx`, sessionOptions(ctx));
    const { L, F, B, frames } = ScnetLayout;
    const inv = new OverlapAddInverse(StemFftSize, L);
    const audio: Record<StemName, Float32Array> = { drums: new Float32Array(L), bass: new Float32Array(L), other: new Float32Array(L), vocals: new Float32Array(L) };
    return {
        async run(left, right, audioFrom = 0, allStems = false) {
            const spec = scnetSpec(left, right);
            const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', spec, [1, 4, B, F]) });
            const y = out[session.outputNames[0]].data as Float32Array;
            const energies = emptyEnergies(frames);
            for (let s = 0; s < 4; s++) {
                const e = energies[StemNames[s]];
                for (let cc = 0; cc < 4; cc++) {
                    for (let b = 0; b < B; b++) {
                        const base = ((s * 4 + cc) * B + b) * F;
                        for (let t = 0; t < frames; t++) e[t] += y[base + t] ** 2;
                    }
                }
            }
            const wanted: Partial<Record<StemName, Float32Array>> = {};
            for (const name of allStems ? StemNames : StemNames.slice(0, 2)) {
                scnetStemAudio(y, StemNames.indexOf(name), audioFrom, inv, audio[name]);
                wanted[name] = audio[name];
            }
            const centers = Float64Array.from({ length: frames }, (_, t) => t * StemHop);
            return { energies, centers, audio: wanted };
        },
        async dispose() {
            await session.release();
        },
    };
}

export function createStemRunner(id: StemModelId, ctx: StemRunnerContext): Promise<StemRunner> {
    switch (id) {
        case 'spleeter': return createSpleeter(ctx);
        case 'htdemucs': return createHTDemucs(ctx);
        case 'scnet': return createSCNet(ctx);
    }
}

/**
 * `createStemRunner`, on WebGPU run once on silence before it is handed over (with the renderer's pauses, as any run): the first run of a model on WebGPU compiles its shaders
 * and takes up to twice as long as the next ones (15 s against 8 s, HTDemucs), and a slow first run is audio the stream
 * has to carry. A failed warm-up is not a failed load: the first real run reports it if the model is broken
 */
export async function createWarmStemRunner(id: StemModelId, ctx: StemRunnerContext): Promise<StemRunner> {
    const runner = await createStemRunner(id, ctx);
    // wasm has no shaders to compile: the warm-up would only delay "ready" by a whole run
    if (ctx.executionProvider !== 'webgpu') return runner;
    const n = StemModels[id].windowSamples;
    try {
        await runner.run(new Float32Array(n), new Float32Array(n));
    } catch (e) { /* the real run reports it */ }
    return runner;
}
