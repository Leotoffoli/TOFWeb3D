# Additional checks after the sixth internal review: protocol, written before the runs (2026-12-27, -0300)

Every result is reported whatever it is. Failed attempts and later changes are appended below with their time.

## A. Negative filtered values inside TOP3D_XL

The article says that slightly negative filtered sensitivities turned the square root of the update of TOP3D_XL complex in files 39202, 60745, 100037 and 150242, and that the same cause stopped file 60222. So far this was inferred from runs of our own program: the values were never observed in TOP3D_XL itself. In file 60222 our program met no negative value in five steps, so its cause is a hypothesis.

Source: TOP3D_XL.m, commit 46a631f (SHA-256 ed9c832f...4706a7), GNU Octave 8.4, Core i5-13500, one thread per run, same call as in the reference runs (GLOBAL, 0.40, 200 steps, sqrt(3)).

- **Observed runs (`obs`).** Lines are added that only count and print, at every step: element energies below zero; filtered sensitivities above zero (the wrong sign), their largest value, the largest magnitude of the field and the largest density among these voxels; the same count when the same field is filtered again to a tolerance of 1e-12 instead of 1e-4 (this second result is not used by the optimization); and whether the updated design is complex, at any pass of the search and at its end. Files: 39202, 60745, 100037, 150242, 60222; 43149, in which our program also met such values; and 138557, in which it met none.
- **Guarded runs (`guard`).** One change: filtered sensitivities of the wrong sign are set to zero before the update. Files: 39202, 60745, 100037, 150242, 60222.

Control: the observed runs must print the same history as the reference logs, digit by digit. If not, the added lines changed the run and its counts are not used.

Criteria:
1. The cause is accepted for a file if, in the observed run, the first step with a complex root is the step before the first difference between the reference and our run with negative values set to zero (for 60222, the update of step 2, in which every density fell by the move limit).
2. It is confirmed for a file if the guarded run then follows our run with negative values set to zero within 0.01% at every step (for 60222, if the volume fraction stays at 0.40).
3. The origin is the tolerance of the filter if the values vanish with the tolerance of 1e-12; rounding if they remain; the element energies if these are already negative.

## B. Limits of the check evaluated in double precision (2026-12-27, before the runs)

What the review found, from the records of the previous version, whose limits were evaluated in single precision: without the margin of 1e-4 only 12 of the 120 test solutions lie between the limits, because the limits are closer to each other than the rounding of the sums; and an independent code broke the check without warning in slender beams and in a part held only by almost empty voxels, because the rounded element matrix gives energy to a rigid rotation, which the difference form does not remove.

The numbers of JavaScript are double precision, although those of the shading language are not. The new `src/check.js` keeps the solves on the GPU and evaluates K u, the residual and both limits in JavaScript, with the element matrix in double precision and the moduli read from the GPU. The second limit is the largest bound over all combinations of the first displacement and of the correction, so it cannot be lower than the first. There is no margin and no constant to adjust. Before this text it had run only in `test/check.test.mjs` (file 1179043 after 10 steps, both forms of the operator).

Sets, all on the M4 with Node.js, solves with tolerance 1e-3 and at most 300 iterations unless stated; the previous version (`check32.js`) runs on the same displacement for comparison:
1. the same 120 solutions as before: 44 final fields recorded on the Dell and 16 fields of refined grids, solved from zero with each form of the operator;
2. the 27 binary designs of the single-grid runs, with modulus 1e-4 in the removed voxels, as the page analyses them;
3. solves stopped after 2, 5, 10 and 20 iterations, on the uniform and on the final field of the five files of the precision study (40 solutions);
4. uniform beams 8 voxels thick and 80, 160, 320, 480 and 640 voxels long, density 0.3, one end fixed and a transverse load on the other, with each form of the operator (10 solutions);
5. two blocks of 16 x 16 x 16 solid voxels joined only by one layer of voxels of modulus 1e-2, 1e-4 or 1e-6, one block fixed and the other loaded (3 solutions);
6. a code that uses the direct form everywhere, in the solve and in the correction: the ten fields of set 3, solved to the tolerance (10 solutions).

Reference: the bound of Eq. (7) evaluated in double precision for a displacement refined to a double-precision residual of 1e-10; its own error is of the order of the square of that residual. A reference that does not reach 1e-10 is reported.

Reported for each set: how many solutions have the reference between the limits without any margin, the largest error of the checked compliance, the largest distance between the limits, the solutions whose second solve missed the tolerance, and the time of the check and of the first solve. A solution outside the limits is a failure of the check and is reported as one, with or without warning.

