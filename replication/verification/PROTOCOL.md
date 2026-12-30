# Additional checks after the fifth internal review: protocol, written before the runs (2026-12-27, -0300)

All results are reported, whatever they are. A failed run is a failure and is counted. No earlier number of the manuscript is replaced unless a run below contradicts it, in which case both are recorded here.

## What was already known

The review made exploratory runs with scripts that are not used here (`painel_revisor/.../rodada5/aux_presidente`). Known before this protocol was written: (i) on 81 fields the explicit residual evaluated in single precision agreed with the double-precision one; (ii) the compliance recorded by Chrome on the Dell differed from a double-precision solution of the same field by at most 0.0066% in 54 fields; (iii) with p = 1 the filtered field had nearly the compliance of the binary solid; (iv) on eight files the gap between the filtered compliance and that of the binary solid grew with the filter radius; (v) more sweeps on the coarsest grid did not change three designs; (vi) with the direct form the sum of the element energies carried about twice the error of f.u. The bracket of item A2, the 64-bit optimizations of item E, the runs with the formulation of TOP3D_XL and the runs on other devices had not been tried.

## A. Self-check in single precision

Notation: K is the stiffness matrix of a given modulus field with the exact element matrix, C* = f.K^-1 f its compliance, u a computed displacement, r = f - K u, and z the result of one V-cycle of the solver applied to r. For any u, C* = 2 f.u - u.K u + r.K^-1 r. The first two terms are a lower bound of C*, and the last term is the squared energy norm of the error.

* A1. Explicit residual. ||r||/||f|| evaluated on the GPU in single precision with the difference form, against the same quantity in double precision. Criterion for the text "agrees": largest relative difference below 1%.
* A2. Bracket of the compliance. L = 2 f.u - u.K u and U = L + kappa r.z, all evaluated on the GPU in single precision. The constant kappa is the smallest of 1, 1.5, 2, 3, 5 and 10 with which U >= C* in all solutions of the calibration set. It is then fixed.
  * Calibration set: the 20 fields of the precision study (five files), each with three displacements (run, start from zero with the difference form, start from zero with the direct form).
  * Test set: the 44 final fields of the other 22 files recorded by Chrome on the Dell, and the 16 fields of the refined grids, each solved from zero with both forms of the operator.
  * Rounding of the sums is allowed for by a margin of 1e-5 of the compliance on both sides, fixed here.
  * Reported: number of solutions whose C* lies inside the bracket, width of the bracket, and the error of f.u, of the energy sum and of L.
  * Criterion: the bracket is recommended in the text only if it contains C* in every solution of the test set. Otherwise the coverage is reported as it is.
* A3. Prediction of the error of the direct form from one number, s = 3.35e-8 sum(E_e |mean u_e|^2)/C with u from the difference form, and e = s/(1-s), on the 20 fields and on the refined ones.

## B. Accuracy of the designs computed in the browser

The 54 final fields recorded by Chrome on the Dell (27 files, two schedules, first round) are solved in double precision by iterative refinement (`f64.mjs`) to 1e-10. Quantity: relative error of the compliance recorded by the page at the last design step.

## C. Exported solid

* C1. Cause. The same 54 fields are solved with p = 1. Quantity: the compliance with p = 1 relative to that of the binary solid. The text names the penalization as the cause only if, in every file, the difference between the field with p = 1 and the solid is smaller than 2% of the compliance and, in the files whose gap exceeds 1%, smaller than half of the gap.
* C2. Filter radius. Single-grid runs of the 27 files on the M4 with radius 1 (no filter), 1.5 and 2.5 voxels; the radius sqrt(3) is repeated as a control. Nothing else changes. Quantities: gap between the filtered compliance and the double-precision compliance of the binary solid, compliance and overlap of the binary solids relative to the control.

## D. Settings of the solver

* D1. Coarsest grid. Single-grid runs of the 27 files with 256 sweeps in a stable order on [6e-5, 1] instead of the 30 sweeps of the code. Quantities: overlap and double-precision compliance of the binary designs relative to the standard run.
* D2. Direct form on refined grids. Complete single-grid run of 138557 with the direct form at refinement factors 2 and 3, against the difference form. Quantities as in the factor study.

## E. Optimizations in double precision with controlled formulation

A separate program performs the whole design loop in double precision on the CPU: element energies, filter, bisection of the multiplier and update. The linear systems are solved to a double-precision relative residual of 1e-8 by iterative refinement, with the single-precision solver only as a preconditioner.

