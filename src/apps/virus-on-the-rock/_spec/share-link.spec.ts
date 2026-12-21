/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { ParamDefinition as PD } from '../../../mol-util/param-definition';
import { AudioReactiveAnimationManagerParams } from '../../../mol-plugin-state/manager/audio-reactive-animation';
import { type AudioRouteDraft } from '../../../mol-plugin-state/manager/audio-routing';
import { DefaultAudioUrl, DefaultPdbId, DefaultPresetName, DefaultRoutingDrafts } from '../catalog';
import {
    applyShareFragment, applyShareSettings, buildShareDocument, createShareLink, decodeShareFragment, encodeShareDocument, encodeSharePayload, fromBase64Url,
    MaxShareRoutes, MaxSharePayloadLength, openShareLink, readShareFragment, resolveShareDocument, ShareAnalysisKeys, ShareAnalysisSkipped,
    shareBaseline, shareStructureAfterPdb, toBase64Url, type ShareApplyPorts, type ShareResolved, type ShareState
} from '../share-link';

const Loc = { origin: 'https://example.org', pathname: '/build/virus-on-the-rock/', search: '' };

/** the state the app has right after a fresh boot with this preset applied ('replace') */
function baselineState(preset = DefaultPresetName): ShareState {
    const b = shareBaseline(preset);
    return {
        preset,
        analysis: { ...PD.getDefaultValues(AudioReactiveAnimationManagerParams), ...b.analysis, stemModel: 'htdemucs', lookahead: true },
        animation: { ...b.animation, tumbleTranslationMode: 'axis', tumbleAxisSource: 'assembly', tumbleAxis: 'z' },
        loop: { ...b.loop },
        routes: b.routes.map(r => ({ ...r, affect: { ...r.affect } })),
        source: {},
    };
}

async function roundTrip(state: ShareState) {
    const { doc } = buildShareDocument(state);
    const fragment = await encodeShareDocument(doc);
    const decoded = await decodeShareFragment(fragment);
    if (!decoded || !decoded.ok) throw new Error(`not decoded: ${JSON.stringify(decoded)}`);
    return { fragment, doc, decoded, resolved: resolveShareDocument(decoded.doc) };
}

/** what the state means once applied: the shared fields only (no device sync, no Axis card) */
function expected(state: ShareState): Omit<ShareResolved, 'structure' | 'audio'> {
    const b = shareBaseline(state.preset);
    const analysis = Object.fromEntries(ShareAnalysisKeys.map(k => [k, state.analysis[k]])) as ShareResolved['analysis'];
    const { tumbleTranslationMode, tumbleAxisSource, tumbleAxis, ...animation } = state.animation;
    return { preset: state.preset, analysis, animation: { ...b.animation, ...animation }, loop: state.loop, routes: state.routes as AudioRouteDraft[] };
}