Note of 08:55: sets 4 and 5 and 37 solutions of set 3 had run when the double-precision arithmetic of `check.js` was found to spend half of its time in the creation of arrays. The loops were rewritten without changing any operation or its order; on three files the results are identical to the last digit. The queue was started again from the beginning, and the first records are kept in the folder `primeira`. The times are measured separately, with no other work on the computer, by `perfil.mjs` on five files.

Addition of 08:56, before the runs: 7. the 88 solutions of the Dell fields of set 1, repeated on the RTX 3060 (Node.js, Vulkan driver), references included, with the same scripts.

Note of 08:59, with 47 of the 120 solutions of set 1 done: in some of them the checked compliance and the reference are the same to 13 digits, and the checked value is the larger one by up to 3e-13 of the compliance. This is the rounding of the double-precision sums (about a million terms), not an error that either value could resolve. Both counts will be reported: the solutions inside the limits as computed, and those inside within 1e-12 of the compliance.

Note of 09:04, item A: the observed runs of files 60222, 150242, 39202 and 100037 were stopped at steps 10, about 120, 43 and 49, after the steps that criterion 1 needs, to leave the processor to the guarded runs. The control applies to the steps that they completed. The observed run of file 43149 continues.

Note of 09:07, item A: in the four files with separated histories the updated design itself was real at every pass (lines "Cpx." of the logs), although the root was complex. A test with seven voxels (`octave_mini.txt`) shows why. One value of the wrong sign makes the array inside the update complex; Octave then compares all its entries by magnitude, and every voxel whose new density would be smaller than 0.2 - x receives x - 0.2, which the outer maximum, again real, turns into zero. One nearly empty voxel therefore removes the material of all voxels of low density in that step. In criterion 1 "complex root" is counted by the values of the wrong sign.

Note of 09:09, set 7: files 39182, 39247 and 64444, the ones with the largest padded grid (2.36 million voxels), did not fit in the memory that another program left free on the RTX 3060 (1.7 GB). A second attempt, with a pause after each optimizer is destroyed (`provas_nv.mjs`), failed in the same way. Set 7 has therefore 76 solutions of 19 files.

Note of 09:16, set 4: this computation was added after the results of the beams were known, so it is descriptive. `rotacao_vigas.mjs` evaluates, in the double-precision solution, the energy that the rounded element matrix assigns when the products are formed from differences. It predicts errors of 0.0002, 0.0007, 0.003, 0.006 and 0.011% for the five lengths, always positive. The errors of the single-precision solves were 0.0009, -0.0007, 0.0001, 0.003 and -0.013%. A first version of the text attributed these errors to the rotation of the elements; the signs show that this is only part of the explanation, and the text was corrected.

Results of item B (09:27). The checked compliance agreed with the reference within 1.4e-8 (relative) in the 120 solutions of set 1, 3.8e-12 in set 2, 8.3e-7 in set 3, 7.9e-9 and 1.9e-4 in set 4 (difference and direct form), 1.0e-6 in set 5, 4.2e-4 in set 6 and 6.0e-12 in set 7. The reference lay between the limits as computed in 233 of the 286 solutions, and in all 286 within 1e-12 of the compliance; the largest excess was 8.7e-13. Every second solve met its tolerance. Six references stopped above the residual of 1e-10: beams of 160 to 640 voxels (1.2e-10 to 3.9e-8), the weakest layer of set 5 (2.5e-9) and the uniform field of file 43149 refined twice (1.4e-10). The previous version, with limits in single precision and no margin, held the reference in 12 of the 120 solutions of set 1.

Results of item A (09:29). Control: every observed run printed the history of the reference log in all the steps that it completed. Criterion 1 holds for the four files with separated histories: first event at steps 7 (60745), 8 (150242), 9 (100037) and 11 (39202), first difference at the next step; in file 60222 the complex root appears at step 1 and the histories differ from step 3. Criterion 2 holds for the five guarded runs, all with 200 steps: largest difference from our run 0.0026% (60745), 0.0065% (150242), 0.0074% (100037), 0.0074% (39202) and 0.0063% (60222), with the volume fraction at 0.40. Criterion 3: with the filter solved to 1e-12 no wrong sign remains in 39202, 60745, 100037 and 150242 (origin: tolerance of the filter); in 60222 they remain, and 889 element energies are already negative (origin: rounding). File 43149 had six events at steps 32 to 37 that did not change its history, and file 138557 had none.
