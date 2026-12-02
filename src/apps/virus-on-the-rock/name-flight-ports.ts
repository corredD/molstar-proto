/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The name's flight (name-flight.ts) on a plugin: the alphabet file, one cartoon per letter added to the canvas, not to
 * the state tree, and out of the scene's bounds.
 */

import { skip, take } from 'rxjs';
import type { AnimationData } from '../../mol-geo/geometry/animation';
import { CIF } from '../../mol-io/reader/cif';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../../mol-math/linear-algebra/3d/vec4';
import { trajectoryFromMmCIF } from '../../mol-model-formats/structure/mmcif';
import { SecondaryStructureProvider } from '../../mol-model-props/computed/secondary-structure';
import { Structure } from '../../mol-model/structure';
import type { PluginContext } from '../../mol-plugin/context';
import type { Representation } from '../../mol-repr/representation';
import { CartoonRepresentationProvider } from '../../mol-repr/structure/representation/cartoon';
import { SyncRuntimeContext } from '../../mol-task/execution/synchronous';
import { Color } from '../../mol-util/color';
import { ValueCell } from '../../mol-util/value-cell';
import { frameCameraOnSphere } from './camera-frame';
import { decodeGlyph, glyphMmcif, type AlphabetFile, type Glyph } from './alphabet';
import { barSeconds, NameNotYet, type NameFlightPorts, type NameLetters, type NameStage } from './name-flight';

/** the alphabet next to the page (scripts/build.mjs copies it) */
export const AlphabetUrl = './alphabet/protein-alphabet.json';

/** a colour a letter, in turn */
const LetterColors = [0xff6b6b, 0xffd93d, 0x6bcb77, 0x4d96ff, 0xc77dff, 0xff9f1c, 0x2ec4b6, 0xf15bb5].map(c => Color(c));

/**
 * Ports on `plugin`; `frameRadius` is the radius the camera reset frames for a scene of radius r (the app's padding)
 */