* E1. Formulation of the present code, 27 files, 60 steps. Against the single-precision single-grid runs: compliance at each step, overlap and compliance of the binary designs. The question is whether single precision and the tolerance of 1e-3 change the designs.
* E2. Formulation of TOP3D_XL as in its source (commit 46a631f): sensitivity filter through a Helmholtz equation, densities not filtered, minimum modulus 1e-6, same update, bisection and stopping rule. 26 files with a valid reference, up to 200 steps. Here the linear systems are solved in single precision by the present solver with the tolerance 1e-3 of the reference, and the rest of the loop in double precision. Against the compliance that TOP3D_XL logged at each step and against its final designs. The question is how much of the difference in layout comes from the formulation.
* Files are run in ascending order of active voxels. If the time runs out, the files not run are listed.

## F. Other devices

The 27 files with both schedules, and the self-check of item A, on a desktop with an NVIDIA GeForce RTX 3060 (Linux, Vulkan, Node.js), and in Safari on the M4, whose WebGPU implementation is independent of the one in Chrome. Quantities: final compliance and overlap with the M4 designs, error against double precision, coverage of the bracket. Times on the RTX 3060 are not reported, because another program occupies the card.

## G. Exported surface

The STL surface of the bell crank design is converted to voxels on grids two, three and four times finer than the design grid, with the same supports and loads transferred to the nearest region, and analysed in double precision. Quantity: compliance of the smoothed part against that of the binary solid analysed on the same refined grids.

## H. Counts from existing records

Design steps without any iteration, time per design step split into a constant and a part proportional to the iterations, sensitivities on the refined grids, spread between devices over all steps. No new run.

## Amendment, 2026-12-27 06:32 -0300, after the calibration set and before the test set

Item A2 failed in the calibration set (`calib.txt`, `kappa.txt`). The lower bound held in the 60 solutions, but no constant of the list covers the solutions of the direct form: 764 would be needed on the uniform field of file 100037 and about 130 on others. The error of the direct form is smooth over the whole part, and one V-cycle with 30 sweeps on the coarsest grid hardly sees it. The bracket with r.z is therefore abandoned.

It is replaced by a check that costs one more linear solve and has no constant to fit. All quantities are again evaluated on the GPU in single precision.

1. L1 = (f.u)^2/(u.K u), the largest lower bound along the direction of u, and v = a u with a = f.u/(u.K u).
2. The explicit residual f - K v is used as the load of one solve from zero, with the tolerance of the code, which gives a correction d; w = v + d.
3. L2 = (f.w)^2/(w.K w), a second lower bound of C*.
4. Bracket: from L2 to L2 + (L2 - L1), with the margin of 1e-5 on both sides. The upper end holds if the correction at least halves the squared energy norm of the error.

* Tuning: none. The calibration set is repeated only to see that the scripts work; its coverage is reported apart.
* Test set, criterion and quantities: unchanged. Added quantity: error of L2.

## Amendment, 2026-12-27 06:33 -0300, still before the test set

In the calibration set the lower bounds exceeded C* by up to 0.0009%, almost the margin. The product of nodal vectors u.(K u) adds terms of both signs. u.K u is therefore evaluated as the sum of the element energies, which are all positive and which the optimizer already computes for the compliance it reports. Nothing else changes, and the margin stays at 1e-5.

## Amendment, 2026-12-27 06:34 -0300, last one before the test set

The change of the previous amendment made the check worse (`calib2.txt`): the sum of the element energies was up to 0.0096% away from the double-precision value, against 0.0009% for the nodal product, and the bracket missed C* in 6 of the 20 fields. The nodal product u.(K u) is used again. The rounding seen in the calibration set was therefore 1e-5 of the compliance, and the margin is fixed at ten times this value, 1e-4, for all sets. The sum of the element energies is still recorded, only to compare it with f.u.

## Note, 2026-12-27 06:39 -0300, item E

In file 60222 the double-precision program stopped at step 2: in unloaded voxels the element energy u_e.K_e u_e, which is zero in exact arithmetic, came out as a tiny negative number, and the update takes its square root. Negative energies are set to zero from now on, as the single-precision code does (max(-G, 0) in its update). File 60222 is run again; the files finished before the change had no such voxel, since the program would have stopped.

## Detail of item G, 2026-12-27 06:42 -0300, before its first run

Files: the two STL and TopVoxel designs of the bell crank saved by the page (`two` and `single`). On a grid m times finer (m = 1, 2, 3, 4) the binary solid is the voxel design with every voxel divided into m^3, and the smoothed part is the STL file converted by the voxelizer of the page. Because the two surfaces differ, supports and loads are defined by regions that both contain: all nodes of the solid voxels whose centre lies within 2.5 mm (two voxels of the design grid) of the surface of a bore are fixed at the support bore, and each of the two forces is spread equally over the solid voxels of the same region of its own bore. The forces keep the directions and magnitudes of the page. For m = 1 the compliance with the boundary conditions of the page is computed as well. Quantities: compliance and volume of both solids on each grid.

## Note, 2026-12-27 06:51 -0300, item E2