describe('share link: round trip', () => {
    it('the default preset with its own routes is a short link holding only the preset', async () => {
        const state = baselineState();
        const { fragment, doc, resolved } = await roundTrip(state);
        expect(doc).toEqual({ v: 1, preset: DefaultPresetName });
        expect(resolved).toMatchObject(expected(state));
        expect(fragment.startsWith('#p=')).toBe(true);
        expect(fragment.length).toBeLessThanOrEqual(64);
    });

    it('a changed preset: routes, a motion amplitude, the loop, the analysis, a PDB and a stream', async () => {
        const state = baselineState('parts-tower');
        state.routes = state.routes.map((r, i) => i < 2 ? { ...r, gain: r.gain + 1.5, releaseMs: 400 } : r);
        state.animation = { ...state.animation, tumbleAmplitude: 3.3 };
        state.analysis = { ...state.analysis, beatSensitivity: 2.5, wiggleEffectScale: 4 };
        state.loop = { ...state.loop, periodS: 12 };
        state.source = { structure: { pdb: '1stm' }, audio: { url: 'https://example.org/song.mp3', label: 'A song' } };
        const { doc, resolved } = await roundTrip(state);
        expect(resolved).toMatchObject(expected(state));
        expect(resolved.structure).toEqual({ pdb: '1stm' });
        expect(resolved.audio).toEqual({ url: 'https://example.org/song.mp3', label: 'A song' });
        expect(doc.animation).toEqual({ tumbleAmplitude: 3.3 });
        expect(doc.analysis).toEqual({ beatSensitivity: 2.5, wiggleEffectScale: 4 });
        expect(doc.loop).toEqual({ periodS: 12 });
    });

    it("Ludo's pump2 routing on the default preset, on a mesoscale example", async () => {
        const state = baselineState();
        state.routes = DefaultRoutingDrafts.map(r => ({ ...r, affect: { ...r.affect } }));
        state.source = { structure: { meso: 'petworld-sarscov2' } };
        const { doc, resolved } = await roundTrip(state);
        expect(doc.routes).toBeDefined();
        expect(resolved.routes).toEqual(DefaultRoutingDrafts);
        expect(resolved.structure).toEqual({ meso: 'petworld-sarscov2' });
    });

    it('measures the links (default preset, pump2) for the lane report', async () => {
        const plain = await createShareLink(Loc, baselineState());
        const pump2 = baselineState();
        pump2.routes = DefaultRoutingDrafts.map(r => ({ ...r }));
        const routed = await createShareLink(Loc, pump2);
        const fragment = (url: string) => url.slice(url.indexOf('#'));
        console.log(`share link lengths: default preset fragment ${fragment(plain.url).length} (url ${plain.url.length}), pump2 fragment ${fragment(routed.url).length} (url ${routed.url.length})`);
        expect(fragment(plain.url).length).toBeLessThan(fragment(routed.url).length);
        expect(fragment(routed.url).length).toBeLessThanOrEqual(400);
    });

    it('the default structure and the default stream are left out: the receiver loads them anyway', () => {
        const state = baselineState();
        state.source = { structure: { meso: 'machineryoflife' }, audio: { url: DefaultAudioUrl, label: 'Le Son Parisien' } };
        const { doc, notes } = buildShareDocument(state);
        expect(doc.structure).toBeUndefined();
        expect(doc.audio).toBeUndefined();
        expect(notes).toEqual([]);
    });
});

describe('share link: the payload', () => {
    it('is base64url: no + / or =', async () => {
        const bytes = new Uint8Array(256);
        for (let i = 0; i < bytes.length; i++) bytes[i] = i;
        const text = toBase64Url(bytes);
        expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(Array.from(fromBase64Url(text))).toEqual(Array.from(bytes));
        for (const preset of ['parts-tower', 'lpump', 'heartbeat'] as const) {
            const fragment = await encodeShareDocument(buildShareDocument(baselineState(preset)).doc);
            expect(readShareFragment(fragment)).toMatch(/^[A-Za-z0-9_-]+$/);
        }
    });

    it('a truncated link is reported, wherever it was cut, never read as a document', async () => {
        const state = baselineState('lpump');
        state.routes = DefaultRoutingDrafts.map(r => ({ ...r, gain: r.gain + 0.25 }));
        const fragment = await encodeShareDocument(buildShareDocument(state).doc);
        const payload = readShareFragment(fragment)!;
        for (let cut = 0; cut < payload.length; cut++) {
            const decoded = await decodeShareFragment(`#p=${payload.slice(0, cut)}`);
            expect(decoded?.ok).toBe(false);
            if (decoded && !decoded.ok) expect(decoded.error).toMatch(/damaged or incomplete/);
        }
    });

    it('a payload that is not deflated JSON is reported', async () => {
        const decoded = await decodeShareFragment('#p=' + toBase64Url(new TextEncoder().encode('hello there')));
        expect(decoded?.ok).toBe(false);
    });

    it('a hash without p= is not ours: no document, no error', async () => {
        expect(await decodeShareFragment('')).toBeUndefined();
        expect(await decodeShareFragment('#section-2')).toBeUndefined();
        expect(await decodeShareFragment('#x=p=abc')).toBeUndefined();
    });

    it('the fragment is read with startsWith/slice: a + survives (URLSearchParams would make it a space)', () => {
        expect(readShareFragment('#p=ab+cd')).toBe('ab+cd');
        expect(readShareFragment('p=ab+cd')).toBe('ab+cd');
        expect(readShareFragment('#q=ab')).toBeUndefined();
    });

    it('a link too long, or inflating past the cap, is refused with a message', async () => {
        const long = await decodeShareFragment('#p=' + 'A'.repeat(MaxSharePayloadLength + 1));
        expect(long?.ok).toBe(false);
        // 200 kB of spaces deflate to a few hundred bytes
        const bomb = await encodeSharePayload(' '.repeat(200_000));
        expect(bomb.length).toBeLessThan(MaxSharePayloadLength);
        const decoded = await decodeShareFragment(bomb);
        expect(decoded?.ok).toBe(false);
        if (decoded && !decoded.ok) expect(decoded.error).toMatch(/too large/);
    });
});

