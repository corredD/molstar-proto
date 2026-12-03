/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Entry of the gallery page (`gallery.html`, its own bundle beside the app's: no plugin, no WebGL).
 */

import '../../viewer/favicon.ico';
import './gallery.html';
import './gallery.scss';
import { mountGallery } from './page';

void mountGallery(document.getElementById('gallery')!);
