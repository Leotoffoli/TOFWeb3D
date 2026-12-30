# TOFWeb3D

Three-dimensional topology optimization of real parts in the web browser, on the graphics processor of an everyday computer. Nothing is installed and nothing is sent to a server.

The application is at https://tofweb3d.vercel.app. If that address does not answer, the same page is at https://leotoffoli.github.io/TOFWeb3D/.

The code solves the minimum-compliance problem with the SIMP model on a voxel grid:

- eight-node hexahedra, matrix-free operator in difference form, single precision (WGSL compute shaders), computed only on the active nodes and voxels of the part;
- conjugate gradient preconditioned by one geometric multigrid V-cycle with Galerkin coarse operators and ℓ1-Jacobi smoothing, all on the GPU;
- density filter (radius √3 voxels), penalization 3, E_min = 10⁻⁴, optimality criteria with move limit 0.2;
- the binary design keeps the voxels of largest physical density at the prescribed volume fraction.

There are two schedules:

| Schedule | Design steps | Tolerance of the linear solves |
|---|---|---|
| single grid (`full`) | 60 on the target grid | 10⁻³ |
| coarse start (`site`), the default of the application | 40 on voxels twice as large, then 30 on the target grid; above one million active voxels, 40 more come first on voxels four times as large | 3×10⁻², and 10⁻³ in the last five steps |

## The application

`site/` holds the application. It leads the user through three steps: choose a part (an STL file or a ready-made example), mark supports and loads on its surface, and inspect the result. The STL file is converted to voxels on the device, with 48, 64, 96, 128, 192, 256 or 384 voxels along the longest side; a voxel is solid when its centre lies inside the surface. The design is saved as STL, in the position and unit of the original file, or as TopVoxel. Stress is not computed.

```bash
cd site && npm install && npm run build && npm test
python3 -m http.server 8000 --directory dist
```

and open `http://localhost:8000/`. The browser needs WebGPU (recent Chrome, Edge or Firefox, or Safari 26), and WebGPU needs a secure context: `localhost` qualifies; another computer on the network needs HTTPS.

### Memory

The buffers of the 35 grids measured for the article took 324 to 353 bytes of GPU memory per voxel of the padded bounding box with one grid, and 376 to 417 bytes with two. A box of 10⁶ voxels therefore needs 0.32 to 0.42 GB.

## Run it outside the browser

The same JavaScript and WGSL code runs in Node.js through Dawn, the WebGPU implementation of Chrome:

```bash
npm ci
node test/series.mjs site 1 out/series parts/thingi_100035.TopVoxel
node replication/scripts/converte.mjs out/series out/designs 1
```

### Use it from a program

A single-grid optimization takes a few lines, in Node.js or in a page. Every design step returns the relative residual of its linear solve (`relres`), the filtered compliance (`c`) and the largest density change (`change`), so a program can flag a solve that missed its tolerance:

```js
import fs from 'node:fs';
import { create, globals } from 'webgpu';            // not needed in a page
import { parseTopVoxel, topVoxelProblem } from './src/topvoxel.js';
import { BandSimp } from './src/band.js';

Object.assign(globalThis, globals);
const gpu = create([]), adapter = await gpu.requestAdapter(), { maxStorageBufferBindingSize, maxBufferSize } = adapter.limits;
const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize, maxBufferSize } });
const problem = topVoxelProblem(parseTopVoxel(fs.readFileSync('parts/thingi_100035.TopVoxel', 'utf8')));

const tol = 1e-3, maxit = 300, opt = new BandSimp(device, problem);
for (let k = 1; k <= 60; k++) {
  const r = await opt.step({ tol, maxit }), solved = r.relres <= tol;   // false for NaN as well
  if (!solved) console.warn(k, r.cg, r.relres);
  console.log(k, r.c, r.change);
}
const density = await opt.readX('xPhys');
process.exit(0);
```

The arguments of `test/series.mjs` are the schedule (`full`, `site`, or `full` with one change: `direct`, `emin1e-3`, `emin1e-5`, `emin1e-6`), the number of the run, the output folder and the parts. Each run writes the physical densities (`.f32`) and a record with the time, the history of the design steps and the GPU memory (`.json`). `converte.mjs` turns the densities of one run number into binary designs, `out/designs/<part>/<schedule>.TopVoxel`.

## Reproduce the article

The records behind the tables and figures are in `replication/`, described in `replication/README.md`.