describe('share link: the reader', () => {
    it('drops unknown fields, keeps the known ones', async () => {
        const fragment = await encodeSharePayload({
            v: 1, preset: 'lpump', future: { anything: true },
            analysis: { beatSensitivity: 2, futureKnob: 3, stemModel: 'other' },
            animation: { tumbleAmplitude: 2, futureMotion: 1, tumbleAxis: 'x' },
            loop: { kind: 'vortex', twist: 3 },
            routes: [{ source: 'beat', mode: 'onset', target: 'wiggle', gain: 2, sparkle: true }],
            structure: { pdb: '2tbv', chain: 'A' },
        });
        const decoded = await decodeShareFragment(fragment);
        expect(decoded?.ok).toBe(true);
        if (!decoded?.ok) return;
        expect(decoded.doc).toEqual({
            v: 1, preset: 'lpump',
            analysis: { beatSensitivity: 2 },
            animation: { tumbleAmplitude: 2 },
            loop: { kind: 'vortex' },
            routes: [{ enabled: true, source: 'beat', mode: 'onset', curve: 'linear', target: 'wiggle', gain: 2, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } }],
            structure: { pdb: '2tbv' },
        });
    });

    it('refuses an unknown version with a version message, and a document without one', async () => {
        const newer = await decodeShareFragment(await encodeSharePayload({ v: 2, preset: 'lpump' }));
        expect(newer?.ok).toBe(false);
        if (newer && !newer.ok) expect(newer.error).toMatch(/newer version \(v2\)/);
        const none = await decodeShareFragment(await encodeSharePayload({ preset: 'lpump' }));
        expect(none?.ok).toBe(false);
    });

    it('an unknown preset name falls back to the default preset, with a note', async () => {
        const decoded = await decodeShareFragment(await encodeSharePayload({ v: 1, preset: 'from-the-future' }));
        expect(decoded?.ok).toBe(true);
        if (!decoded?.ok) return;
        expect(decoded.doc.preset).toBe(DefaultPresetName);
        expect(decoded.notes.join(' ')).toMatch(/from-the-future/);
    });

    it('routes go through the route-file reader: bad ones dropped with a note, values clamped, [] kept as no routes', async () => {
        const decoded = await decodeShareFragment(await encodeSharePayload({
            v: 1, preset: 'lpump',
            routes: [{ source: 'nope', mode: 'level', target: 'wiggle' }, { source: 'beat', mode: 'level', target: 'wiggle', gain: 99 }],
        }));
        expect(decoded?.ok).toBe(true);
        if (!decoded?.ok) return;
        expect(decoded.doc.routes?.map(r => r.gain)).toEqual([40]);
        expect(decoded.notes.join(' ')).toMatch(/1 route/);
        const none = await decodeShareFragment(await encodeSharePayload({ v: 1, preset: 'lpump', routes: [] }));
        expect(none?.ok && resolveShareDocument(none.doc).routes).toEqual([]);
    });

    it('a structure or audio it cannot use is left out with a note', async () => {
        const decoded = await decodeShareFragment(await encodeSharePayload({
            v: 1, preset: 'lpump', structure: { meso: 'not-an-example' }, audio: { url: 'javascript:alert(1)' },
        }));
        expect(decoded?.ok).toBe(true);
        if (!decoded?.ok) return;
        expect(decoded.doc.structure).toBeUndefined();
        expect(decoded.doc.audio).toBeUndefined();
        expect(decoded.notes.length).toBe(2);
    });
});

