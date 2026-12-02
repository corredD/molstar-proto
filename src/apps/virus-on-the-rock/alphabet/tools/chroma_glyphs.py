"""Generate protein backbones shaped like characters with Chroma's ShapeConditioner (Ingraham et al., Nature 2023;
github.com/generatebio/chroma, code Apache-2.0, weights under the Chroma Parameters License, academic use).

For the digits the PDB search found no good match for (2, 4, 5, 8), or any character. Run on a CUDA GPU:

    pip install generate-chroma
    python chroma_glyphs.py --chars 2458 --residues 600 --samples 4 --out chroma_out

The weights need an API key (https://chroma-weights.generatebiomedicines.com/). Register it once:

    python -c "from chroma import api; api.register_key('YOUR_KEY')"

Each sample is written as chroma_out/<char>_<k>.cif with its sequence designed by Chroma, plus the glyph point cloud
as chroma_out/<char>_cloud.npy. Back on the Mac, bake them like the letters. The cloud's axes are the glyph image's
(row down, column right, depth); the sample may come out rotated or shifted against it, so the bake fits each sample
onto its cloud (rotation only, never a mirror) to find the reading view.
"""
import argparse
import os

import numpy as np
import torch

from chroma import Chroma, conditioners
from chroma.utility.chroma import letter_to_point_cloud


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--chars', default='2458', help='characters to make, e.g. 2458 or 0123456789')
    ap.add_argument('--residues', type=int, default=600, help='residues per glyph (the notebook uses 1000)')
    ap.add_argument('--samples', type=int, default=4, help='samples per character, one seed each')
    ap.add_argument('--steps', type=int, default=500, help='diffusion steps (500 is the default)')
    ap.add_argument('--out', default='chroma_out')
    args = ap.parse_args()

    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    if device == 'cpu':
        print('warning: no CUDA GPU, this will be very slow')
    os.makedirs(args.out, exist_ok=True)
    chroma = Chroma(device=device)

    for ch in args.chars:
        cloud = letter_to_point_cloud(ch)
        np.save(os.path.join(args.out, f'{ch}_cloud.npy'), np.asarray(cloud))
        conditioner = conditioners.ShapeConditioner(
            cloud, chroma.backbone_network.noise_schedule, autoscale_num_residues=args.residues).to(device)
        for k in range(args.samples):
            torch.manual_seed(k)
            protein = chroma.sample(chain_lengths=[args.residues], conditioner=conditioner, steps=args.steps)
            path = os.path.join(args.out, f'{ch}_{k}.cif')
            protein.to_CIF(path, force=True)
            print('wrote', path)


if __name__ == '__main__':
    main()
