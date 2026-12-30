# Protocol of the records of round 8 (corrections after the eighth review)

Written before any program of this folder ran. Later entries are only appended, with their date.

## A. Where the intermediate densities are

Data: final filtered densities of the 27 single-grid runs recorded in Chrome on the Dell (`dell27/dell/1_full_thingi_*.f32`), and the binary design of each field by the rank threshold of the article.
Quantity: the grey measure g = 4 x (1 - x) of every active voxel. A voxel touches the surface of the binary design if it belongs to the design and has a face without a kept neighbour, or if it was removed and has a face in common with a kept voxel.
Result: per file, the share of the sum of g held by the voxels that touch the surface; median, smallest and largest over the 27 files. As a control, the share of the active voxels that touch the surface.
A second count uses only the faces between kept and removed voxels of the domain, so that the outer surface of the part does not count.
All 27 files are reported. The text may say that the layer lies at the boundary only if the median share is above 0.75.

## B. Why the smoothed surface is stiffer with less volume

Data: the two designs of the bell crank (`two`, `single`) and the fine grids of `painel27/superficie.mjs` (factors 2 and 3), with the same regions of support and load.
Quantity, for each pair (voxel design, solid inside the surface) on the same fine grid: volume added by the surface (fine voxels inside the surface and outside the voxel design), volume removed (the opposite), both as a share of the volume of the voxel design; and the share of the strain energy of the voxel design held by the removed voxels, from the double-precision solution, against their share of the volume.
Expectation: the removed voxels are corners that carry little load, so their share of the energy is below their share of the volume. If it is not, the explanation is not given.

## C. Numbers that need no new run

Computed by `numeros30.py` from existing records: the effect of the finer grids and of the surface on the compliance of the bell crank (`painel27/superficie.json`; the compliance on a grid m times finer is multiplied by m, because the voxel edge is m times smaller); the sign of the gap without penalization; which criterion exposed each failure of the check; the largest error of the direct form on final fields; the overlap of the present designs with those of TOP3D_XL with its square root protected; the steps reached by the runs with added output; the design change at the last step of the two-grid runs and at step 200; the file of the steps without iterations; the energy that the rounded element matrix assigns to a unit rotation in the element energies, from which one corner displacement is subtracted.