describe('share link: the document', () => {
    it('holds only the fields that differ from the preset', () => {
        const state = baselineState('heartbeat');
        state.animation = { ...state.animation, wiggleAmplitude: state.animation.wiggleAmplitude + 0.5 };
        state.analysis = { ...state.analysis, temperature: state.analysis.temperature + 1, stemModel: 'off', stemDelaySeconds: 3, assemblyAxisOrder: 'lowest' };
        const { doc } = buildShareDocument(state);
        expect(Object.keys(doc).sort()).toEqual(['analysis', 'animation', 'preset', 'v']);
        expect(doc.animation).toEqual({ wiggleAmplitude: state.animation.wiggleAmplitude });
        expect(doc.analysis).toEqual({ temperature: state.analysis.temperature });
    });

    it('routes equal to the preset are left out; one changed route puts them all in, compact', () => {
        const state = baselineState('lpump');
        expect(buildShareDocument(state).doc.routes).toBeUndefined();
        state.routes = state.routes.map((r, i) => i === 0 ? { ...r, enabled: false } : r);
        const routes = buildShareDocument(state).doc.routes!;
        expect(routes.length).toBe(state.routes.length);
        // the reader's defaults are not written
        expect(routes[1]).not.toHaveProperty('curve');
        expect(routes[1]).not.toHaveProperty('affect');
    });

    it("a route's session ref (affect.modelRef) does not travel; its entry does", () => {
        const state = baselineState('lpump');
        state.routes = [{ ...state.routes[0], target: 'symAxis', affect: { level: 'model', modelRef: 'xyz', entryId: 'mesoscale:membrane' } }];
        const routes = buildShareDocument(state).doc.routes!;
        expect(routes[0].affect).toEqual({ level: 'model', entryId: 'mesoscale:membrane' });
    });

    it('a local structure file and a local audio file are left out, with a note each', () => {
        const state = baselineState();
        state.source = { structure: 'local', audio: 'local' };
        const { doc, notes } = buildShareDocument(state);
        expect(doc.structure).toBeUndefined();
        expect(doc.audio).toBeUndefined();
        expect(doc.unshared).toEqual(['structure', 'audio']);
        expect(notes).toEqual(['The structure is a local file or a stack of entries: it was not shared.', 'The audio is a local file: it was not shared.']);
        state.source = { audio: { url: 'blob:https://example.org/1234' } };
        expect(buildShareDocument(state).notes.length).toBe(1);
        expect(buildShareDocument(state).doc.unshared).toEqual(['audio']);
    });

    it('every analysis param is either shared or skipped on purpose', () => {
        const keys = Object.keys(AudioReactiveAnimationManagerParams).sort();
        expect([...ShareAnalysisKeys, ...ShareAnalysisSkipped].sort()).toEqual(keys);
    });
});

type Call = [string, unknown];
function fakePorts(failStructure?: (s: unknown) => boolean, blockPlay = false) {
    const calls: Call[] = [];
    const scene = { preset: '', analysis: {} as Record<string, unknown>, animation: {} as Record<string, unknown>, loop: {} as Record<string, unknown>, routes: [] as unknown[] };
    const ports: ShareApplyPorts = {
        loadStructure: async s => {
            calls.push(['structure', s]);
            if (failStructure?.(s)) throw new Error('404');
            // a load re-applies the active preset ('keep'): what came before it is lost
            scene.analysis = {}; scene.animation = {};
        },
        applyPreset: async name => {
            calls.push(['preset', name]);
            const b = shareBaseline(name);
            scene.preset = name; scene.analysis = { ...b.analysis }; scene.animation = { ...b.animation }; scene.loop = { ...b.loop }; scene.routes = b.routes;
        },
        setRoutes: drafts => { calls.push(['routes', drafts.length]); scene.routes = drafts; },
        setLoop: loop => { calls.push(['loop', loop]); scene.loop = { ...loop }; },
        setAnalysis: values => { calls.push(['analysis', 0]); scene.analysis = { ...scene.analysis, ...values }; },
        setAnimation: async values => { calls.push(['animation', 0]); scene.animation = { ...scene.animation, ...values }; },
        loadAudio: async audio => { calls.push(['audio', audio]); },
        play: async () => { calls.push(['play', 0]); if (blockPlay) throw new Error('NotAllowedError'); },
        notify: (message, error) => { calls.push([error ? 'error' : 'note', message]); },
    };
    return { calls, scene, ports };
}