| Step | Command |
|---|---|
| 27 parts, Node.js | `node test/series.mjs full 1 out/series parts/*.TopVoxel`, and the same with `site` |
| 27 parts, browser | `web/series.html` (see below) |
| Refined grids (6 parts × refinement 1, 2, 3) | `tools/make_ladder.sh`, then `test/series.mjs` on the files of `ladder/` |
| Factor study (4 parts) | `test/series.mjs` with `direct`, `emin1e-3`, `emin1e-5` and `emin1e-6` |
| Precision study | `node replication/precision/dump_prec.mjs "$PWD" <part.TopVoxel> <out dir> <full or site>`, then `python3 replication/precision/analisa_prec.py <out dir>` |
| Bell crank | `node replication/bellcrank/bellcrank.mjs site replication/bellcrank/two_design.TopVoxel replication/bellcrank/two_design.stl <out dir>` |
| Binary designs | `replication/scripts/converte.mjs` |
| Verification with TOP3D_XL | `verify/` (see below) |

**Browser measurements.** `web/series.html` runs the parts one after the other and sends each result to `web/servidor.mjs`; if the page is reloaded, it goes on where it stopped (interface in Portuguese). On the same computer:

```bash
node web/servidor.mjs 8765 --local --series=out/series_browser
```

and open `http://localhost:8765/web/series.html?plano=full,site;full,site;full,site`, the three rounds of the article. To measure another computer of the network, leave `--local` out: the server then uses HTTPS and needs a certificate in `web/cert/` (`key.pem`, `cert.pem`); `--only=<address>` makes it answer only that computer. `web/compara.html` shows two designs of the same part side by side.

**Verification.** Every design is reanalysed in double precision by TOP3D_XL (J. Wang, N. Aage, J. Wu, O. Sigmund and R. Westermann, Struct. Multidiscip. Optim. 68:174, 2025), which is not included here; download it from its authors and set `TOP3D_XL_DIR`. TOP3D_XL ran unmodified in GNU Octave 8.4 with the shims in `verify/octave_compat/`.

1. Put the designs in `<dir>/<part>/<arm>.TopVoxel` (for TOP3D_XL's own designs, convert `DesignVolume.nii.mat` with `verify/juiz_prepara_xl.py`).
2. `python verify/juiz_bc_thingi.py <dir> <dir_bc>` keeps the supports touched by material and flags designs that leave a load without material.
3. `TOP3D_XL_DIR=... verify/julga_bc.sh <dir_bc>` runs TOP3D_XL with zero optimization steps on every design.
4. `python verify/ratio.py <dir_bc> <arm> <reference_arm>` prints r = C(design) / C(reference).

Python scripts need NumPy and SciPy; the precision study also needs pyamg.

## Files

| Folder | Content |
|---|---|
| `src/` | optimizer: `band.js` (operator, multigrid, filter and optimality criteria on the lists of active nodes and voxels), `estudio.js` (two-grid schedule), `multires.js` (transfer between grids), `hex8.js` (element matrix), `topvoxel.js` (file format), `check.js` (bounds of the compliance in double precision), `malha.js` (surface for display); `simp.js`, `solver.js`, `galerkin.js` and `mg.js` are the first version of the optimizer, kept for comparison |
| `site/` | application and its tests |
| `test/` | Node.js scripts: `series.mjs` (timed runs), `igual.mjs` (the current optimizer against the first version, step by step), `estudio.mjs` (two-grid schedule on the ready-made parts), `check.test.mjs` (the check against a double-precision solution, `double.mjs`); `run_simp.mjs`, `memoria.mjs`, `lote.sh` and `ablacao.sh` run the first version |
| `web/` | measurement pages, local server, 3D viewer |
| `tools/` | refinement of TopVoxel files |
| `verify/` | verification with TOP3D_XL |
| `parts/` | 27 example parts (own licences, see `parts/CREDITS.md`) |
| `replication/` | records of the article |
| `index.html`, `app.js` | first page of the project, with the first version of the optimizer |

## Licence and citation

The code, including the application in `site/`, is under the MIT licence (see `LICENSE`). The example parts in `parts/`, voxelized models of the Thingi10K collection (Q. Zhou and A. Jacobson, 2016), are not covered by it, nor are the designs and density fields computed from them in `replication/`: each keeps the licence of its original model, listed in `parts/CREDITS.md`. Some of these licences forbid commercial use or require sharing under the same terms. `NOTICE` states which files are concerned. The TopVoxel format is the one read by TOP3D_XL.

Citation data are in `CITATION.cff`. The version of the article is archived on Zenodo: https://doi.org/10.5281/zenodo.25684376
