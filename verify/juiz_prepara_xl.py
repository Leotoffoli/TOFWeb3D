"""Turns a TOP3D_XL design (DesignVolume.nii.mat, written by the Octave shim niftiwrite.m) into a
binary TopVoxel with the same rule as the WebGPU code: among the free voxels, the k = round(vf_free * n_free)
of largest density (stable tie-break by index).
Usage: python juiz_prepara_xl.py <part.TopVoxel> <out.TopVoxel> <DesignVolume.nii.mat>
"""
import json, sys
from pathlib import Path
import numpy as np, scipy.io
sys.path.insert(0, str(Path(__file__).parent))
import juiz_topvoxel as J
V0_ACTIVE = 0.40
src, dst, mat_p = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
d = J.parse(src); nelx, nely, nelz = d["nelx"], d["nely"], d["nelz"]
act = np.ascontiguousarray(J.active_mask(d)[::-1].transpose(1, 0, 2))
pas = np.zeros(nely * nelx * nelz, bool); pas[d["passive"] - 1] = True
pas = np.ascontiguousarray(pas.reshape((nely, nelx, nelz), order="F")[::-1].transpose(1, 0, 2))
n_act, n_pas = int(act.sum()), int((pas & act).sum()); n_free = n_act - n_pas
vf_free = float(np.clip((V0_ACTIVE * n_act - n_pas) / n_free, 0.02, 0.98)); k = int(round(vf_free * n_free))
V = scipy.io.loadmat(mat_p)["V"][:nely, :nelx, :nelz]
xp = np.ascontiguousarray(V[::-1].transpose(1, 0, 2))
free = act & ~pas; vals = xp[free]; order = np.argsort(-vals, kind="stable")
sel = np.zeros(vals.size, bool); sel[order[:k]] = True
fx = np.zeros_like(act); fx[free] = sel; full = (pas & act) | fx
x, y, z = np.nonzero(full); y = nely - 1 - y
J.design_topvoxel(src, (y + nely * x + nely * nelx * z + 1).astype(np.int64), dst)
print(json.dumps(dict(k=k, free_solid=int(sel.sum()), threshold=float(vals[order[k - 1]]))))