describe('the structure a link would carry after a PDB load', () => {
    it('replacing, or the first entry: that entry', () => {
        expect(shareStructureAfterPdb(undefined, '1stm', false)).toEqual({ pdb: '1stm' });
        expect(shareStructureAfterPdb('local', '1stm', true)).toEqual({ pdb: '1stm' });
        expect(shareStructureAfterPdb({ pdb: '2plv' }, '1stm', true)).toEqual({ pdb: '1stm' });
    });
    it('stacked on a local file or another entry: not one entry, so not shared (never silently the last one)', () => {
        expect(shareStructureAfterPdb('local', '1stm', false)).toBe('local');
        expect(shareStructureAfterPdb({ pdb: '2plv' }, '1stm', false)).toBe('local');
    });
});

describe('share link: audio served with the app', () => {
    it('a file next to the page (a relative URL, the bundled example) travels as its full address, not as a local file', async () => {
        const state = baselineState('lpump');
        state.source = { audio: { url: 'examples/angine.mp3', label: 'angine.mp3' } };
        const { url, notes } = await createShareLink(Loc, state);
        expect(notes).toEqual([]);
        const decoded = await decodeShareFragment(url.slice(url.indexOf('#')));
        expect(decoded).toMatchObject({ ok: true });
        if (decoded?.ok) expect(decoded.doc.audio).toEqual({ url: 'https://example.org/build/virus-on-the-rock/examples/angine.mp3', label: 'angine.mp3' });
    });
});

describe('share link: the number of routes is bounded', () => {
    it('a link of 500 routes keeps MaxShareRoutes of them, and says so', async () => {
        const routes = Array.from({ length: 500 }, () => ({ source: 'beat', mode: 'level', target: 'wiggle' }));
        const decoded = await decodeShareFragment(await encodeShareDocument({ v: 1, preset: 'lpump', routes } as never));
        expect(decoded).toMatchObject({ ok: true });
        if (decoded?.ok) {
            expect(decoded.doc.routes!.length).toBe(MaxShareRoutes);
            expect(decoded.notes.join(' ')).toMatch(/routes/);
        }
    });
});

