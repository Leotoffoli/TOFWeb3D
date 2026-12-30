# Protocol of the runs of round 9 (corrections after the ninth review)

Written before any program of this folder ran. Later entries are only appended, with their date. Every result is reported, whatever it is.

## A. Files 444375 and 60222 with the square root of TOP3D_XL protected

Reason: the history of the reference run of file 444375 shows the volume fraction falling by the move limit from step 3 on, as in file 60222. The article attributes the loss of this file to the iteration cap.
Runs: TOP3D_XL.m of `painel28/top3dxl/guard` (one change: filtered sensitivities of the wrong sign are set to zero), GNU Octave 8.4, Core i5-13500, one thread, 200 steps, same call as the reference runs, file 444375. The guarded run of file 60222 already exists. On the M4, the present solver under the formulation of TOP3D_XL with negative values set to zero, file 444375 (`painel27/opt64.mjs xl`).
Criteria: (1) the cause is accepted for 444375 if the guarded run keeps the volume fraction at 0.40; (2) it is confirmed if the guarded run follows our run within 0.01% at every step.
Quantities, for both files: ratio R and overlap J between our single-grid design (M4, 60 steps) and the guarded design (200 steps), binary designs by the rank threshold, compliance in double precision; loaded nodes without material in either design. The set of 26 files of the comparison does not change; the two files are reported beside it.

## B. Bell crank on grids up to four times finer, and the two parts of the surface

Same regions of support and load as `painel27/superficie.mjs`, both designs (`two`, `single`), factors 1 to 4. Four solids on each grid: the voxel design; the solid inside the exported surface; the voxel design plus the volume that the surface adds (only filled); the voxel design minus the volume that the surface removes (only cut).
Quantities: compliance in double precision multiplied by the factor, relative to the voxel design on the design grid; volumes. For the voxel design and for the surface, the order q and the limit of C(m) = C_inf - a m^(-q) from factors 2, 3 and 4 (for the effect of the surface, which is zero at factor 1 by construction) and from factors 1 to 4 (least squares for the voxel design).
The limit is given in the text only if the orders from factors (1,2,3) and (2,3,4) differ by less than 0.3; otherwise the text says only that the values had not converged.
Added material can only stiffen and removed material can only soften, so the signs of the last two solids are a control.

## C. Discretization error of the 27 binary designs

Data: binary designs of the 27 single-grid runs on the Dell (rank threshold). On each grid, factors 1 and 2, and factor 3 for the designs of at most 90,000 voxels, the same continuous problem is solved: every voxel of the design that touches a supported node is held in the supported directions, and the force of each loaded node is divided equally among the voxels of the design that touch it and spread uniformly over their volume.
The grids are nested, so the compliance cannot fall with the factor; a fall is an error of the program.
Quantity: rise of the compliance from factor 1, in double precision; median and range over the 27 files; the ratio between the rises at factors 3 and 2 where both exist (1.33 for first order, 1.19 for second order).
A design with a loaded node that touches no voxel, or a run that does not fit in memory, is counted and named.

## D. Sign of the exact solution of the filter of TOP3D_XL

The matrix of the filter is assembled from the element matrix of the published source and solved to a relative residual of 1e-13 in double precision.
Domains: files 39202, 60745, 100037, 150242 and 43149. Sources: one unit value in one voxel, for the 300 active voxels with the fewest active neighbours among 26 (ties by index) and for 300 voxels drawn at random (seed 0).
Quantity: number of sources with a filtered value below -1e-10 of its peak, and the smallest value relative to the peak.

## E. Numbers that need no new run

From existing records: gap between field and binary design in the seven examples of the page on the Dell and at a filter radius of 2.5 voxels (largest); number of distinct systems among the 406 solutions; share of the time of a step spent in the iterations; largest cost of the check relative to the two-grid run; files whose layouts at steps 60 and 200 are compared (overlap).

Note of 08:01, item C: the two queues stopped at factor 3 of files 39179 and 39202, whose boxes have more than 134 million degrees of freedom, the longest list that this version of Node.js can hold. The other files are run one per process, first with factor 2 and then, for the designs of at most 90,000 voxels, with factor 3; a file that does not fit is named.

Note of 08:18, item D: the exact solution was computed for the five files. Item A: the guarded run of file 444375 completed 200 steps.

## F. Several very soft layers in series (added 08:18, before its runs)

Reason: the article says that parts joined by several very soft layers remain to be studied, and the minimum modulus of the page is 1e-4.
Runs: `provas31.mjs layers`, which is `painel29/provas.mjs` with one more set. Solid bars of 66 x 16 x 16 voxels, supports and load as in the bar with one layer, with 2, 3, 4 or 6 layers of voxels, evenly spaced, of modulus 1e-4 or 1e-6: eight solutions with the difference form, tolerance 1e-3, at most 300 iterations.
Reported: for each solution, errors of f.u, L2 and L3, the ratio (C - L2)/(C - L1), whether the reference is enclosed and whether the check accepts. These solutions are reported beside the 406 of the table, not added to them.

## G. Why two quantities of the first solve are not enough (added 08:18, existing records)

From the records of the check: the relative difference between f.u and u.(K u) of the first solve, with K in double precision, against the error of f.u, for the 40 solutions stopped early and for the solutions with the direct form; and the largest error of L2 among the accepted solutions.

Result of item A, history of file 444375 (08:20). Criterion 1 is met: the volume fraction stayed at 0.40 in the 200 steps. Criterion 2 is not met: the guarded run and our run differ by up to 0.047% (step 5) and by more than 0.01% in most of the steps up to 116, against at most 0.008% in the other files. No cause was sought. The article gives the largest difference and does not call the agreement equal to that of the other files.

Results of items B and C (08:26). Item B: the four grids were solved for both designs; the limit of the voxel design is given in the text only if numeros31.py finds the criterion on the orders met. Item C: factor 2 for the 27 designs, factor 3 for 12 of the 14 designs of at most 90,000 voxels (39179 and 39202 do not fit).
Orders of item B: 0.96 and 0.95 from factors 1 to 3, 1.84 and 1.86 from factors 2 to 4. The criterion (difference below 0.3) is not met, so the article gives no limit for the bell crank and says that the rise had not stopped. The same caution holds for item C: the text gives the measured rises and, because the grids are nested, calls them lower limits of the error.

Note of 08:35, item F. The eight solutions were accepted by the check and enclosed the double-precision value (`layers.json`; largest error of f.u 1.8%, largest ratio (C - L2)/(C - L1) 0.07). The article does not use them: the study of soft regions was left to a decision of the authors, and the text still names it as open.
