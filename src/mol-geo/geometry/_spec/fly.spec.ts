/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { common_animation } from '../../../mol-gl/shader/chunks/common-animation.glsl';
import { AnimationSchema } from '../../../mol-gl/renderable/schema';
import { createAnimationValues, getAnimationParam } from '../animation';
import { ParamDefinition as PD } from '../../../mol-util/param-definition';

describe('the flight to and from the rest pose (applyFly)', () => {
    it('is off by default: no leg, nothing moves', () => {
        const values = createAnimationValues(PD.getDefaultValues({ animation: getAnimationParam() }).animation);
        expect(values.uFlyLeg.ref.value).toBe(0);
        expect(Array.from(values.uFlyFrom.ref.value)).toEqual([0, 0, 0, 0]);
        expect(Array.from(values.uFlyTo.ref.value)).toEqual([0, 0, 0, 0]);
    });

    it('is per object, not per material, and comes last, on top of every other motion', () => {
        for (const name of ['uFlyFrom', 'uFlyTo', 'uFlyLeg'] as const) expect(AnimationSchema[name].variant).toBeUndefined();
        expect(common_animation).toContain('if (uFlyLeg <= 0.0) return transform;');
        expect(common_animation).toMatch(/return applyFly\(applyLoop\(/);
    });
});