describe('share link: opening one at boot', () => {
    it('a PDB id shorter than 4 characters is left out with a note (the download drops it silently)', async () => {
        const decoded = await decodeShareFragment(await encodeShareDocument({ v: 1, preset: 'lpump', structure: { pdb: 'abc' } } as never));
        expect(decoded).toMatchObject({ ok: true });
        if (decoded?.ok) {
            expect(decoded.doc.structure).toBeUndefined();
            expect(decoded.notes.join(' ')).toContain('structure');
        }
    });

    it('a hostile preset name never reaches the toast as markup (Mol*\'s toast renders its message as HTML)', async () => {
        const { calls, ports } = fakePorts();
        await openShareLink(await encodeShareDocument({ v: 1, preset: '<img src=x onerror=alert(1)>' } as never), ports);
        const said = calls.filter(c => c[0] === 'note' || c[0] === 'error').map(c => String(c[1])).join(' ');
        expect(said).toContain('not known here');
        expect(said).not.toMatch(/[<>"]/);
    });

    it('loads the structure first, then the preset and its overlays, the note, and the audio last', async () => {
        const state = baselineState('parts-vortex');
        state.animation = { ...state.animation, tumbleAmplitude: 4.4 };
        state.analysis = { ...state.analysis, beatSensitivity: 3 };
        state.routes = DefaultRoutingDrafts.map(r => ({ ...r }));
        state.source = { structure: { pdb: '1stm' }, audio: { url: 'https://example.org/a.mp3' } };
        const { url } = await createShareLink(Loc, state);
        const { calls, scene, ports } = fakePorts();
        expect(await openShareLink(url.slice(url.indexOf('#')), ports)).toBe(true);
        expect(calls.map(c => c[0])).toEqual(['structure', 'preset', 'routes', 'loop', 'analysis', 'animation', 'note', 'audio', 'play']);
        expect(calls[0][1]).toEqual({ pdb: '1stm' });
        expect(calls[calls.length - 2][1]).toEqual({ url: 'https://example.org/a.mp3' });
        const want = expected(state);
        expect(scene.preset).toBe('parts-vortex');
        expect(scene.animation).toMatchObject(want.animation);
        expect(scene.analysis).toMatchObject(want.analysis);
        expect(scene.routes).toEqual(want.routes);
        expect(scene.loop).toEqual(want.loop);
    });

    it('without a structure or audio in the link: the defaults (Machinery of Life, the default audio)', async () => {
        const { calls, ports } = fakePorts();
        await openShareLink(await encodeShareDocument({ v: 1, preset: 'lpump' }), ports);
        expect(calls[0]).toEqual(['structure', { meso: 'machineryoflife' }]);
        expect(calls[calls.length - 1]).toEqual(['audio', undefined]);
    });

    it('a link opened: the app is told before any audio loads (Random off during the startup hold, so a song pick cannot replace the shared model)', async () => {
        for (const doc of [{ v: 1, preset: 'lpump' }, { v: 1, preset: 'lpump', audio: { url: 'https://example.org/a.mp3' } }]) {
            const { calls, ports } = fakePorts();
            ports.opened = () => { calls.push(['opened', 0]); };
            await openShareLink(await encodeShareDocument(doc as never), ports);
            const names = calls.map(c => c[0]);
            expect(names.indexOf('opened')).toBeGreaterThanOrEqual(0);
            expect(names.indexOf('opened')).toBeLessThan(names.indexOf('audio'));
        }
    });

    it('no link in the hash: the app is not told', async () => {
        const { calls, ports } = fakePorts();
        ports.opened = () => { calls.push(['opened', 0]); };
        expect(await openShareLink('', ports)).toBe(false);
        expect(calls).toEqual([]);
    });

    it('a local file of the sender: the receiver is told, and opens on the defaults', async () => {
        const state = baselineState('lpump');
        state.source = { structure: 'local', audio: 'local' };
        const { url } = await createShareLink(Loc, state);
        const decoded = await decodeShareFragment(url.slice(url.indexOf('#')));
        expect(decoded?.ok && decoded.doc.unshared).toEqual(['structure', 'audio']);
        const { calls, ports } = fakePorts();
        await openShareLink(url.slice(url.indexOf('#')), ports);
        expect(calls[0]).toEqual(['structure', { meso: 'machineryoflife' }]);
        expect(calls[calls.length - 1]).toEqual(['audio', undefined]);
        const note = String(calls.find(c => c[0] === 'note')?.[1]);
        expect(note).toMatch(/model was a local file/);
        expect(note).toMatch(/audio was a local file/);
        // only these two words are read
        const odd = await decodeShareFragment(await encodeSharePayload({ v: 1, preset: 'lpump', unshared: ['camera', 'audio', 3] }));
        expect(odd?.ok && odd.doc.unshared).toEqual(['audio']);
    });

    it('a structure that fails to load: a note, and the default PDB entry instead', async () => {
        const { calls, ports } = fakePorts(s => (s as { pdb?: string }).pdb === 'zzzz');
        await openShareLink(await encodeShareDocument({ v: 1, preset: 'lpump', structure: { pdb: 'zzzz' } }), ports);
        expect(calls.filter(c => c[0] === 'structure').map(c => c[1])).toEqual([{ pdb: 'zzzz' }, { pdb: DefaultPdbId }]);
        expect(String(calls.find(c => c[0] === 'note')?.[1])).toMatch(/ZZZZ/);
    });

    it('autoplay blocked: the shared audio is loaded, a note says to press Play, no error', async () => {
        const state = baselineState('lpump');
        state.source = { audio: { url: 'https://example.org/a.mp3' } };
        const { url } = await createShareLink(Loc, state);
        const { calls, ports } = fakePorts(undefined, true);
        expect(await openShareLink(url.slice(url.indexOf('#')), ports)).toBe(true);
        await new Promise(r => setTimeout(r, 0));
        expect(calls.map(c => c[0]).slice(-3)).toEqual(['audio', 'play', 'note']);
        expect(String(calls[calls.length - 1][1])).toMatch(/press Play/);
        expect(calls.some(c => c[0] === 'error')).toBe(false);
    });

    it('a bad link: the error is told, nothing is applied, the app goes on with its defaults', async () => {
        const { calls, ports } = fakePorts();
        expect(await openShareLink('#p=AAAA', ports)).toBe(false);
        expect(calls.map(c => c[0])).toEqual(['error']);
    });

    it('no link: nothing at all', async () => {
        const { calls, ports } = fakePorts();
        expect(await openShareLink('#about', ports)).toBe(false);
        expect(calls).toEqual([]);
    });
});

describe('share link: applying a preset in place (no structure, no audio)', () => {
    it('applyShareSettings: preset, routes, loop, analysis, animation in that order, and nothing else', async () => {
        const { calls, scene, ports } = fakePorts();
        const loadStructure = jest.spyOn(ports, 'loadStructure'), loadAudio = jest.spyOn(ports, 'loadAudio'), play = jest.spyOn(ports, 'play');
        const state = baselineState('parts-vortex');
        state.animation = { ...state.animation, tumbleAmplitude: 4.4 };
        state.routes = DefaultRoutingDrafts.map(r => ({ ...r }));
        await applyShareSettings(resolveShareDocument(buildShareDocument(state).doc), ports);
        expect(calls.map(c => c[0])).toEqual(['preset', 'routes', 'loop', 'analysis', 'animation']);
        expect(loadStructure).not.toHaveBeenCalled();
        expect(loadAudio).not.toHaveBeenCalled();
        expect(play).not.toHaveBeenCalled();
        const want = expected(state);
        expect(scene.preset).toBe('parts-vortex');
        expect(scene.animation).toMatchObject(want.animation);
        expect(scene.routes).toEqual(want.routes);
    });

    it('applyShareFragment: a link carrying a structure and an audio loads neither, and its notes say nothing of them', async () => {
        const { calls, ports } = fakePorts();
        const loadStructure = jest.spyOn(ports, 'loadStructure'), loadAudio = jest.spyOn(ports, 'loadAudio'), play = jest.spyOn(ports, 'play');
        const hash = await encodeShareDocument({ v: 1, preset: 'lpump', structure: { pdb: '2tbv' }, audio: { url: 'https://example.org/a.mp3' }, unshared: ['structure', 'audio'] });
        expect(await applyShareFragment(hash, ports)).toEqual({ ok: true, preset: 'lpump', notes: [] });
        expect(calls.map(c => c[0])).toEqual(['preset', 'routes', 'loop', 'analysis', 'animation']);
        expect(loadStructure).not.toHaveBeenCalled();
        expect(loadAudio).not.toHaveBeenCalled();
        expect(play).not.toHaveBeenCalled();
        // a bad structure or audio is not reported either; the other notes are
        const odd = await encodeShareDocument({ v: 1, preset: 'nope', structure: { pdb: 'abc' }, audio: { url: 'ftp://x' } } as never);
        const result = await applyShareFragment(odd, fakePorts().ports);
        expect(result).toMatchObject({ ok: true, preset: DefaultPresetName });
        expect(result?.ok && result.notes.length).toBe(1);
        expect(result?.ok && result.notes[0]).toMatch(/not known here/);
    });

    it('applyShareFragment: a damaged link returns its error and applies nothing', async () => {
        const { calls, ports } = fakePorts();
        const result = await applyShareFragment('#p=AAAA', ports);
        expect(result).toMatchObject({ ok: false });
        expect(result?.ok === false && result.error).toMatch(/damaged/);
        expect(calls).toEqual([]);
    });

    it('applyShareFragment: not a shared link (#about) returns undefined, as decodeShareFragment, and applies nothing', async () => {
        const { calls, ports } = fakePorts();
        expect(await applyShareFragment('#about', ports)).toBeUndefined();
        expect(calls).toEqual([]);
    });
});
