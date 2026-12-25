# topopt-webgpu

Three-dimensional topology optimization of real parts in the web browser, on the graphics processor of an everyday computer, tablet or phone. Nothing is installed and nothing is sent to a server.

The code solves the minimum-compliance problem with the SIMP model on a voxel grid:

- eight-node hexahedra, matrix-free operator in difference form, single precision (WGSL compute shaders);
- conjugate gradient preconditioned by one geometric multigrid V-cycle with Galerkin coarse operators and ℓ1-Jacobi smoothing, all on the GPU;
- density filter (radius √3 voxels), penalization 3, E_min = 10⁻⁴, optimality criteria with move limit 0.2;
- the binary design keeps the voxels of largest physical density at the prescribed volume fraction.

## Run it

Open the page in a browser with WebGPU (recent Chrome or Edge on Windows, macOS, Linux and Android; Safari 26 or later on macOS and iOS). Choose an example part or open your own `.TopVoxel` file, press **Run**, rotate the design and download it.

To serve the page from your own computer:

```bash
python3 -m http.server 8000
```

and open `http://localhost:8000/`. WebGPU needs a secure context: `localhost` qualifies; another computer on the network needs HTTPS.

By default the page asks for the low-power (integrated) GPU; add `?gpu=high` to the address to ask for the discrete one.

### Memory

The optimizer needs about 365 bytes of GPU memory per voxel of the padded bounding box of the part. A box of 10⁶ voxels needs about 0.35 GB.

### Your own part (STL)

`site/src-app/peca.html` optimizes a part from an STL file. The page converts the file to voxels on the device (48 to 128 along the longest side); the user marks supports, loads and preserved regions on the surface, runs the optimizer and downloads the design as STL, in the position and unit of the original file, or as TopVoxel. Marks can be dragged over the surface, and the ready-made parts open in the same page (`peca.html?base=ponte`, for example) with free positions. A voxel is solid when its center lies inside the surface. Supports are fixed in all directions, all loads form one load case, and stress is not computed. The optimizer in `src/` is unchanged.

```bash
cd site && npm install && npm run build && npm test
python3 -m http.server 8000 --directory dist
```

and open `http://localhost:8000/peca.html`.

## Run it outside the browser

The same JavaScript and WGSL code runs in Node.js through Dawn, the WebGPU implementation of Chrome:

```bash
npm install
node test/run_simp.mjs parts/thingi_100035.TopVoxel 60 out/thingi_100035
```

The last argument is optional and writes the binary design (`.TopVoxel`), the physical densities (`_xphys.bin`) and the history (`_hist.json`). Environment variables: `EMIN` (default `1e-4`), `TOL` (CG tolerance, `1e-3`), `DIRETA=1` (direct-form operator instead of the difference form), `MG=redisc` (rediscretized coarse operators instead of Galerkin). `node test/memoria.mjs <part>` reports the GPU memory without running.

## Reproduce the article

| Step | Command |
|---|---|
| 27 parts, 60 iterations (Node.js) | `test/lote.sh parts out/parts` |
| Resolution ladder (6 parts × refinement 1, 2, 3) | `tools/make_ladder.sh`, then `test/lote.sh ladder out/ladder` |
| Ablation (4 parts) | `test/ablacao.sh` |
| Browser runs | `web/` (see below) |
| Verification with TOP3D_XL | `verify/` (see below) |

**Browser measurements.** `web/index.html` is the measurement page used in the study (interface in Portuguese); it runs a list of parts and posts each result to `web/servidor.mjs` (`node web/servidor.mjs`, HTTPS on port 8443 with a certificate in `web/cert/`, or `--local` for HTTP on 127.0.0.1). `web/compara.html` shows two designs of the same part side by side.

**Verification.** Every design is reanalysed in double precision by TOP3D_XL (J. Wang, N. Aage, J. Wu, O. Sigmund and R. Westermann, Struct. Multidiscip. Optim. 68:174, 2025), which is not included here; download it from its authors and set `TOP3D_XL_DIR`. TOP3D_XL ran unmodified in GNU Octave 8.4 with the shims in `verify/octave_compat/`.

1. Put the designs in `<dir>/<part>/<arm>.TopVoxel` (for TOP3D_XL's own designs, convert `DesignVolume.nii.mat` with `verify/juiz_prepara_xl.py`).
2. `python verify/juiz_bc_thingi.py <dir> <dir_bc>` keeps the supports touched by material and flags designs that leave a load without material.
3. `TOP3D_XL_DIR=... verify/julga_bc.sh <dir_bc>` runs TOP3D_XL with zero optimization steps on every design.
4. `python verify/ratio.py <dir_bc> <arm> <reference_arm>` prints r = C(design) / C(reference).

Python scripts need NumPy and SciPy.

## Files

| Folder | Content |
|---|---|
| `index.html`, `app.js` | public page |
| `src/` | optimizer: `simp.js` (loop, filter, optimality criteria), `solver.js` (operator, CG), `galerkin.js` (Galerkin multigrid), `mg.js` (rediscretized multigrid), `hex8.js` (element matrix), `topvoxel.js` (file format), `malha.js` (surface for display) |
| `web/` | measurement page, local server, 3D viewer |
| `test/` | Node.js scripts |
| `tools/` | refinement of TopVoxel files, ladder |
| `verify/` | verification with TOP3D_XL |
| `parts/` | 27 example parts (own licences, see `parts/CREDITS.md`) |

## Licence and citation

Code: MIT (see `LICENSE`). Example parts: licence of each original model, listed in `parts/CREDITS.md`; they are voxelized models of the Thingi10K collection (Q. Zhou and A. Jacobson, 2016). The TopVoxel format is the one read by TOP3D_XL.

Citation data are in `CITATION.cff`.
