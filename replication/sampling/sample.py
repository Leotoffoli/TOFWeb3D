"""Sampling of the 30 domains and of their supports and loads.

1. Pool. From the Thingi10K metadata, keep closed, solid, single-component meshes with 120 to 60,000 faces and no
   boundary edges; drop the models whose category, sub-category or name contains one of the words in DECORATIVE; keep the
   models with SHA-256(PREFIX_POOL + Thing identifier) / 2^256 < 0.05. After voxelization (longest side = 128 voxels)
   the largest face-connected component must hold at least 95 % of the voxels, fill at least 11 % of its box and span
   at least one eighth of the nominal resolution in each direction. This leaves the 153 files of candidates.txt.
2. Sample. Rank the candidates by SHA-256(PREFIX + file identifier) and take the first 30.
3. Supports and load. The first eight hexadecimal digits of the same digest seed `boundary`, applied to the voxels.

The prefixes are arbitrary strings fixed before the first run. Usage: python3 sample.py <folder with thingi_<id>.TopVoxel>
Checks the ranking, then regenerates supports and load of every file found and compares them with the file."""
import hashlib, json, math, sys
from pathlib import Path
import numpy as np
import scipy.ndimage as ndi
PREFIX_POOL, PREFIX = 'tofweb3d-cmame-2026|', 'tofweb3d-cmame-2026-teste|'
DECORATIVE = ('figurine statue sculpture bust dragon pokemon skull monster anime character doll miniature cat dog bunny frog owl elephant dinosaur yoda '
              'batman mario groot vader stormtrooper pikachu totoro octocat earring pendant necklace bracelet christmas ornament art jewelry toy toys game '
              'games chess').split() + ['cookie cutter']
digest = lambda i: hashlib.sha256((PREFIX + i).encode()).hexdigest()


def surface_nodes(act):
    """nodes that touch both an active voxel and an empty one (or the outside)"""
    n = np.zeros([s + 1 for s in act.shape], int)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1): n[dx:dx + act.shape[0], dy:dy + act.shape[1], dz:dz + act.shape[2]] += act
    return (n > 0) & (n < 8)


def boundary(rng, act, tries=12):
    sup = surface_nodes(act); ijk = np.argwhere(sup); L = float(max(act.shape))
    xyz = np.stack(np.meshgrid(*[np.arange(s + 1) for s in act.shape], indexing='ij'), axis=-1).astype(np.float32)
    ball = lambda c, r: ((xyz - c)**2).sum(axis=-1) <= r * r
    for _ in range(tries):
        fix = np.zeros(sup.shape, bool)
        if rng.random() < 0.5:                                    # extreme band along one axis
            ax = int(rng.integers(0, 3)); lo, hi = ijk[:, ax].min(), ijk[:, ax].max(); w = max(1.0, float(rng.uniform(0.03, 0.08)) * (hi - lo + 1))
            fix = sup & (xyz[..., ax] <= lo + w if rng.random() < 0.5 else xyz[..., ax] >= hi - w)
        else:                                                     # one to three spherical patches
            for _p in range(int(rng.integers(1, 4))):
                c = ijk[int(rng.integers(0, len(ijk)))].astype(np.float32); fix |= sup & ball(c, float(rng.uniform(0.05, 0.12)) * L)
        if fix.sum() < 8: continue
        p = np.argwhere(fix).astype(np.float32)
        if (np.linalg.svd(p - p.mean(axis=0), compute_uv=False) / math.sqrt(len(p)))[1] < 0.5: continue      # nearly collinear support
        centre = p.mean(axis=0); free = ijk[~fix[ijk[:, 0], ijk[:, 1], ijk[:, 2]]]
        if len(free) < 8: continue
        cand = free[rng.integers(0, len(free), size=24)].astype(np.float32); w = np.maximum(np.linalg.norm(cand - centre, axis=1), 1e-3)**3
        c = cand[int(rng.choice(len(cand), p=w / w.sum()))]
        if np.linalg.norm(c - centre) < 0.25 * L: continue
        patch = sup & ~fix & ball(c, float(rng.uniform(0.03, 0.08)) * L)
        if patch.sum() < 1: continue
        if rng.random() < 0.5: d = np.zeros(3, np.float32); d[int(rng.integers(0, 3))] = 1.0 if rng.random() < 0.5 else -1.0
        else: d = rng.normal(size=3).astype(np.float32); d /= max(float(np.linalg.norm(d)), 1e-6)
        return fix, patch, d / np.linalg.norm(d)


def read(path):
    t = open(path).read().split(); i = t.index('Resolution:'); nx, ny, nz = map(int, t[i + 1:i + 4]); i = t.index('voxels:', i); n = int(t[i + 1]); v = np.array(t[i + 2:i + 2 + n], int) - 1
    act = np.zeros((nx, ny, nz), bool); act[v // ny % nx, ny - 1 - v % ny, v // (nx * ny)] = True; at = lambda k: (k // (ny + 1) % (nx + 1), ny - k % (ny + 1), k // ((nx + 1) * (ny + 1)))
    i = t.index('Fixations:'); m = int(t[i + 1]); k = np.array(t[i + 2:i + 2 + 4 * m], int).reshape(m, 4); fix = np.zeros((nx + 1, ny + 1, nz + 1), bool); fix[at(k[:, 0] - 1)] = True
    i = t.index('Loads:'); m = int(t[i + 1]); q = np.array(t[i + 2:i + 2 + 4 * m], float).reshape(m, 4); return act, fix, at(q[:, 0].astype(int) - 1), q[:, 1:]


if __name__ == '__main__':
    H = Path(__file__).parent; ids = (H/'candidates.txt').read_text().split(); first = sorted(ids, key=digest)[:30]; rec = json.load(open(H/'sample.json'))
    assert len(ids) == 153 and first == [r['file'] for r in rec['files']]; print('ranking of', len(ids), 'candidates reproduced'); n = 0
    for r in rec['files']:
        p = Path(sys.argv[1])/f'thingi_{r["file"]}.TopVoxel'
        if not p.exists(): print(r['file'], r['status']); continue
        assert hashlib.sha256(p.read_bytes()).hexdigest() == r['sha256']; act, fix, at, F = read(p); sfix, patch, d = boundary(np.random.default_rng(int(digest(r['file'])[:8], 16)), act)
        got = np.zeros_like(patch); got[at] = True; assert (sfix == fix).all() and (got == patch).all() and np.abs(F - d / patch.sum()).max() < 1e-6, r['file']; n += 1
    print('supports and loads reproduced in', n, 'files')