Files 39202, 43149 and 60745 stopped at steps 11, 32 and 7 because the update gave NaN: the Helmholtz filter, solved to 1e-4, returned a slightly negative value in at least one voxel, and the update takes its square root. The source of TOP3D_XL has no guard against this; in Octave the square root becomes complex and the minima and maxima are then taken by magnitude. In this program negative filtered values are set to zero from now on, and a NaN stops the run with an error. The three files are repeated. The files that had completed their steps had no such value, because a NaN would have stopped them.

## Addition to item A2, 2026-12-27 06:55 -0300, before its run

Control: the same check evaluated with the direct form of the operator, on the 20 fields of the precision study and the displacements of the direct form. It is expected to confirm the wrong value, because the bound then refers to the rounded matrix. Reported: error of L2 in the 20 fields.

## Addition to item E2, 2026-12-27 07:15 -0300, before its runs

In files 150242 and 100037 the compliance follows the reference within 0.004% up to steps 8 and 9 and then differs by 0.34% and 0.26% in one step, with the volume fraction unchanged. A trace of file 150242 shows that three filtered sensitivities become slightly negative (-9e-14, against a largest value of 1e-3) in the update of step 8, the step that precedes the difference. Hypothesis: with one negative value the square root makes the whole array complex, and Octave then takes maxima, minima and comparisons by magnitude. A voxel with density near zero receives x - 0.2, whose magnitude is larger, instead of 0; if a complex value survives, the sign test of the bisection is always true and all densities fall, as in file 60222.

Test: mode xlc of opt64.mjs is the same program with this rule for complex arrays in the update. Files 150242, 100037 and 60222 (the last up to step 5), against the history of TOP3D_XL. The hypothesis is accepted for a file if the compliance follows the reference as closely as in the other files.

## Note, 2026-12-27 07:21 -0300, on the test above

The first version of mode xlc (`e2c_first/`) was wrong: it stopped at step 8 or 9 because empty voxels became negative, which the reference does not show. A test in Octave 8.4 (`octave_vazio.m`) shows the rule. Octave turns an array back into a real one when no imaginary part is left. If the minimum and the first maximum remove the complex values, the last maximum with zero is an ordinary one. A single negative value in an empty voxel then leaves the volume unchanged but sends to zero the voxels with a density below about 0.1, which a real array would have kept: 249 of 1,000 voxels change in the test. If a complex value survives, the bisection fails as in file 60222. Mode xlc now follows this rule. The same three files are run again, 150242 and 100037 to 200 steps, with the same criterion.

## Addition, 2026-12-27 07:25 -0300

With all 27 files of item E2 finished, two more files differ from the reference by more than 0.01%: 39202 (from 0.004% to 2.7%) and 60745 (0.28%). Both had negative filtered values. Mode xlc is therefore also run on 39202, 43149 and 60745, the three files in which such values were seen first, with the same criterion.

## Result and last addition to this test, 2026-12-27 07:29 -0300

With the rule of Octave, files 150242 and 60745 follow the reference within 0.004% in all 200 steps. In files 100037 and 39202 the jump of the first event is also reproduced (0.26% and 2.35% become 0.002% and less than 0.001%), but negative values appear again in later steps of our run (step 12 in 100037; every step from 12 on in 39202), and the histories separate there by 0.1% and up to 0.8%. By the criterion written above the hypothesis is accepted for the first two files only. The sign of a value at rounding level is not expected to be the same in two different solvers, so the later events of our run need not have happened in the reference. One more run of each of these two files applies the rule only to the first event (steps up to 9 and 11) and sets later negative values to zero. It is reported whatever it gives, as an identification of what the reference did and not as a prediction.

## Result, 2026-12-27 07:37 -0300

File 100037 with the rule applied to the first event only follows the reference within 0.0077% in all 200 steps. The later negative values of our run therefore did not occur, or had no effect, in the reference. (File 39202 was still running when this note was written; its result is in `traj.txt`.)
Note, 2026-12-27 07:39 -0300, item E1: the run of file 64444 on the M4 was stopped by hand because the same run was already under way on the RTX 3060.

## Result, 2026-12-27 07:44 -0300

File 39202 with the rule applied to the first event only: the first jump is reproduced, but a difference of up to 0.53% remains (overlap of the binary designs 0.987). The hypothesis is therefore accepted for 60745 and 150242 (rule applied to every event) and for 100037 (first event only), and it explains only the first jump of 39202. No further variant is run. The event does not explain the low overlap of file 39202 with the design of this work: it is 0.646 with the design of TOP3D_XL and 0.617 with the run in which negative values are set to zero.

## Completion, 2026-12-27 07:57 -0300

Items E1 and E2: 27 files each. Item F: the check and the double-precision solution are complete for the 54 fields of the RTX 3060 and of the M4 (Node.js); fields that had failed for lack of memory were repeated one file at a time. The 54 runs in Safari are complete, and their check was under way when this note was written. The entry of file 39202 in `solidos.json` was computed again, because two instances of `solidos.mjs` had written the file at the same time.
