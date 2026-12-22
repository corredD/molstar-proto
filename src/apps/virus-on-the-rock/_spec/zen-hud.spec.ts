/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Zen hides every control over the canvas, Mol*'s own viewport toolbar included (Ludo, 2026-12-21). The rule reaches
 * out of the HUD (the toolbar lives in Mol*'s `#plugin`, not in `.vor-perform`), so it is read from the stylesheet.
 */

import * as fs from 'fs';
import * as path from 'path';

const hud = (name: string) => fs.readFileSync(path.join(__dirname, '..', 'ui', name), 'utf8');

describe('the entry card (Ludo, 2026-12-21)', () => {
    it('has a close button, which hides it as the (i) does', () => {
        expect(hud('cards/entry-card.tsx')).toMatch(/aria-label='Close the card'[^>]*onClick=\{onClose\}/);
        expect(hud('perform-hud.tsx')).toMatch(/<EntryCardSlot app=\{app\} onClose=\{\(\) => showCard\(false\)\} \/>/);
        expect(hud('perform-hud.tsx')).toMatch(/onClick=\{\(\) => showCard\(!cardShown\)\}/);
    });
});

describe('Zen', () => {
    it('marks the HUD root so a rule can reach Mol*\'s toolbar outside it', () => {
        expect(hud('perform-hud.tsx')).toMatch(/className=\{?`?vor-perform \$\{zen \? 'is-zen' : ''\}`?\}?/);
    });

    it('hides Mol*\'s viewport controls while it is on (the buttons and any panel they opened)', () => {
        const scss = hud('perform-hud.scss');
        const rule = /body:has\(\.vor-perform\.is-zen\)\s*\.msp-viewport-controls\s*\{[^}]*display:\s*none/;
        expect(scss).toMatch(rule);
    });
});
