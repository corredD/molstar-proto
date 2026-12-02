# Protein alphabet

`protein-alphabet.json` holds the 26 letters of **Mark Howarth's protein alphabet**
(<https://www.howarthgroup.org/alphabet>; Nat Struct Mol Biol 2015), one PDB entry a letter, as Virus on the Rock
spells a model's name with them. Howarth's terms: "Please use these files freely for any non-commercial purposes".

What is kept: the chains his PyMOL session shows as cartoon, backbone N, CA, C, O only (residues missing one are
dropped, 6 in all; alt locs keep the first), in his views (x right, y up, the viewer at +z), at their real size, x
centred, the baseline at y = 0, the depth centred. Coordinates are 0.1 A steps (zigzag varint deltas, base64); the
reader is `../alphabet.ts`. The build copies the file next to the page (`scripts/build.mjs`, as `alphabet/`).

Made with `encode-alphabet.mjs` from the letters baked out of Howarth's PyMOL sessions (the `.pse` files and the
zip are not in the repository):

```
node src/apps/virus-on-the-rock/alphabet/encode-alphabet.mjs <letters dir>
```