export function createNameFlightPorts(plugin: PluginContext, frameRadius: (r: number) => number): NameFlightPorts {
    let glyphs: Promise<Map<string, Glyph>> | undefined;
    const structures = new Map<string, Promise<Structure>>();

    const loadGlyphs = () => glyphs ??= (async () => {
        const response = await fetch(AlphabetUrl);
        if (!response.ok) throw new Error(`Failed to load the protein alphabet (${response.status}).`);
        const file = await response.json() as AlphabetFile;
        const map = new Map<string, Glyph>();
        for (const key of Object.keys(file.letters)) map.set(key, decodeGlyph(key, file.letters[key], file.scale));
        return map;
    })().catch(error => { glyphs = void 0; throw error; });

    // one structure a glyph, made once (its secondary structure computed from the backbone)
    const structureOf = (glyph: Glyph) => {
        let s = structures.get(glyph.key);
        if (!s) {
            s = (async () => {
                const parsed = await CIF.parseText(glyphMmcif(glyph)).run();
                if (parsed.isError) throw new Error(parsed.message);
                const trajectory = await trajectoryFromMmCIF(parsed.result.blocks[0]).run();
                const structure = Structure.ofModel(trajectory.representative);
                await SecondaryStructureProvider.attach({ runtime: SyncRuntimeContext, assetManager: plugin.managers.asset }, structure);
                return structure;
            })();
            s.catch(() => structures.delete(glyph.key));
            structures.set(glyph.key, s);
        }
        return s;
    };

    return {
        glyphSizes: loadGlyphs,
        stage: () => {
            const canvas3d = plugin.canvas3d;
            if (!canvas3d) return;
            const { center, radius } = canvas3d.boundingSphereVisible;
            if (!(radius > 0)) return;
            const { state, viewport } = canvas3d.camera;
            const dir = Vec3.normalize(Vec3(), Vec3.sub(Vec3(), state.target, state.position));
            const right = Vec3.cross(Vec3(), dir, state.up);
            if (Vec3.magnitude(right) < 1e-9) return;
            Vec3.normalize(right, right);
            const up = Vec3.normalize(Vec3(), Vec3.cross(Vec3(), right, dir));
            const stage: NameStage = {
                center: Vec3.clone(center), radius, frame: frameRadius(radius), right, up,
                aspect: viewport.height > 0 ? viewport.width / viewport.height : 1,
            };
            return stage;
        },
        random: () => Math.random(),
        barSeconds: () => {
            const tempo = plugin.managers.audioReactive.tempoValues;
            return barSeconds(tempo.locked ? tempo.bpm : 0);
        },
        show: async (letters, isCurrent) => {
            const canvas3d = plugin.canvas3d;
            const glyphMap = await loadGlyphs();
            const ctx = {
                webgl: canvas3d?.webgl,
                colorThemeRegistry: plugin.representation.structure.themes.colorThemeRegistry,
                sizeThemeRegistry: plugin.representation.structure.themes.sizeThemeRegistry,
            };
            // the scene's motions (the letters move with the audio), but no instance tumble: its axes are the scene's
            const animation = { ...plugin.managers.structure.component.state.options.animation, instanceTumbleEnabled: false };
            const reprs: Representation.Any[] = [];
            for (let i = 0; i < letters.length; i++) {
                const structure = await structureOf(glyphMap.get(letters[i].key)!);
                const repr = CartoonRepresentationProvider.factory(ctx, CartoonRepresentationProvider.getParams);
                repr.setTheme({
                    color: ctx.colorThemeRegistry.create('uniform', { structure }, { value: LetterColors[i % LetterColors.length] }),
                    size: ctx.sizeThemeRegistry.create('uniform', { structure }),
                });
                await repr.createOrUpdate({ ...CartoonRepresentationProvider.defaultValues, animation }, structure).run();
                repr.setState({ transform: letters[i].pose, pickable: false });
                for (const ro of repr.renderObjects) {
                    // not part of the scene: the camera reset, the loop's sphere and the auto reset ignore it
                    ro.state.excludeFromBounds = true;
                    // off the frame at its start until the flight is written
                    writeFlight(ro.values as Partial<AnimationData>, Vec4.create(letters[i].from[0], letters[i].from[1], letters[i].from[2], NameNotYet), Vec4.create(0, 0, 0, NameNotYet), 1);
                }
                reprs.push(repr);
                // another load or a clear came: the rest is not built
                if (!isCurrent()) break;
            }
            if (!isCurrent()) {
                for (const repr of reprs) repr.destroy();
                reprs.length = 0;
            }
            for (const repr of reprs) canvas3d?.add(repr);
            const letterSet: NameLetters = {
                fly: (index, from, to, leg) => {
                    for (const ro of reprs[index].renderObjects) writeFlight(ro.values as Partial<AnimationData>, from, to, leg);
                },
                remove: () => {
                    for (const repr of reprs) {
                        canvas3d?.remove(repr);
                        repr.destroy();
                    }
                    reprs.length = 0;
                },
            };
            return letterSet;
        },
        requestDraw: () => plugin.canvas3d?.requestDraw(),
        frame: (center, radius) => { frameCameraOnSphere(plugin, center, radius, { holdDepth: true }); },
        nextDraw: () => new Promise<void>(resolve => {
            const canvas3d = plugin.canvas3d;
            if (!canvas3d) return resolve();
            // didDraw is a BehaviorSubject: skip the value it holds, take the next draw
            canvas3d.didDraw.pipe(skip(1), take(1)).subscribe(() => resolve());
            canvas3d.requestDraw();
        }),
    };
}

function writeFlight(values: Partial<AnimationData>, from: Vec4, to: Vec4, leg: number) {
    if (!values.uFlyFrom || !values.uFlyTo || !values.uFlyLeg) return;
    ValueCell.update(values.uFlyFrom, Vec4.copy(values.uFlyFrom.ref.value, from));
    ValueCell.update(values.uFlyTo, Vec4.copy(values.uFlyTo.ref.value, to));
    ValueCell.updateIfChanged(values.uFlyLeg, leg);
}

