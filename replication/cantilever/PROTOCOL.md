# Cantilever against a published code: protocol, written before any run (2026-12-26 13:57 -0300)

Reference: PyTopo3D 0.3.0 (Kim and Kang, arXiv:2504.05604, MIT licence; wheel sha256 8e4fb8472cd1a5e14d841523057585934c5d45a03681fd4520e6951af05ac1f5), the open Python version of the MATLAB code of Liu and Tovar (2014), in double precision with a sparse direct solver. The package is not modified: only its plotting module, which plays no part in the calculation, is replaced by an empty one.

Problem: the default cantilever of both codes. One end face fixed, a unit force on every node of the lower edge of the opposite face, V* = 0.3, p = 3, cone filter of radius 1.5 voxels, Poisson's ratio 0.3, move limit 0.2, uniform start.
* Grid A: 60 x 20 x 4 voxels (length, height, width), the example call of Liu and Tovar.
* Grid B: 120 x 40 x 8 voxels with the same input, eight times as many voxels.

WebGPU runs: single grid, tolerance 1e-3, minimum modulus 1e-9 as in the reference; also 1e-4, the default of the code. On grid B also the two-grid schedule.
Remaining difference: the reference constrains the filtered volume, the present code the sum of the design variables. A second reference run therefore changes this constraint, and nothing else, by replacing the volume test of the update.

Quantities, at design steps 1, 30, 60 and 200: compliance, mean filtered density, overlap J of the binary designs (the 30% of voxels with the highest filtered density) and compliance of these designs in double precision. All of them are reported, whatever the result.

## Amendment, 2026-12-26 14:01 -0300, after the first runs of grid A

With the unmodified package the compliance agreed at step 1 (28354.78 against 28354.66) and then separated, up to 12% at step 200. The cause is in the package: `build_filter` numbers the element centres in one order and the elements in another, so on a grid that is not cubic most neighbours are missing from the filter matrix (`filter_check.py`: on 30 x 4 x 20 elements, 31,816 of the 37,816 weights are absent; on cubic grids none). The designs of these first runs are therefore almost unfiltered. They are kept in `unmodified/` and are not used.

* Grids A and B: the filter matrix is recomputed from its definition (`filter` option of `reference.py`); the rest of the package is untouched.
* Added grid C: 20 x 20 x 20 voxels with the same input, where the package needs no change.
* The sparse direct solve uses an ordering for symmetric matrices, several times faster; the compliance of the first steps is the same to 10 digits. The reference runs of grid B stop at step 60, because each step takes about 20 s.
* Third variant (`tight`): the multiplier of the reference is found to 1e-10 instead of 1e-3, because on grid A the coarser value alone changed the compliance by up to 0.17%. On grids B and C the run with the constraint on the design variables uses this setting.
* Added test on grid A: the WebGPU run repeated with the design averaged with its mirror image in z after every step, to find out whether the loss of symmetry explains the separation of the two codes after the first steps.
* The symmetrized WebGPU run is repeated on grids B and C.

## Amendment, 2026-12-26 15:01 -0300, after the runs

* The two-grid run of grid B uses the default parameters of the code (filter radius sqrt(3), minimum modulus 1e-4). To separate the schedule from these parameters, a single-grid run with the same parameters was added.

## Amendment, 2026-12-26 16:43 -0300, after a review of the manuscript

The review found two problems. The manuscript stopped at step 60, although this protocol lists step 200. It also attributed the loss of symmetry on grid A to rounding, although the two codes differ in the linear solver as well as in the precision: conjugate gradients stopped at a relative residual of 1e-3 against a direct solve. The width of 4 voxels is padded to 16, so on the coarsest of the four multigrid levels (elements 8 voxels wide) the grid is not symmetric about the midplane of the beam, and a solution that is not converged can be asymmetric even without rounding.

Exploratory runs of the tests below were made during the review, before this amendment. The final runs repeat them with the archived scripts, and all results are reported.

* Test of the cause, grid A, 60 steps, minimum modulus 1e-9, tolerance 1e-3: single or double precision, combined with the full hierarchy (four levels, not symmetric) or with three levels (coarsest elements 4 voxels wide, symmetric). The single-precision runs use the optimizer of the repository (`webgpu.mjs`, option `levels3`). The double-precision runs use `cpu.py`, a separate implementation in numpy and scipy of the same formulation, smoother, coarse sweeps, stopping test and warm start.
* Effect of the tolerance: both precisions with the full hierarchy and tolerance 1e-6.
* Quantities: first step at which mirrored filtered densities differ by more than 0.1, and compliance difference to the reference with the constraint on the design variables.
* Step 200, grid A: the reference is repeated with its design averaged with the mirror image after every step (option `mirror` of `reference.py`), as was already done for the WebGPU run, because the reference itself loses the symmetry at step 66. Compliance, overlap and double-precision compliance of the binary designs are reported at step 200 with and without the averaging.
* Correction to the amendment of 14:01: the filter matrix is incomplete only when the width and the height of the grid differ. With 30 x 8 x 8 elements no entry is missing (`filter_check.py`). On grid A, 84% of the entries are missing.

## Amendment, 2026-12-26 20:29 -0300, after a second review of the cause, before the runs below

The review objected that a coarse grid that is not symmetric need not break the symmetry. Restricted to the beam, the functions of a coarsest element 8 voxels wide span the same space after the reflection, so a Galerkin correction with an exact solution on the coarsest grid would be symmetric. The 30 sweeps that replace this solution would then be the cause, not the hierarchy itself. The review also noted that the double-precision run with three levels does not keep the symmetry: its largest mirror difference grows from step to step and is 0.0086 at step 60.

A check with a modified copy of `cpu.py` was made during the review, so its result was known when this amendment was written: with a direct solution on the coarsest of four levels the limit of 0.1 was passed at step 65. The official runs repeat it with the archived script.

* Runs: grid A, double precision, minimum modulus 1e-9, tolerance 1e-3, 80 design steps, with four or three levels and with the 30 sweeps or a direct solution on the coarsest level. `cpu.py` receives an option `direct`; without it, nothing changes.
* Control: the run with four levels and sweeps must repeat the archived run of 60 steps.
* Criterion, fixed before the runs: the sweeps are named as the cause only if the run with four levels and a direct solution stays below 0.1 at steps 20, 40 and 60, while the run with four levels and sweeps passes 0.1 by step 25. Otherwise the explanation is not used. The four results are reported in either case.
* Quantities: first step at which mirrored filtered densities differ by more than 0.1, the difference at steps 20, 40 and 60, its mean growth per step between steps 20 and 60, and the compliance difference to the reference at step 60.
* Limit: the test isolates the coarsest solution only in double precision. The WebGPU code has no direct solution on the coarsest level.

Result, 2026-12-26 20:29 -0300 (`coarse.txt`, `cause.json`): the criterion was met. With four levels, the limit of 0.1 was passed at step 20 with the sweeps and at step 68 with the direct solution; with three levels, at step 66 with either. The control runs repeated the archived ones exactly. In the runs that start from a small perturbation, and in the reference, the difference grew by 1.44 per step between steps 20 and 60. The exact step at which such a run passes the limit depends on the last digits of the arithmetic: the check made during the review gave step 65 instead of 68.
