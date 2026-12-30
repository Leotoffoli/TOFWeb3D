# Item A of PROTOCOL.md: solid voxels of the designs of TOP3D_XL with its square root protected (rank threshold), and its histories against those of the present
# solver under the same formulation. Usage: python3 raiz31.py -> <id>_xl.bin, raiz31_history.json
import json, re, numpy as np, scipy.io as S; from pathlib import Path
H = Path(__file__).resolve().parent; O = H.parent; res = {}
for i, f, g, x in (('444375', O/'../parts/thingi_444375.TopVoxel', H/'top3dxl/444375', O/'verification/xl/444375_xl.json'), ('60222', O/'../parts/thingi_60222.TopVoxel', H/'top3dxl/60222', O/'verification/xl/60222_xl.json')):
    L = Path(f).read_text().split('\n'); k = next(j for j, l in enumerate(L) if l.startswith('Solid voxels')); ids = np.array(L[k+1:k+1+int(L[k].split(':')[1])], dtype=np.int64); X, Y, Z = map(int, next(l for l in L if l.startswith('Resolution')).split(':')[1].split())
    V = S.loadmat(g/'out/DesignVolume.nii.mat')['V']; q = ids-1; d = V[q % Y, (q//Y) % X, q//(X*Y)]; o = np.lexsort((ids, -d))[:round(.4*ids.size)]; np.sort(ids[o]).astype('<i4').tofile(H/f'{i}_xl.bin')
    h = [(float(a), float(b)) for a, b in re.findall(r'It\.:\s+\d+ Obj\.:\s*(\S+) Vol\.:\s*(\S+)', (g/'run.log').read_text())]; r = res[i] = {'steps': len(h), 'volume': [min(b for _, b in h), max(b for _, b in h)]}
    if Path(x).exists():
        m = json.load(open(x)); c = [t[0] if isinstance(t, list) else t for t in m['hist']]; n = min(len(c), len(h)); w = [abs(100*(c[j]/h[j][0]-1)) for j in range(n)]; r['common'] = n; r['largest_difference_percent'] = max(w); r['at_step'] = int(np.argmax(w))+1
    print(i, r)
json.dump(res, open(H/'raiz31_history.json', 'w'), indent=1)
